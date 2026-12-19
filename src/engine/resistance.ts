import type { rankTraps } from './traps'
import { Chess, type Move } from 'chess.js'
import type { Prediction } from './maia/model'
import { multiPv, pvLength, type Candidate, type Line } from './stockfish'

export const winningScore = 150
const winThreshold = 100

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
    if (best >= winningScore) {
      if (reply.cp < winThreshold) cost += probability
      continue
    }
    // Ignore small swings in the short reply searches. Cap a blunder at two pawns.
    cost += probability * Math.min(1, Math.max(0, (best - reply.cp - 25) / 175))
  }
  return cost
}

function conversionDelay(fen: string, pv: string[]) {
  const board = new Chess(fen)
  for (const [i, move] of pv.entries()) {
    const played = board.move(move)
    if (board.isCheckmate() || played.promotion || played.captured)
      return i / pvLength
  }
  return 1
}

// Only compare moves that already hold the draw. Leave exchanges alone.
function preserveMaterial(moves: Move[]) {
  const safe = moves.filter((move) => {
    if (move.captured) return true
    const board = new Chess(move.after)
    return !board.moves({ verbose: true }).some((reply) => {
      if (!reply.captured) return false
      return !new Chess(reply.after).isAttacked(reply.to, move.color)
    })
  })
  return safe.length ? safe : moves
}

export function drawnCandidates(fen: string, candidates: Candidate[]) {
  if (candidates.length < 2 || Math.abs(candidates[0].cp) >= winThreshold)
    return candidates
  const moves = candidates.map((c) => new Chess(fen).move(c.move))
  const preferred = preserveMaterial(moves)
  return candidates.filter((_, i) => preferred.includes(moves[i]))
}

function freeCaptureChance(
  fen: string,
  candidate: Candidate,
  replies: Prediction[],
  wins: Set<string>,
) {
  const board = new Chess(fen)
  if (board.move(candidate.move).captured) return 0

  let chance = 0
  for (const { lan, probability } of replies) {
    if (!wins.has(lan) && lan !== candidate.pv[1]) continue
    const reply = board.move(lan)
    if (reply.captured && !board.isAttacked(reply.to, board.turn()))
      chance += probability
    board.undo()
  }
  return chance
}

export function rankDefenses(
  fen: string,
  remaining: number,
  candidates: Candidate[],
  predictions: Prediction[][],
  scores: Line[][],
) {
  const pressure = flagWeight(remaining)
  const losing = candidates[0].cp <= -winningScore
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
    const delay = conversionDelay(fen, candidate.pv)
    const analyzed = scores[i]
    const wins = new Set(
      analyzed
        .filter((line) => line.cp >= winThreshold)
        .map((line) => line.move),
    )
    const winChance = replies.reduce(
      (sum, reply) => (wins.has(reply.lan) ? sum + reply.probability : sum),
      0,
    )
    // A narrow path still matters, but less when Maia expects the winning move.
    const precision =
      wins.size < analyzed.length && analyzed[0].cp >= winningScore
        ? Math.max(0, (multiPv - wins.size) / (multiPv - 1)) *
          (1 - 0.4 * winChance)
        : 0
    const giveaway = losing
      ? freeCaptureChance(fen, candidate, replies, wins)
      : 0
    const flag = 0.55 * Math.min(1, entropy / 3) + 0.45 * delay
    const resistance = losing
      ? 0.5 * mistakes + 0.35 * precision + 0.15 * delay
      : mistakes
    const bonus = (1 - pressure) * resistance + pressure * flag
    const weight =
      candidate.weight * Math.exp((losing ? 16 : 4) * bonus - 6 * giveaway)
    return { move: candidate.move, cp: candidate.cp, mistakes, flag, weight }
  })
}

export type Decision = {
  chosen: string
  traps?: ReturnType<typeof rankTraps>
  continuation?: string[]
  forecast?: Prediction[]
  lines: ReturnType<typeof rankDefenses>
  pressure: number
}
