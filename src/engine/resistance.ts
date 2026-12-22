import { activity } from './activity'
import {
  forcesGiveaway,
  freeCapture,
  losesExchange,
  type rankTraps,
} from './traps'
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

// The player's board always promotes to a queen. Search each route once.
export function playerReplies(predictions: Prediction[]) {
  if (!predictions.some((p) => p.lan.length === 5)) return predictions
  const moves = predictions.filter(
    (p) => p.lan.length === 4 || p.lan.endsWith('q'),
  )
  return moves
    .map((p) => {
      if (p.lan.length === 4) return p
      const route = p.lan.slice(0, 4)
      const probability = predictions.reduce(
        (sum, other) =>
          other.lan.startsWith(route) ? sum + other.probability : sum,
        0,
      )
      return { ...p, probability }
    })
    .sort((a, b) => b.probability - a.probability)
}

// The root is scored for the bot. Reply searches are scored for the player.
// Require both searches to agree on the opportunity before crediting a trap.
export function replyRisk(
  candidate: Candidate,
  predictions: Prediction[],
  scores: Line[],
) {
  const winning = candidate.cp <= -winningScore
  const best = scores[0]?.cp
  const credible =
    scores.length >= 2 &&
    (winning
      ? best >= winningScore
      : Math.abs(candidate.cp) < winThreshold && Math.abs(best) < winningScore)
  const safe = new Set<string>()
  let trap = 0
  let reversal = 0
  if (credible) {
    for (const reply of scores) {
      // Use the challenge review thresholds. Never count a slower win,
      // a small swing within a draw, or the deeper search's best reply.
      const loses = reply.cp < -winningScore
      if (
        reply.move === candidate.pv[1] ||
        !(loses || (winning && reply.cp < 30))
      ) {
        safe.add(reply.move)
        continue
      }
      const chance =
        predictions.find((p) => p.lan === reply.move)?.probability ?? 0
      trap += chance
      if (winning && loses) reversal += chance
    }
  }
  return { trap, reversal, safe }
}

function conversionDelay(fen: string, pv: string[]) {
  const board = new Chess(fen)
  for (const [i, move] of pv.entries()) {
    const played = board.move(move)
    // Taking a loose piece gives the defender counterplay.
    if (
      i === 0 &&
      played.captured &&
      !board.isAttacked(played.to, board.turn())
    )
      continue
    if (board.isCheckmate() || played.promotion || played.captured)
      return i / pvLength
  }
  return 1
}

// Only compare moves that already hold the draw.
function preserveMaterial(moves: Move[]) {
  const safe = moves.filter((move) => {
    const board = new Chess(move.after)
    const replies = board.moves({ verbose: true })
    if (move.captured)
      return !replies.some((reply) => losesExchange(move, reply))
    if (replies.length === 1 && !replies[0].captured)
      return !forcesGiveaway(replies[0])
    return !replies.some(freeCapture)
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
  const move = board.move(candidate.move)

  let chance = 0
  for (const { lan, probability } of replies) {
    if (!wins.has(lan) && lan !== candidate.pv[1]) continue
    const reply = board.move(lan)
    if (
      move.captured
        ? losesExchange(move, reply)
        : reply.captured && !board.isAttacked(reply.to, board.turn())
    )
      chance += probability
    board.undo()
  }
  return chance
}

export function rankDefenses(
  fen: string,
  remaining: number,
  candidates: (Candidate & { forecast?: Prediction[]; scores?: Line[] })[],
  previous?: string,
) {
  const pressure = flagWeight(remaining)
  const losing = candidates[0].cp <= -winningScore
  const lines = candidates.map((candidate) => {
    const { forecast: replies = [], scores: analyzed = [] } = candidate
    const { trap, reversal, safe } = replyRisk(candidate, replies, analyzed)
    const entropy = replies.reduce(
      (sum, r) =>
        r.probability > 0
          ? sum - r.probability * Math.log2(r.probability)
          : sum,
      0,
    )
    const delay = conversionDelay(fen, candidate.pv)
    // A narrow defense matters less if the player is likely to find it.
    // Keep this separate from the measured chance of an actual mistake.
    const safeChance = replies.reduce(
      (sum, reply) => (safe.has(reply.lan) ? sum + reply.probability : sum),
      0,
    )
    const precision =
      safe.size && safe.size < analyzed.length
        ? Math.max(0, (multiPv - safe.size) / (multiPv - 1)) *
          (losing ? 1 - 0.4 * safeChance : trap)
        : 0
    const giveaway = losing
      ? freeCaptureChance(fen, candidate, replies, safe)
      : 0
    const flag = 0.55 * Math.min(1, entropy / 3) + 0.45 * delay
    const resistance = losing
      ? 0.5 * trap + 0.25 * reversal + 0.35 * precision + 0.15 * delay
      : 0.8 * trap + 0.2 * precision
    const bonus =
      (1 - pressure) * (losing ? 16 : 9) * resistance +
      pressure * (losing ? 16 : 4) * flag
    const weight = candidate.weight * Math.exp(bonus - 6 * giveaway)
    return {
      move: candidate.move,
      cp: candidate.cp,
      trapChance: trap,
      flag,
      weight,
    }
  })

  // Only break close ties. A materially better trap keeps its existing lead.
  if (lines.length < 2 || candidates[0].cp >= winThreshold) return lines
  const best = lines.reduce((a, b) => (a.weight >= b.weight ? a : b))
  const tied = lines.filter(
    (line) =>
      line.weight >= best.weight * 0.5 &&
      Math.abs(line.trapChance - best.trapChance) <= 0.05,
  )
  if (tied.length > 1) {
    const bonuses = tied.map((line) => {
      const board = new Chess(fen)
      const move = board.move(line.move)
      const reply = candidates.find((c) => c.move === line.move)?.pv[1]
      if (losing && reply?.length === 5) return -1
      return activity(board, move, losing, previous)
    })
    const lowest = Math.min(...bonuses)
    tied.forEach((line, i) => {
      line.weight *= Math.exp(bonuses[i] - lowest)
    })
  }
  return lines
}

export type Decision = {
  chosen: string
  traps?: ReturnType<typeof rankTraps>
  continuation?: string[]
  forecast?: Prediction[]
  lines: ReturnType<typeof rankDefenses>
  pressure: number
}
