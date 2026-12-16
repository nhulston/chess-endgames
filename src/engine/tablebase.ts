import init from './syzygy.wasm?init'

type Tables = {
  memory: WebAssembly.Memory
  FEN: WebAssembly.Global
  probe: (length: number) => number
}

let loading: Promise<Tables | undefined> | undefined

function load() {
  return (loading ??= init()
    .then(({ exports }) => exports as Tables)
    .catch((error) => {
      console.warn('Using Stockfish for verification', error)
      return undefined
    }))
}

export function supported(fen: string) {
  const [board, , castling] = fen.split(' ')
  return castling === '-' && board.replace(/[0-9/]/g, '').length <= 4
}

export function warmTables(fen: string) {
  if (supported(fen)) void load()
}

// Called after the player's move. Syzygy reports the opponent's perspective.
export async function playerOutcome(fen: string) {
  const tables = await load()
  if (!tables || fen.length > 128) return
  const input = new Uint8Array(tables.memory.buffer, tables.FEN.value, 128)
  new TextEncoder().encodeInto(fen, input)
  switch (tables.probe(fen.length)) {
    case -1:
      return 'win'
    case 0:
      return 'draw'
    case 1:
      return 'loss'
  }
}
