import { Chess, type Move } from 'chess.js'

export type Backend = 'wasm' | 'webgpu'
export type Request = {
  id: number
  fens: string[]
  rating: number
  backend: Backend
}
export type Prediction = { lan: string; san: string; probability: number }
export type Response = {
  id: number
  error?: string
  predictions: Prediction[][]
  load: number
  inference: number
  total: number
}

function square(key: string, black: boolean) {
  const rank = Number(key[1]) - 1
  return (black ? 7 - rank : rank) * 8 + key.charCodeAt(0) - 97
}

export function moveIndex(move: Move) {
  const from = square(move.from, move.color === 'b')
  const to = square(move.to, move.color === 'b')
  if (move.promotion)
    return (
      4096 + ((from % 8) * 8 + (to % 8)) * 4 + 'qrbn'.indexOf(move.promotion)
    )
  return from * 64 + to
}

export function encode(board: Chess, tokens: Float32Array, offset: number) {
  const turn = board.turn()
  for (const row of board.board())
    for (const piece of row) {
      if (!piece) continue
      const channel =
        'pnbrqk'.indexOf(piece.type) + (turn === piece.color ? 0 : 6)
      tokens[offset + square(piece.square, turn === 'b') * 12 + channel] = 1
    }
}

export function decode(board: Chess, logits: Float32Array) {
  const moves = board
    .moves({ verbose: true })
    .map((move) => ({
      lan: move.lan,
      san: move.san,
      logit: logits[moveIndex(move)],
    }))
  if (!moves.length) return []
  const max = Math.max(...moves.map((m) => m.logit))
  const weights = moves.map((m) => Math.exp(m.logit - max))
  const sum = weights.reduce((a, b) => a + b, 0)
  if (!Number.isFinite(sum)) throw new Error('Invalid Maia output')
  return moves
    .map((m, i) => ({ lan: m.lan, san: m.san, probability: weights[i] / sum }))
    .sort((a, b) => b.probability - a.probability)
}
