import engine from 'stockfish/bin/stockfish-19-lite-single.js?url'
import wasm from 'stockfish/bin/stockfish-19-lite-single.wasm?url'

export function createStockfish() {
  return new Worker(
    engine + '#' + encodeURIComponent(new URL(wasm, location.href).href),
  )
}
