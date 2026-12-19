import { Chess, type Move } from 'chess.js'
import { rankTraps } from './traps'
import { tablebaseDefenses } from './tablebase'
import { replyDelay, type Timing } from './timing'
import type { Prediction } from './maia/model'
import { predict } from './maia/client'
import {
  drawnCandidates,
  flagWeight,
  playerReplies,
  rankDefenses,
  winningScore,
  type Decision,
} from './resistance'
import { type MoveSearch, multiPv, sample, type Line } from './stockfish'

export function startTurn(
  chess: Chess,
  played: Move,
  previous: Decision | undefined,
  position: string,
  remaining: number,
  rating: number,
) {
  const startedAt = performance.now()
  const fen = chess.fen()
  const timing: Timing = {
    played,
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
  if (budget <= 0) return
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
  const { fen, remaining, rating, deadline, position } = turn
  const pressure = flagWeight(remaining)
  const defenses =
    turn.forced || search.playerScore(best) === Infinity
      ? undefined
      : await tablebaseDefenses(fen, turn.previous)
  const options = search.candidates(best, { includeLost: true })
  if (defenses && active()) {
    const needsForecast =
      defenses.length > 1 &&
      defenses.some(
        (d) =>
          d.replies.length > 1 && d.replies.some((r) => r.gain || r.giveaway),
      )
    const forecasts = needsForecast
      ? await forecast(
          defenses.map((d) => d.fen),
          rating,
          deadline - performance.now(),
        )
      : undefined
    const traps = rankTraps(defenses, forecasts, best)
    const chosen = sample(traps)
    return {
      chosen,
      traps,
      pressure,
      lines: [],
      continuation: options.find((c) => c.move === chosen)?.pv.slice(1, 3),
      forecast: forecasts?.[defenses.findIndex((d) => d.move === chosen)],
    }
  }
  const candidates = drawnCandidates(fen, options)
  function decision(
    chosen: string,
    lines: Decision['lines'] = [],
    forecasts?: Prediction[][],
  ) {
    const index = candidates.findIndex((c) => c.move === chosen)
    return {
      chosen,
      lines,
      pressure,
      continuation: candidates[index]?.pv.slice(1, 3),
      forecast: forecasts?.[index],
    }
  }
  function fallback(): Decision {
    return decision(
      candidates.length < options.length
        ? sample(candidates)
        : search.choose(best),
    )
  }
  if (candidates.length < 2) return fallback()
  const fens = candidates.map((c) => new Chess(fen).move(c.move).after)
  const budget = deadline - performance.now() - 45 * candidates.length
  if (budget <= 0) return fallback()
  const prediction = (await forecast(fens, rating, budget))?.map(playerReplies)
  const losing = candidates[0].cp <= -winningScore
  if (!active() || (!prediction && !losing)) return fallback()

  const replyLimit = losing ? 9 : multiPv
  const forecasts = prediction ?? candidates.map(() => [])
  const scores: Line[][] = []
  for (const [i, candidate] of candidates.entries()) {
    const replies = prediction
      ? forecasts[i]
      : new Chess(fens[i])
          .moves({ verbose: true })
          .filter((r) => !r.promotion || r.promotion === 'q')
    if (!prediction && replies.length > replyLimit) return fallback()
    const main = candidate.pv[1]
    const expected = [
      main?.length === 5 ? main.slice(0, 4) + 'q' : main,
      ...replies.map((r) => r.lan),
    ]
    const moves = [...new Set(expected.filter(Boolean))].slice(0, replyLimit)
    if (!active() || performance.now() + 35 > deadline) return fallback()
    const lines =
      moves.length > 1
        ? await evaluate(position + ' ' + candidate.move, moves)
        : []
    scores.push(lines)
  }
  const lines = rankDefenses(
    fen,
    remaining,
    candidates,
    forecasts,
    scores,
    turn.previous,
  )
  return decision(sample(lines), lines, prediction)
}
