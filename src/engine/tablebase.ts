import { Chess } from 'chess.js'
import { preserveMaterial } from './resistance'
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
  if (tables) return probe(tables, fen)
}

function probe(tables: Tables, fen: string) {
  if (fen.length > 128) return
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

export async function tablebaseDefenses(fen: string) {
  if (!supported(fen)) return
  const tables = await load()
  if (!tables) return
  const outcome = probe(tables, fen)
  const chess = new Chess(fen)
  if (outcome === 'draw') {
    // The only way to keep the material can fall outside Stockfish's top five.
    const draws = chess
      .moves({ verbose: true })
      .filter((move) => probe(tables, move.after) === 'draw')
    if (!draws.length) return
    return preserveMaterial(draws)
      .filter(
        (move) =>
          !move.promotion ||
          move.promotion === 'q' ||
          !draws.some((other) => other.lan === move.from + move.to + 'q'),
      )
      .map((move) => move.lan)
  }

  const [board, turn] = fen.split(' ')
  const pawnColor = turn === 'b' ? 'w' : 'b'
  const material = board.replace(/[0-9/]/g, '')
  if (
    outcome !== 'win' ||
    material.length !== 3 ||
    !material.includes(pawnColor === 'w' ? 'P' : 'p')
  )
    return
  const [pawn] = chess.findPiece({ type: 'p', color: pawnColor })
  const nextRank = Number(pawn[1]) + (pawnColor === 'w' ? 1 : -1)
  const defenses = []
  for (const move of chess.moves({ verbose: true })) {
    const replies = new Chess(move.after)
      .moves({ verbose: true })
      .filter((reply) => !reply.promotion || reply.promotion === 'q')
    let wins = 0
    for (const reply of replies) {
      const outcome = probe(tables, reply.after)
      if (!outcome) return
      if (outcome === 'win') wins++
    }
    // Break ties by closing in on the pawn’s path. A forced win with no
    // way to go wrong gives the player the easiest conversion.
    const distance =
      Math.abs(move.to.charCodeAt(0) - pawn.charCodeAt(0)) +
      Math.abs(Number(move.to[1]) - nextRank)
    defenses.push({
      move: move.lan,
      wins: wins === replies.length ? Infinity : wins,
      distance,
    })
  }
  const fewest = Math.min(...defenses.map((d) => d.wins))
  const toughest = defenses.filter((d) => d.wins === fewest)
  const closest = Math.min(...toughest.map((d) => d.distance))
  return toughest.filter((d) => d.distance === closest).map((d) => d.move)
}
