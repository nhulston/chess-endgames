import type { Chess } from 'chess.js'

export type Goal = 'free' | 'win' | 'draw'
type Outcome = 'win' | 'draw' | 'loss'

export const drawTarget = 20
export const drawSuccess = 'Draw successful'

export function drawProgress(fen: string) {
  return Math.min(drawTarget, Math.floor(Number(fen.split(' ')[4]) / 2))
}

export function needsReview(goal: Goal, playerCp: number | undefined) {
  if (playerCp === undefined || goal === 'free') return false
  return goal === 'win' ? playerCp < 100 : playerCp < -150
}

export function failure(goal: Goal, playerCp: number | undefined) {
  if (playerCp === undefined || goal === 'free') return
  if (playerCp < -150) return 'Failed · Stockfish sees a loss'
  if (goal === 'win' && playerCp < 30) return 'Failed · Winning advantage lost'
}

export function verdict(goal: Goal, outcome: Outcome, reason: string) {
  if (goal === 'free') return reason
  if (goal === 'draw' && outcome === 'draw') return drawSuccess
  const success = outcome === 'win'
  return (success ? 'Passed · ' : 'Failed · ') + reason
}

export function timeoutVerdict(
  goal: Goal,
  chess: Chess,
  playerFlagged: boolean,
) {
  const pieces = chess
    .board()
    .flat()
    .filter((piece) => piece !== null)
    .filter((piece) => piece.type !== 'k')
  const material = pieces.filter((piece) => piece.color !== chess.turn())
  const knights = material.filter((piece) => piece.type === 'n').length
  const bishops = material.filter((piece) => piece.type === 'b')
  const insufficient =
    material.length === 0 ||
    (knights === material.length &&
      (knights === 1 || (knights === 2 && pieces.length === 2))) ||
    (bishops.length === material.length &&
      bishops.every(
        (piece) =>
          chess.squareColor(piece.square) ===
          chess.squareColor(bishops[0].square),
      ))
  if (insufficient)
    return verdict(goal, 'draw', 'Draw by insufficient material')
  return playerFlagged
    ? verdict(goal, 'loss', 'Time’s up')
    : verdict(goal, 'win', 'You won on time')
}
