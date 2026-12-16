import { createHints } from './hints'
import { createClocks, type ClockReading } from './clocks'
import type { Preferences } from '../settings/preferences'
import type { Position } from '../positions'
import {
  positionResult,
  timeoutVerdict,
  verifyEvaluation,
  verifyOutcome,
  type GameResult,
} from './verification'
import { Chess, DEFAULT_POSITION, type Square } from 'chess.js'
import { blitzRating } from '../settings/rating'
import { warmMaia } from '../engine/maia/client'
import { startTurn, defend, analyzeReplies } from '../engine/opponent'
import type { Decision } from '../engine/resistance'
import { MoveSearch, multiPv } from '../engine/stockfish'
import { cancel as cancelDrawing } from '@lichess-org/chessground/draw'
import { Chessground } from '@lichess-org/chessground'
import { read, write } from '@lichess-org/chessground/fen'
import { samePiece } from '@lichess-org/chessground/util'
import type { Dests, Key } from '@lichess-org/chessground/types'
import { playerOutcome, supported, warmTables } from '../engine/tablebase'
import { createStockfish } from '../engine/stockfishWorker'

type Intent = [Key, Key]
export type Snapshot = {
  decision?: Decision
  fen: string
  enginePosition: string
  status: string
  history: string[]
  queue: Intent[]
  playerClock: ClockReading
  opponentClock: ClockReading
  timeLocked: boolean
  canUndo: boolean
  result?: GameResult
  thinking: boolean
}

