import type { Preferences } from './preferences'
import type { Position } from './positions'
import {
  canAutoComplete,
  drawProgress,
  drawSuccess,
  drawTarget,
  failure,
  needsReview,
  verdict,
  timeoutVerdict,
} from './verification'
import { Chess, DEFAULT_POSITION, type Square } from 'chess.js'
import { blitzRating, warmMaia } from './maiaClient'
import { defend, analyzeReplies } from './opponent'
import type { Decision } from './resistance'
import { MoveSearch, multiPv } from './stockfish'
import { Chessground } from '@lichess-org/chessground'
import { read, write } from '@lichess-org/chessground/fen'
import { samePiece } from '@lichess-org/chessground/util'
import type { Dests, Key } from '@lichess-org/chessground/types'
import { createStockfish } from './engine'

type Intent = [Key, Key]
export type Snapshot = {
  decision?: Decision
  fen: string
  enginePosition: string
  status: string
  history: string[]
  queue: Intent[]
  remaining: number
  since: number | null
  opponentRemaining: number
  opponentSince: number | null
  over: boolean
  thinking: boolean
}

export function createGame(
  element: HTMLElement,
  seconds: number,
  { fen, goal, intro }: Position,
  update: (state: Snapshot) => void,
  sound: (capture: boolean) => void,
) {
  const startFen = intro?.fen ?? fen
  const chess = new Chess(startFen)
  const player = fen.split(' ')[1]
  const introAt = performance.now() + 1500
  let introducing = !!intro
  const color = player === 'w' ? 'white' : 'black'
  const home = player === 'w' ? '1' : '8'
  const worker = createStockfish()
  let remaining = seconds * 1000
  let since: number | null = null
  let opponentRemaining = remaining
  let opponentSince: number | null = null
  let preferences: Preferences
  let opponentClock = true
  let turnStarted = 0
  let reviewStarted = 0
  let ready = false
  let result = ''
  let disposed = false
  let queue: Intent[] = []
  let replyTimer: number, flagTimer: number
  let search: MoveSearch | undefined
  let reviewing = false
  let decision: Decision | undefined
  let turn: Parameters<typeof defend>[0]
  let replyAt = 0
  const uci: string[] = []
  const board = Chessground(element, {
    orientation: color,
    fen: startFen,
    movable: {
      free: false,
      color: undefined,
      rookCastle: false,
      events: { after: (from, to) => play(from, to, false) },
    },
    premovable: { enabled: true, events: { set: collect } },
    animation: { enabled: false },
    drawable: { enabled: false },
    disableContextMenu: true,
    draggable: { showGhost: true },
    blockTouchScroll: true,
  })

  function enginePosition() {
    return (
      'position fen ' + startFen + (uci.length ? ' moves ' + uci.join(' ') : '')
    )
  }

  function render() {
    if (disposed) return
    const thinking = chess.turn() !== player
    const active = ready && !result && !introducing
    const dests: Dests = new Map()
    if (active && !thinking)
      for (const { from, to } of chess.moves({ verbose: true })) {
        if (!dests.has(from)) dests.set(from, [])
        dests.get(from)!.push(to)
      }
    const pieces = read(chess.fen())
    const custom = new Map<Key, string>()
    for (const [from, to] of queue) {
      const piece = pieces.get(from)
      if (!piece) break
      pieces.delete(from)
      pieces.set(
        to,
        piece.role === 'pawn' && to[1] === (player === 'w' ? '8' : '1')
          ? { color, role: 'queen' }
          : piece,
      )
      if (
        piece.role === 'king' &&
        from === `e${home}` &&
        (to === `g${home}` || to === `c${home}`)
      ) {
        const short = to === `g${home}`
        const rook = pieces.get(short ? `h${home}` : `a${home}`)
        if (rook?.role === 'rook' && rook.color === color) {
          pieces.delete(short ? `h${home}` : `a${home}`)
          pieces.set(short ? `f${home}` : `d${home}`, rook)
        }
      }
      custom.set(from, 'queued')
      custom.set(to, 'queued')
    }
    const origin = board.state.draggable.current?.orig ?? board.state.selected
    if (origin) {
      const before = board.state.pieces.get(origin)
      const after = pieces.get(origin)
      if (!before || !after || !samePiece(before, after)) board.cancelMove()
    }
    const last = uci.at(-1)
    board.set({
      fen: write(pieces),
      turnColor: chess.turn() === 'b' ? 'black' : 'white',
      lastMove: last
        ? [last.slice(0, 2) as Key, last.slice(2, 4) as Key]
        : undefined,
      check: !queue.length && chess.isCheck(),
      highlight: { custom },
      movable: { color: active ? color : undefined, dests },
    })
    update({
      enginePosition: enginePosition(),
      decision,
      fen: chess.fen(),
      remaining,
      since,
      opponentRemaining,
      opponentSince,
      history: chess.history(),
      queue: [...queue],
      thinking: introducing || (thinking && active),
      over: !!result,
      status:
        result ||
        (!ready
          ? 'Loading Stockfish…'
          : introducing
            ? 'Opponent moves first…'
            : thinking
              ? reviewing
                ? 'Checking position…'
                : 'Opponent’s move'
              : !last
                ? 'Make a move to start'
                : chess.isCheck()
                  ? 'You’re in check'
                  : 'Your move'),
    })
  }

  function finish(reason: string) {
    result = reason
    opponentSince = null
    since = null
    queue = []
    clearTimeout(flagTimer)
    clearTimeout(replyTimer)
    worker.terminate()
    board.cancelMove()
    render()
  }

  function record(move: ReturnType<Chess['move']>) {
    uci.push(move.lan)
    sound(!!move.captured)
    checkResult()
    if (!result && goal === 'draw' && drawProgress(move.after) === drawTarget)
      finish(drawSuccess)
  }

  function checkResult() {
    const draw = (reason: string) => finish(verdict(goal, 'draw', reason))
    if (chess.isCheckmate()) {
      const won = chess.turn() !== player
      finish(
        verdict(
          goal,
          won ? 'win' : 'loss',
          won ? 'You won by checkmate' : 'Stockfish won by checkmate',
        ),
      )
    } else if (chess.isStalemate()) draw('Draw by stalemate')
    else if (chess.isThreefoldRepetition()) draw('Draw by repetition')
    else if (chess.isDrawByFiftyMoves()) draw('Draw by 50-move rule')
    else if (chess.isInsufficientMaterial())
      draw('Draw by insufficient material')
  }

  function flag() {
    const playerFlagged = chess.turn() === player
    if (playerFlagged) remaining = 0
    else opponentRemaining = 0
    finish(timeoutVerdict(goal, chess, playerFlagged))
  }

  function startOpponentClock() {
    if (!opponentClock) return
    opponentSince = performance.now()
    flagTimer = window.setTimeout(flag, Math.ceil(opponentRemaining))
  }

  function stopOpponentClock() {
    if (opponentSince === null) return
    clearTimeout(flagTimer)
    opponentRemaining -= performance.now() - opponentSince
    opponentSince = null
    if (opponentRemaining <= 0) flag()
  }

  function play(from: Key, to: Key, premove: boolean) {
    if (disposed || result || !ready || chess.turn() !== player) return
    clearTimeout(flagTimer)
    remaining -= premove ? 100 : since === null ? 0 : performance.now() - since
    since = null
    if (remaining <= 0) return flag()
    record(
      chess.move({ from: from as Square, to: to as Square, promotion: 'q' }),
    )
    if (result) return
    const now = performance.now()
    startOpponentClock()
    turnStarted = now
    replyAt = now + 350 + Math.random() * 350
    turn = {
      fen: chess.fen(),
      position: enginePosition(),
      remaining,
      rating: blitzRating(),
      deadline: now + 680,
    }
    search = new MoveSearch()
    worker.postMessage(turn.position)
    worker.postMessage('go movetime 250')
    render()
  }

  function collect() {
    const pending = board.state.premovable.current
    if (disposed || result || !pending || chess.turn() === player) return
    board.cancelPremove()
    queue.push(pending)
    render()
  }

  function reply(lan: string) {
    if (disposed || result) return
    stopOpponentClock()
    if (result) return
    collect()
    record(chess.move(lan))
    if (result) return
    const next = queue.shift()
    if (
      next &&
      chess
        .moves({ verbose: true })
        .some((m) => m.from === next[0] && m.to === next[1])
    ) {
      if (remaining >= 200) return play(...next, true)
      remaining = 100
    }
    queue = []
    since = performance.now()
    flagTimer = window.setTimeout(flag, Math.ceil(remaining))
    render()
  }

  function showIntro(move: string) {
    const animate = !window.matchMedia('(prefers-reduced-motion: reduce)')
      .matches
    board.set({
      fen,
      lastMove: [move.slice(0, 2) as Key, move.slice(2, 4) as Key],
      animation: { enabled: animate, duration: 200 },
    })
    function landed() {
      if (disposed || result) return
      if (board.state.animation.current) {
        requestAnimationFrame(landed)
        return
      }
      board.set({ animation: { enabled: false } })
      introducing = false
      reply(move)
    }
    landed()
  }

  function cancel() {
    if (introducing) return
    board.cancelMove()
    queue = []
    render()
  }
  function escape(event: KeyboardEvent) {
    if (event.key === 'Escape' && !document.querySelector('dialog[open]'))
      cancel()
  }
  element.addEventListener('contextmenu', cancel)
  window.addEventListener('keydown', escape)
  worker.onmessage = async ({ data }) => {
    if (disposed || result) return
    if (data === 'uciok') {
      worker.postMessage(`setoption name MultiPV value ${multiPv}`)
      worker.postMessage('isready')
    }
    if (data === 'readyok') {
      ready = true
      if (intro)
        replyTimer = window.setTimeout(
          () => showIntro(intro.move),
          Math.max(0, introAt - performance.now()),
        )
      render()
    }
    if (!search) return
    if (data.startsWith('info ')) search.observe(data)
    if (data.startsWith('bestmove ')) {
      const best = data.split(' ')[1]
      const root = search
      search = undefined
      const score = root.playerScore(best)
      if (canAutoComplete(chess, goal, remaining, score, preferences.mates)) {
        stopOpponentClock()
        if (!result)
          finish(verdict(goal, 'win', 'Basic checkmate auto-completed'))
        return
      }
      if (reviewing) {
        const elapsed = reviewStarted - turnStarted
        reviewing = false
        worker.postMessage(`setoption name MultiPV value ${multiPv}`)
        const reason = failure(goal, score)
        if (reason) return finish(reason)
        decision = undefined
        startOpponentClock()
        replyTimer = window.setTimeout(
          () => reply(best),
          Math.max(0, 100 - elapsed),
        )
        render()
        return
      }
      if (needsReview(goal, score)) {
        stopOpponentClock()
        if (result) return
        reviewStarted = performance.now()
        reviewing = true
        search = new MoveSearch()
        worker.postMessage('setoption name MultiPV value 1')
        worker.postMessage(turn.position)
        worker.postMessage('go movetime 1000')
        render()
        return
      }
      const active = () => !disposed && !result
      try {
        decision = await defend(
          turn,
          root,
          best,
          (position, moves) => analyzeReplies(worker, position, moves),
          active,
        )
      } catch (error) {
        console.warn('Using Stockfish only', error)
        decision = undefined
      }
      if (!active()) return
      const candidate = decision?.chosen ?? best
      const move =
        candidate === best ||
        chess.moves({ verbose: true }).some((m) => m.lan === candidate)
          ? candidate
          : best
      replyTimer = window.setTimeout(
        () => reply(move),
        Math.max(0, replyAt - performance.now()),
      )
    }
  }
  worker.onerror = () => finish('Engine failed to load')
  checkResult()
  if (!result) {
    worker.postMessage('uci')
    if (fen !== DEFAULT_POSITION) warmMaia(fen)
    render()
  }
  return {
    cancel,
    setPreferences(next: Preferences) {
      preferences = next
      const enabled = next.opponentClock
      if (enabled === opponentClock) return
      opponentClock = enabled
      if (result || introducing || reviewing || chess.turn() === player) return
      if (enabled) startOpponentClock()
      else stopOpponentClock()
      render()
    },
    flip: () => board.toggleOrientation(),
    destroy() {
      disposed = true
      clearTimeout(flagTimer)
      clearTimeout(replyTimer)
      worker.terminate()
      element.removeEventListener('contextmenu', cancel)
      window.removeEventListener('keydown', escape)
      board.destroy()
    },
  }
}
