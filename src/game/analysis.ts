import type { Chess, Move } from 'chess.js'
import type { Key } from '@lichess-org/chessground/types'
import type { Line, Score } from '../engine/stockfish'
import { createStockfish } from '../engine/stockfishWorker'

export function createAnalysis(
  chess: Chess,
  display: (from: Key, to?: Key) => void,
  publish: () => void,
) {
  let engine: ReturnType<typeof createStockfish> | undefined
  let position = ''
  let visible = false
  let count = 0
  let lines: Line[] = []
  let score: Score | undefined
  let hint: 'piece' | 'solution' | undefined
  let best: string | undefined
  let legal: Map<string, Move> | undefined
  let timer: number | undefined
  let running = false
  let restricted = false

  function draw() {
    if (!hint || !best || !legal) return
    const move = legal.get(best)
    if (move) display(move.from, hint === 'solution' ? move.to : undefined)
    else if (!restricted && /[rbn]$/.test(best)) {
      // The board auto-queens. Keep the unrestricted score and find a playable hint.
      start([...legal.keys()])
    }
  }

  function limit() {
    if (hint || timer !== undefined || !running) return
    timer = window.setTimeout(() => {
      timer = undefined
      running = false
      engine?.cancel()
    }, 1000)
  }

  function start(moves?: string[]) {
    engine ??= createStockfish({ error: destroy })
    running = true
    restricted = !!moves
    engine.analyze(
      position,
      (value, move) => {
        if (value && !restricted) {
          score = value
          if (visible) publish()
        }
        if (move && move !== best) {
          best = move
          draw()
        }
        limit()
      },
      moves,
    )
  }

  function destroy() {
    clearTimeout(timer)
    timer = undefined
    engine?.destroy()
    engine = undefined
    running = false
  }

  function sync(next: string, showBar: boolean, variations = 0, final?: Score) {
    if (final) {
      destroy()
      position = ''
      lines = []
      score = final
      return
    }
    if (next === position && visible === showBar && count === variations) return
    visible = showBar
    if (next !== position || count !== variations) {
      if (next !== position) score = best = undefined
      position = next
      count = variations
      lines = []
      clearTimeout(timer)
      timer = undefined
      running = false
    }
    if (count) {
      if (running) return
      engine ??= createStockfish({ error: destroy })
      running = true
      engine.variations(position, count, (batch) => {
        lines = batch
        const { cp, mateIn } = batch[0]
        score = { value: mateIn ?? cp, mate: mateIn !== undefined }
        publish()
      })
    } else if (!visible && !hint) destroy()
    else if (!running) start()
  }

  function clear() {
    hint = legal = undefined
    if (count) return
    if (!visible) destroy()
    else limit()
  }

  function show(solution: boolean) {
    hint = solution ? 'solution' : 'piece'
    clearTimeout(timer)
    timer = undefined
    legal ??= new Map(
      chess
        .moves({ verbose: true })
        .filter((m) => !m.promotion || m.promotion === 'q')
        .map((m) => [m.lan, m]),
    )
    draw()
    if (!running) start()
  }

  return {
    sync,
    show,
    clear,
    destroy,
    get lines() {
      return lines
    },
    get score() {
      return score
    },
  }
}
