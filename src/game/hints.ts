import type { Chess, Move } from 'chess.js'
import type { Key } from '@lichess-org/chessground/types'
import { createStockfish } from '../engine/stockfishWorker'

export function createHints(
  chess: Chess,
  position: () => string,
  display: (from: Key, to?: Key) => void,
) {
  let worker: Worker | undefined
  let best: Move | undefined
  let solution = false

  function draw() {
    if (best) display(best.from, solution ? best.to : undefined)
  }

  function clear() {
    worker?.terminate()
    worker = undefined
    best = undefined
  }

  function show(fullMove: boolean) {
    solution = fullMove
    if (worker) return draw()

    // Restrict the search to moves the player can make with auto-queen.
    const legal = new Map(
      chess
        .moves({ verbose: true })
        .filter((m) => !m.promotion || m.promotion === 'q')
        .map((m) => [m.lan, m]),
    )
    const engine = createStockfish()
    worker = engine
    engine.onerror = () => {
      if (worker === engine) clear()
    }
    engine.onmessage = ({ data }: MessageEvent<string>) => {
      if (worker !== engine) return
      if (data === 'uciok') engine.postMessage('isready')
      if (data === 'readyok') {
        engine.postMessage(position())
        engine.postMessage(
          'go infinite searchmoves ' + [...legal.keys()].join(' '),
        )
      }
      const lan = data.match(/(?:^bestmove | pv )(\S+)/)?.[1]
      const next = lan && legal.get(lan)
      if (!next || next === best) return
      best = next
      draw()
    }
    engine.postMessage('uci')
  }

  return { show, clear }
}
