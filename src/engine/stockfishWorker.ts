import engine from 'stockfish/bin/stockfish-19-lite-single.js?url'
import wasm from 'stockfish/bin/stockfish-19-lite-single.wasm?url'

import { createSession, type SessionEvents } from './stockfishSession'

export function createStockfish(events?: SessionEvents) {
  const worker = new Worker(
    engine + '#' + encodeURIComponent(new URL(wasm, location.href).href),
  )
  return createSession(worker, events)
}