export function createGame(
  element: HTMLElement,
  seconds: number,
  { fen, goal, intro }: Position,
  update: (state: Snapshot) => void,
  sound: (capture: boolean) => void,
  onPass: () => void,
) {
  const startFen = intro?.fen ?? fen
  const chess = new Chess(startFen)
  const player = fen.split(' ')[1]
  const introAt = performance.now() + 1500
  let introducing = !!intro
  const color = player === 'w' ? 'white' : 'black'
  const home = player === 'w' ? '1' : '8'
  let worker = createStockfish()
  const clocks = createClocks(seconds, (side) =>
    finish(timeoutVerdict(goal, chess, side === 'player')),
  )
  let lastTurn:
    | { ply: number; times: ReturnType<typeof clocks.turnStart> }
    | undefined
  let resumeAt: number | undefined
  let preferences: Preferences
  let ready = false
  let result: GameResult | undefined
  let disposed = false
  let queue: Intent[] = []
  let replyTimer: number
  let search: MoveSearch | undefined
  let reviewing = false
  let verified = false
  let decision: Decision | undefined
  let turn: ReturnType<typeof startTurn>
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
    drawable: {
      defaultSnapToValidMove: false,
      onChange: () => board.set({ highlight: { custom: highlights() } }),
    },
    draggable: { showGhost: true },
    blockTouchScroll: true,
  })

  let hintSquare: Key | undefined
  const hints = createHints(chess, enginePosition, (from, to) => {
    hintSquare = to ? undefined : from
    board.set({
      highlight: { custom: highlights() },
      drawable: {
        autoShapes: to ? [{ orig: from, dest: to, brush: 'blue' }] : [],
      },
    })
  })

  function clearHint() {
    hints.clear()
    hintSquare = undefined
    board.setAutoShapes([])
  }

  function highlights() {
    const custom = new Map<Key, string>()
    for (const shape of board.state.drawable.shapes)
      if (!shape.dest) custom.set(shape.orig, 'marked')
    for (const [from, to] of queue) {
      custom.set(from, 'queued')
      custom.set(to, 'queued')
    }
    if (hintSquare) custom.set(hintSquare, 'hint')
    return custom
  }

  function clearDrawings() {
    clearHint()
    cancelDrawing(board.state)
    board.setShapes([])
  }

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
      highlight: { custom: highlights() },
      drawable: { shapes: board.state.drawable.shapes },
      movable: { color: active ? color : undefined, dests },
    })
    update({
      enginePosition: enginePosition(),
      decision,
      fen: chess.fen(),
      playerClock: clocks.player,
      opponentClock: clocks.opponent,
      history: chess.history(),
      queue: [...queue],
      thinking: introducing || (thinking && active),
      timeLocked:
        !result &&
        (!!last || resumeAt !== undefined || clocks.player.since !== null),
      canUndo: result?.challenge === 'failed' && !!lastTurn,
      result,
      status:
        !ready || result ? '' : thinking ? 'Opponent’s move' : 'Your move',
    })
  }

  function finish(final: GameResult) {
    result = final
    if (final.challenge === 'passed') onPass()
    clearHint()
    clocks.stop()
    queue = []
    clearTimeout(replyTimer)
    worker.terminate()
    board.cancelMove()
    render()
  }

  function record(move: ReturnType<Chess['move']>) {
    clearDrawings()
    uci.push(move.lan)
    sound(!!move.captured)
    checkResult()
  }

  function checkResult() {
    const final = positionResult(chess, goal, player)
    if (final) finish(final)
  }

  async function play(from: Key, to: Key, premove: boolean) {
    if (disposed || result || !ready || chess.turn() !== player) return
    const times = clocks.turnStart()
    clocks.playerMoved(premove)
    if (result) return
    lastTurn = { ply: uci.length, times }
    const played = chess.move({
      from: from as Square,
      to: to as Square,
      promotion: 'q',
    })
    record(played)
    if (result) return
    verified = false
    if (goal !== 'free' && supported(played.after)) {
      render()
      const outcome = await playerOutcome(played.after)
      if (disposed || result) return
      if (outcome) {
        verified = true
        const final = verifyOutcome(
          chess,
          goal,
          outcome,
          clocks.player.remaining,
          preferences.mates,
        )
        if (final) return finish(final)
      }
    }
    clocks.startOpponent()
    turn = startTurn(
      chess,
      played,
      decision,
      enginePosition(),
      clocks.player.remaining,
      blitzRating(),
    )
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
    clocks.pause()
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
    )
      return play(...next, true)
    queue = []
    clocks.startPlayer()
    render()
  }

  function showIntro(move: string) {
    clearDrawings()
    const animate = !window.matchMedia('(prefers-reduced-motion: reduce)')
      .matches
    board.set({
      fen,
      highlight: { custom: highlights() },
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
  function shortcut(event: KeyboardEvent) {
    if (document.querySelector('dialog[open]')) return
    if (event.key === 'Escape') {
      clearHint()
      return cancel()
    }
    if (
      !ready ||
      introducing ||
      result ||
      chess.turn() !== player ||
      event.repeat ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey ||
      (event.target instanceof HTMLElement &&
        event.target.matches('input, textarea, select, [contenteditable]'))
    )
      return
    const key = event.key.toLowerCase()
    if (key === 'h' || key === 's') hints.show(key === 's')
  }
  function cancelQueuedMove(event: MouseEvent) {
    if (
      event.button !== 2 ||
      (!queue.length && !board.state.premovable.current)
    )
      return
    event.stopPropagation()
    event.preventDefault()
    cancel()
  }
  function finishDrawing(event: MouseEvent) {
    const drawing = board.state.drawable.current
    if (!drawing || event.button !== 2) return
    // A quick click can finish before Chessground samples the pointer on the next frame.
    const key = board.getKeyAtDomPos([event.clientX, event.clientY])
    drawing.mouseSq = key
    drawing.dest = key === drawing.orig ? undefined : key
  }
  element.addEventListener('mousedown', cancelQueuedMove, true)
  element.addEventListener('mouseup', finishDrawing)
  window.addEventListener('keydown', shortcut)
  async function onMessage({ data, target }: MessageEvent<string>) {
    if (disposed || result || target !== worker) return
    if (data === 'uciok') {
      worker.postMessage(`setoption name MultiPV value ${multiPv}`)
      worker.postMessage('isready')
    }
    if (data === 'readyok') {
      if (resumeAt !== undefined) {
        replyTimer = window.setTimeout(
          () => {
            resumeAt = undefined
            ready = true
            clocks.startPlayer()
            render()
          },
          Math.max(0, resumeAt - performance.now()),
        )
        return
      }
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
      const evaluation = verified
        ? undefined
        : verifyEvaluation(chess, goal, score, {
            reviewing,
            remaining: clocks.player.remaining,
            mates: preferences.mates,
          })
      if (evaluation && evaluation !== 'review') {
        clocks.pause()
        if (!result) finish(evaluation)
        return
      }
      if (reviewing) {
        reviewing = false
        worker.postMessage(`setoption name MultiPV value ${multiPv}`)
        decision = undefined
        const delay = clocks.resumeAfterReview()
        replyTimer = window.setTimeout(() => reply(best), delay)
        render()
        return
      }
      if (evaluation === 'review') {
        clocks.pauseForReview()
        if (result) return
        reviewing = true
        search = new MoveSearch()
        worker.postMessage('setoption name MultiPV value 1')
        worker.postMessage(turn.position)
        worker.postMessage('go movetime 1000')
        render()
        return
      }
      const active = () => !disposed && !result && worker === target
      try {
        const defense = await defend(
          turn,
          root,
          best,
          (position, moves) => analyzeReplies(worker, position, moves),
          active,
        )
        if (active()) decision = defense
      } catch (error) {
        if (!active()) return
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
        Math.max(0, turn.replyAt(move) - performance.now()),
      )
    }
  }
  function startEngine() {
    worker.onmessage = onMessage
    worker.onerror = (event) => {
      if (!disposed && !result && event.target === worker)
        finish({
          outcome: 'unfinished',
          challenge: null,
          reason: 'engineError',
        })
    }
    worker.postMessage('uci')
  }

  function undo() {
    if (disposed || result?.challenge !== 'failed' || !lastTurn) return
    while (uci.length > lastTurn.ply) {
      chess.undo()
      uci.pop()
    }
    clearDrawings()
    clocks.restore(lastTurn.times)
    clocks.setOpponentEnabled(preferences.opponentClock)
    lastTurn = undefined
    result = undefined
    decision = undefined
    search = undefined
    reviewing = false
    ready = false
    resumeAt = performance.now() + 1000
    worker = createStockfish()
    startEngine()
    render()
  }

  checkResult()
  if (!result) {
    startEngine()
    if (goal !== 'free') warmTables(fen)
    if (fen !== DEFAULT_POSITION) warmMaia(fen, blitzRating())
    render()
  }
  return {
    cancel,
    undo,
    setPreferences(next: Preferences) {
      preferences = next
      if (result) return
      clocks.setOpponentEnabled(next.opponentClock)
      render()
    },
    flip: () => board.toggleOrientation(),
    destroy() {
      disposed = true
      hints.clear()
      clocks.stop()
      clearTimeout(replyTimer)
      worker.terminate()
      element.removeEventListener('mousedown', cancelQueuedMove, true)
      element.removeEventListener('mouseup', finishDrawing)
      cancelDrawing(board.state)
      window.removeEventListener('keydown', shortcut)
      board.destroy()
    },
  }
}
