import { Chess } from 'chess.js'
import type { Prediction } from './maia'
import type { Candidate, Line } from './stockfish'

export function flagWeight(ms: number) {
  const points = [
    [0, 0.95],
    [500, 0.95],
    [1000, 0.8],
    [2000, 0.65],
    [5000, 0.5],
    [10000, 0.35],
    [15000, 0.25],
    [30000, 0.15],
  ]
  for (let i = 1; i < points.length; i++) {
    const [end, to] = points[i]
    const [start, from] = points[i - 1]
    if (ms <= end) return from + ((to - from) * (ms - start)) / (end - start)
  }
  return 0.15
}

export function mistakeCost(predictions: Prediction[], scores: Line[]) {
  if (scores.length < 2) return 0
  const best = scores[0].cp
  let cost = 0
  for (const { lan, probability } of predictions) {
    const reply = scores.find((s) => s.move === lan)
    if (!reply) continue
    // Ignore small swings in the short reply searches. Cap a blunder at two pawns.
    cost += probability * Math.min(1, Math.max(0, (best - reply.cp - 25) / 175))
  }
  return cost
}

function complexity(fen: string, pv: string[]) {
  const board = new Chess(fen)
  let score = 1
  for (const [i, move] of pv.entries()) {
    const played = board.move(move)
    if (board.isGameOver()) return 0
    if (played.captured || played.promotion) score *= 0.4 + 0.08 * i
  }
  return score
}

export function rankDefenses(
  fen: string,
  remaining: number,
  candidates: Candidate[],
  predictions: Prediction[][],
  scores: Line[][],
) {
  const pressure = flagWeight(remaining)
  return candidates.map((candidate, i) => {
    const replies = predictions[i]
    const mistakes = mistakeCost(replies, scores[i])
    const entropy = replies.reduce(
      (sum, r) =>
        r.probability > 0
          ? sum - r.probability * Math.log2(r.probability)
          : sum,
      0,
    )
    const flag =
      0.55 * Math.min(1, entropy / 3) + 0.45 * complexity(fen, candidate.pv)
    const bonus = (1 - pressure) * mistakes + pressure * flag
    const weight = candidate.weight * Math.exp(4 * bonus)
    return { move: candidate.move, cp: candidate.cp, mistakes, flag, weight }
  })
}

export type Decision = {
  chosen: string
  lines: ReturnType<typeof rankDefenses>
  pressure: number
}
