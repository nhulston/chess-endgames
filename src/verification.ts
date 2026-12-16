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
