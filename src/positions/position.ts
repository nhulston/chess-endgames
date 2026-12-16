import { Chess, validateFen, type Square } from 'chess.js'

export const difficulties = [
  'Beginner',
  'Easy',
  'Medium',
  'Hard',
  'Extreme',
] as const
export type Difficulty = (typeof difficulties)[number]

export function positionError(fen: string) {
  const { error } = validateFen(fen)
  if (error) return error
  const [, , rights, target, half, full] = fen.split(' ')
  if (
    ![half, full].every(
      (n) => /^\d+$/.test(n) && Number.isSafeInteger(Number(n)),
    )
  )
    return 'Use whole numbers for both move counters.'

  const chess = new Chess(fen)
  const previous = chess.turn() === 'w' ? 'b' : 'w'
  const [king] = chess.findPiece({ type: 'k', color: previous })
  if (chess.isAttacked(king, chess.turn()))
    return 'The side that just moved cannot be in check.'

  if (!/^(-|K?Q?k?q?)$/.test(rights))
    return 'Use KQkq order for castling rights, or a hyphen for none.'
  for (const right of rights) {
    if (right === '-') continue
    const white = right === right.toUpperCase()
    const rank = white ? '1' : '8'
    const rookFile = right.toLowerCase() === 'k' ? 'h' : 'a'
    const rook = chess.get(`${rookFile}${rank}`)
    const king = chess.get(`e${rank}`)
    const color = white ? 'w' : 'b'
    if (
      rook?.type !== 'r' ||
      king?.type !== 'k' ||
      rook.color !== color ||
      king.color !== color
    )
      return 'Castling rights don’t match the king and rook positions.'
  }
  if (target !== '-') {
    const pawn = chess.get(
      `${target[0]}${previous === 'w' ? '4' : '5'}` as Square,
    )
    if (
      chess.get(target as Square) ||
      pawn?.type !== 'p' ||
      pawn.color !== previous
    )
      return 'The en passant square doesn’t match the position.'
  }
}
