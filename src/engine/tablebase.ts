import { probe, type Tables } from './syzygy'
import init from './syzygy.wasm?init'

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
  if (!tables) return
  switch (probe(tables, fen)) {
    case -1:
      return 'win'
    case 0:
      return 'draw'
    case 1:
      return 'loss'
  }
}

export async function tablebaseProbe(fen: string) {
  if (!supported(fen)) return
  const tables = await load()
  if (tables) return (position: string) => probe(tables, position)
}
