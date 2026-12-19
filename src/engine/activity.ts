import type { Chess, Move, Square } from 'chess.js'

const file = (square: Square) => square.charCodeAt(0)
const rank = (square: Square) => Number(square[1])

// Prefer reaching the pawn's path, with a smaller bonus for covering promotion.
function kingDistance(king: Square, pawn: Square, white: boolean) {
  const dx = Math.abs(file(king) - file(pawn))
  const next = rank(pawn) + (white ? 1 : -1)
  const promotion = white ? 8 : 1
  return (
    dx +
    Math.abs(rank(king) - next) +
    0.5 * Math.max(dx, Math.abs(rank(king) - promotion))
  )
}

// Used only to separate otherwise comparable defenses.
export function activity(
  board: Chess,
  move: Move,
  losing: boolean,
  previous?: string,
) {
  const enemy = board.turn()
  const attacked = board.isAttacked(move.to, enemy)
  const loose = attacked && !board.isAttacked(move.to, move.color)
  const check = board.inCheck()
  const pieces = board
    .board()
    .flat()
    .filter((p) => p !== null)
  const pawns = pieces.filter((p) => p.type === 'p')

  if (move.captured && !attacked) return 1
  // An equal trade with an immediate recapture makes conversion easier.
  if (attacked && move.captured === move.piece) return losing ? -1 : 0
  if (loose) return -1

  let score = check ? 0.6 : 0
  if (move.piece === 'k' && pawns.length) {
    const distance = (square: Square) =>
      Math.min(
        ...pawns.map((p) => kingDistance(square, p.square, p.color === 'w')),
      )
    score += 0.35 * (distance(move.from) - distance(move.to))
  }
  if (move.piece === 'p') {
    const direction = move.color === 'w' ? 1 : -1
    const passed = !pawns.some(
      (p) =>
        p.color === enemy &&
        Math.abs(file(p.square) - file(move.to)) <= 1 &&
        (rank(p.square) - rank(move.to)) * direction > 0,
    )
    if (passed) score += move.promotion ? 1 : 0.65
  }
  const threat = pieces.some(
    (p) =>
      p.color === enemy &&
      p.type !== 'k' &&
      !board.isAttacked(p.square, enemy) &&
      board.attackers(p.square, move.color).includes(move.to),
  )
  if (threat) score += 0.5

  // A retreat with a threat or check can be productive, even on the same squares.
  if (!check && !threat && !move.captured && previous === move.to + move.from)
    score -= 0.8
  return Math.max(-1, Math.min(1, score))
}
