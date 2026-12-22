import { createAnalysis } from './analysis'
import { createClocks, type ClockReading, type StartingSeconds } from './clocks'
import type { Preferences } from '../settings/preferences'
import type { Position } from '../positions'
import {
  positionResult,
  timeoutVerdict,
  verifyEvaluation,
  verifyOutcome,
  type GameResult,
} from './verification'
import { Chess, DEFAULT_POSITION, type Move, type Square } from 'chess.js'
import { blitzRating } from '../settings/rating'
import { warmMaia } from '../engine/maia/client'
import { startTurn, defend } from '../engine/opponent'
import type { Decision } from '../engine/resistance'
import {
  enginePosition,
  multiPv,
  type Line,
  type Score,
} from '../engine/stockfish'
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
  score?: Score
  showBar: boolean
  ply: number
  linesOpen: boolean
  lines: Line[]
  terminal: boolean
  status: string
  history: string[]
  queue: Intent[]
  playerClock: ClockReading
  opponentClock: ClockReading
  canUndo: boolean
  result?: GameResult
  thinking: boolean
}

export function createGame(
  element: HTMLElement,
  seconds: StartingSeconds,
  { fen, goal, intro, practiceMate }: Position,
  update: (state: Snapshot) => void,
  sound: (capture: boolean) => void,
  onPass: () => void,
) {
  const startFen = intro?.fen ?? fen
  const chess = new Chess(startFen)
  const player = fen.split(' ')[1]
  const introAt = performance.now() + 1500
  let introPhase: 'waiting' | 'moving' | undefined = intro
    ? 'waiting'
    : undefined
  const color = player === 'w' ? 'white' : 'black'
  const home = player === 'w' ? '1' : '8'
  let engine = startEngine()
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
  let decision: Decision | undefined
  const moves: Move[] = []
  let ply = 0
  let linesOpen = false
  const positionAt = (index: number) =>
    enginePosition(
      startFen,
      moves.slice(0, index).map((m) => m.lan),
    )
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

  let snapshot: Snapshot
  let hintSquare: Key | undefined
  const analysis = createAnalysis(
    chess,
    (from, to) => {
      hintSquare = to ? undefined : from
      board.set({
        highlight: { custom: highlights() },
        drawable: {
          autoShapes: to ? [{ orig: from, dest: to, brush: 'blue' }] : [],
        },
      })
    },
    () => update({ ...snapshot, score: analysis.score, lines: analysis.lines }),
  )

  function clearHint() {
    analysis.clear()
    hintSquare = undefined
    board.setAutoShapes([])
  }

  function highlights() {
    const custom = new Map<Key, string>()
    for (const shape of board.state.drawable.shapes)
      if (!shape.dest) custom.set(shape.orig, 'marked')
    for (const [from, to] of ply === moves.length ? queue : []) {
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

  function render() {
    if (disposed) return
    const thinking = chess.turn() !== player
    const live = ply === moves.length
    const last = moves[ply - 1]
    const displayed = live ? chess : new Chess(last?.after ?? startFen)
    const active = live && !result && (ready || !!introPhase)
    const moving = introPhase === 'moving'
    const dests: Dests = new Map()
    if (active && !thinking)
      for (const { from, to } of chess.moves({ verbose: true })) {
        if (!dests.has(from)) dests.set(from, [])
        dests.get(from)!.push(to)
      }
    const pieces = read(moving ? fen : displayed.fen())
    for (const [from, to] of ply === moves.length ? queue : []) {
      const piece = pieces.get(from)
      if (!piece || piece.color !== color) break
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
    const lan = moving ? intro?.move : last?.lan
    board.set({
      fen: write(pieces),
      turnColor: displayed.turn() === 'b' ? 'black' : 'white',
      lastMove: lan
        ? [lan.slice(0, 2) as Key, lan.slice(2, 4) as Key]
        : undefined,
      check: !moving && (!live || !queue.length) && displayed.isCheck(),
      highlight: { custom: highlights() },
      drawable: { shapes: board.state.drawable.shapes },
      movable: { color: active ? color : undefined, dests },
    })
    const showBar = result
      ? (preferences?.showAfterDrill ?? true)
      : (preferences?.showAnalysis ?? false)
    const terminal =
      !!result &&
      live &&
      (result.reason === 'insufficientMaterial' || chess.isGameOver())
    const count =
      linesOpen && !terminal ? Math.min(multiPv, displayed.moves().length) : 0
    analysis.sync(
      positionAt(ply),
      showBar,
      count,
      terminal ? { value: 0, mate: chess.isCheckmate() } : undefined,
    )
    snapshot = {
      ply,
      linesOpen,
      terminal,
      showBar,
      lines: analysis.lines,
      score: analysis.score,
      decision,
      fen: displayed.fen(),
      playerClock: clocks.player,
      opponentClock: clocks.opponent,
      history: moves.map((m) => m.san),
      queue: [...queue],
      thinking: thinking && !result,
      canUndo: result?.challenge === 'failed' && !!lastTurn,
      result,
      status:
        !ready || result ? '' : thinking ? 'Opponent’s move' : 'Your move',
    }
    update(snapshot)
  }

  function finish(final: GameResult) {
    result = final
    ply = moves.length
    linesOpen = true
    if (final.challenge === 'passed') onPass()
    clearHint()
    clocks.stop()
    queue = []
    clearTimeout(replyTimer)
    engine.destroy()
    board.cancelMove()
    render()
  }

  function record(move: ReturnType<Chess['move']>) {
    clearDrawings()
    ply = moves.push(move)
    sound(!!move.captured)
    checkResult()
  }

  function checkResult() {
    const final = positionResult(chess, goal, player)
    if (final) finish(final)
  }

  async function play(from: Key, to: Key, premove: boolean) {
    if (
      disposed ||
      result ||
      !ready ||
      ply !== moves.length ||
      chess.turn() !== player
    )
      return
    const times = clocks.turnStart()
    clocks.playerMoved(premove)
    if (result) return
    lastTurn = { ply: moves.length, times }
    const played = chess.move({
      from: from as Square,
      to: to as Square,
      promotion: 'q',
    })
    record(played)
    if (result) return
    let verified = false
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
    const turn = startTurn(
      chess,
      moves,
      decision,
      positionAt(moves.length),
      clocks.player.remaining,
      blitzRating(),
    )
    const session = engine
    const active = () => !disposed && !result && engine === session
    const request = session.findMove(turn.position)
    render()
    const root = await request
    if (!root || !active()) return
    const { best, search } = root
    function evaluate(score: number | undefined, reviewing: boolean) {
      return verifyEvaluation(chess, goal, score, {
        reviewing,
        remaining: clocks.player.remaining,
        mates: preferences.mates,
      })
    }
    const evaluation = verified ? undefined : evaluate(root.score, false)
    if (evaluation === 'review') {
      clocks.pauseForReview()
      if (result) return
      render()
      const review = await session.findMove(turn.position, 'review')
      if (!review || !active()) return
      const final = evaluate(review.score, true)
      if (final && final !== 'review') return finish(final)
      decision = undefined
      const delay = clocks.resumeAfterReview()
      replyTimer = window.setTimeout(() => reply(review.best), delay)
      render()
      return
    }
    if (evaluation) {
      clocks.pause()
      if (!result) finish(evaluation)
      return
    }
    try {
      const defense = await defend(turn, search, best, session.replies, active)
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

  function collect() {
    const pending = board.state.premovable.current
    if (
      disposed ||
      result ||
      ply !== moves.length ||
      !pending ||
      chess.turn() === player
    )
      return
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
    introPhase = 'moving'
    board.set({ animation: { enabled: animate, duration: 200 } })
    render()
    function landed() {
      if (disposed || result) return
      if (board.state.animation.current) {
        requestAnimationFrame(landed)
        return
      }
      board.set({ animation: { enabled: false } })
      introPhase = undefined
      reply(move)
    }
    landed()
  }

  function cancel() {
    board.cancelMove()
    queue = []
    render()
  }
  function seek(index: number) {
    if (disposed || introPhase || (!ready && !result)) return
    const target = Math.max(0, Math.min(moves.length, index))
    if (target === ply) return
    board.cancelMove()
    clearDrawings()
    ply = target
    render()
  }

  function shortcut(event: KeyboardEvent) {
    if (
      event.ctrlKey ||
      event.metaKey ||
      event.altKey ||
      (event.target instanceof HTMLElement &&
        event.target.matches('input, textarea, select, [contenteditable]'))
    )
      return
    const dialog = document.querySelector<HTMLDialogElement>('dialog[open]')
    const navigation: Record<string, number> = {
      ArrowLeft: ply - 1,
      ArrowRight: ply + 1,
      ArrowUp: 0,
      ArrowDown: moves.length,
    }
    if (Object.hasOwn(navigation, event.key)) {
      if (dialog && !dialog.classList.contains('result')) return
      event.preventDefault()
      dialog?.close()
      seek(navigation[event.key])
      return
    }
    if (dialog) return
    if (event.key === 'Escape') {
      clearHint()
      return cancel()
    }
    if (
      !ready ||
      result ||
      ply !== moves.length ||
      chess.turn() !== player ||
      event.repeat
    )
      return
    const key = event.key.toLowerCase()
    if (key === 'h' || key === 's') analysis.show(key === 's')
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
  function startEngine() {
    return createStockfish({
      ready() {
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
      },
      error() {
        finish({
          outcome: 'unfinished',
          challenge: null,
          reason: 'engineError',
        })
      },
    })
  }

  function undo() {
    if (disposed || result?.challenge !== 'failed' || !lastTurn) return
    while (moves.length > lastTurn.ply) {
      chess.undo()
      moves.pop()
    }
    clearDrawings()
    ply = moves.length
    linesOpen = false
    clocks.restore(lastTurn.times)
    clocks.setOpponentEnabled(preferences.opponentClock)
    lastTurn = undefined
    result = undefined
    decision = undefined
    ready = false
    resumeAt = performance.now() + 1000
    engine = startEngine()
    render()
  }

  checkResult()
  if (!result) {
    if (goal !== 'free') warmTables(fen)
    if (fen !== DEFAULT_POSITION) warmMaia(fen, blitzRating())
    render()
  }
  return {
    cancel,
    undo,
    seek,
    showLines(open: boolean) {
      if (!result) return
      linesOpen = open
      render()
    },
    setPreferences(next: Preferences) {
      preferences = practiceMate ? { ...next, mates: [] } : next
      if (!result) clocks.setOpponentEnabled(next.opponentClock)
      render()
    },
    flip: () => board.toggleOrientation(),
    destroy() {
      disposed = true
      analysis.destroy()
      clocks.stop()
      clearTimeout(replyTimer)
      engine.destroy()
      element.removeEventListener('mousedown', cancelQueuedMove, true)
      element.removeEventListener('mouseup', finishDrawing)
      cancelDrawing(board.state)
      window.removeEventListener('keydown', shortcut)
      board.destroy()
    },
  }
}
