import { findTraps } from './traps'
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

function probe(tables: Tables, fen: string) {
  if (fen.length > 128) return
  const input = new Uint8Array(tables.memory.buffer, tables.FEN.value, 128)
  new TextEncoder().encodeInto(fen, input)
  const result = tables.probe(fen.length)
  if (result === -1 || result === 0 || result === 1) return result
}

export async function tablebaseDefenses(fen: string, previous?: string) {
  if (!supported(fen)) return
  const tables = await load()
  if (tables)
    return findTraps(fen, (position) => probe(tables, position), previous)
}
