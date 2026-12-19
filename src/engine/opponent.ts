import type { Chess, Move } from 'chess.js'
import { decide, planDefense, planReplies, type Analysis } from './decision'
import { tablebaseProbe } from './tablebase'
import { replyDelay, type Timing } from './timing'
import { predict } from './maia/client'
import type { Decision } from './resistance'
import type { MoveSearch, Line } from './stockfish'

export function startTurn(
  chess: Chess,
  moves: readonly Move[],
  previous: Decision | undefined,
  position: string,
  remaining: number,
  rating: number,
) {
  const startedAt = performance.now()
  const fen = chess.fen()
  const timing: Timing = {
    played: moves[moves.length - 1],
    forced: chess.moves().length === 1,
    previous,
  }
  if (!timing.forced) {
    // Estimate difficulty for a strong player in parallel with Stockfish.
    predict([fen], 2400).then((response) => {
      timing.predictions = response?.predictions[0]
    })
  }
  return {
    position,
    moves: moves.slice(),
    fen,
    remaining,
    rating,
    forced: timing.forced,
    previous: previous?.chosen,
    deadline: startedAt + 680,
    replyAt: (move: string) => startedAt + replyDelay(move, timing),
  }
}

async function forecast(fens: string[], rating: number, budget: number) {
  let timer: number | undefined
  const timeout = new Promise<undefined>((resolve) => {
    timer = window.setTimeout(() => resolve(undefined), budget)
  })
  const prediction = await Promise.race([predict(fens, rating), timeout])
  clearTimeout(timer)
  return prediction?.predictions
}

export async function defend(
  turn: ReturnType<typeof startTurn>,
  search: MoveSearch,
  best: string,
  evaluate: (position: string, replies: string[]) => Promise<Line[]>,
  active: () => boolean,
): Promise<Decision> {
  const { fen, rating, deadline, position } = turn
  const probe = turn.forced ? undefined : await tablebaseProbe(fen)
  const plan = planDefense(turn, search, best, probe)
  const fallback = () => decide(plan, Math.random())
  if (!plan.forecast || !active()) return fallback()

  const reserve = plan.kind === 'stockfish' ? 45 * plan.candidates.length : 0
  const budget = deadline - performance.now() - reserve
  if (budget <= 0) return fallback()
  const predictions = await forecast(
    plan.candidates.map((c) => c.fen),
    rating,
    budget,
  )
  if (!active()) return fallback()
  const requests = planReplies(plan, predictions)
  if (!requests) return fallback()
  const analysis: Analysis = {}
  for (const { move, replies, forecast } of requests) {
    if (
      plan.kind === 'stockfish' &&
      (!active() || performance.now() + 35 > deadline)
    )
      return fallback()
    const scores =
      replies.length > 1 ? await evaluate(position + ' ' + move, replies) : []
    analysis[move] = { forecast, scores }
  }
  return decide(plan, Math.random(), analysis)
}
