import { Chess, type Move } from 'chess.js'
import type { Prediction } from './maia/model'
import { avoidRepetition, repetitionHistory } from './repetition'
import {
  drawnCandidates,
  flagWeight,
  playerReplies,
  rankDefenses,
  winningScore,
  type Decision,
} from './resistance'
import { multiPv, sample, type MoveSearch, type Line } from './stockfish'
import { findTraps, rankTraps, type Probe } from './traps'

export type Turn = {
  fen: string
  moves: readonly Move[]
  previous?: string
  remaining: number
  forced: boolean
}

export function planDefense(
  turn: Turn,
  search: MoveSearch,
  best: string,
  probe?: Probe,
) {
  const { fen, moves, previous, remaining, forced } = turn
  const history = repetitionHistory(moves)
  const options = search.candidates(best, { includeLost: true })
  const root = { fen, previous, remaining, best, options }
  const traps =
    probe && !forced && search.playerScore(best) !== Infinity
      ? findTraps(fen, probe, previous, history)
      : undefined
  if (traps) {
    const forecast =
      traps.length > 1 &&
      traps.some(
        (d) =>
          d.replies.length > 1 && d.replies.some((r) => r.gain || r.giveaway),
      )
    return { ...root, kind: 'tablebase' as const, candidates: traps, forecast }
  }

  const losing = options[0]?.cp <= -winningScore
  const eligible = drawnCandidates(fen, options).map((candidate) => ({
    ...candidate,
    fen: new Chess(fen).move(candidate.move).after,
  }))
  const strict = search.candidates(best)
  const candidates = avoidRepetition(eligible, history, losing, (candidate) => {
    candidate.weight *= 0.65
    const same = strict.find((c) => c.move === candidate.move)
    if (same) same.weight *= 0.65
  })
  // On timeout, keep the normal score cutoff unless a practical filter removed moves.
  const fallback = candidates.length === options.length ? strict : candidates
  return {
    ...root,
    kind: 'stockfish' as const,
    candidates,
    losing,
    fallback,
    forecast: candidates.length > 1,
  }
}

type Plan = ReturnType<typeof planDefense>

// A missing forecast can still be analyzed exhaustively in a lost ending.
export function planReplies(plan: Plan, predictions?: Prediction[][]) {
  if (!plan.forecast) return
  if (plan.kind === 'tablebase')
    return plan.candidates.map(({ move }, i) => ({
      move,
      forecast: predictions?.[i],
      replies: [] as string[],
    }))
  if (!predictions && !plan.losing) return
  const limit = plan.losing ? 9 : multiPv
  const requests = []
  for (const [i, candidate] of plan.candidates.entries()) {
    const forecast = predictions && playerReplies(predictions[i])
    const replies =
      forecast ??
      new Chess(candidate.fen)
        .moves({ verbose: true })
        .filter((r) => !r.promotion || r.promotion === 'q')
    if (!forecast && replies.length > limit) return
    const main = candidate.pv[1]
    const expected = [
      main?.length === 5 ? main.slice(0, 4) + 'q' : main,
      ...replies.map((r) => r.lan),
    ]
    const moves = [...new Set(expected.filter(Boolean))].slice(0, limit)
    requests.push({ move: candidate.move, replies: moves, forecast })
  }
  return requests
}

export type Analysis = Record<
  string,
  { forecast?: Prediction[]; scores?: Line[] }
>

// Key analysis by move so pruning or reordering candidates cannot shift the scores.
export function decide(
  plan: Plan,
  roll: number,
  analysis: Analysis = {},
): Decision {
  const { best, options, remaining } = plan
  const pressure = flagWeight(remaining)
  const pick = (choices: { move: string; weight: number }[]) =>
    choices.length ? sample(choices, () => roll) : best
  let lines: Decision['lines'] = []
  let traps: Decision['traps']
  let chosen: string
  if (plan.kind === 'tablebase') {
    const forecasts = plan.candidates.map(
      (c) => analysis[c.move]?.forecast ?? [],
    )
    traps = rankTraps(plan.candidates, forecasts, best)
    chosen = pick(traps)
  } else {
    const analyzed = plan.candidates.map((c) => ({ ...c, ...analysis[c.move] }))
    // An interrupted search must never favor whichever move was analyzed first.
    if (
      plan.forecast &&
      analyzed.every((c) => c.scores && (c.forecast || plan.losing))
    ) {
      lines = rankDefenses(plan.fen, remaining, analyzed, plan.previous)
      chosen = pick(lines)
    } else {
      chosen = pick(plan.fallback)
    }
  }
  return {
    chosen,
    pressure,
    lines,
    traps,
    continuation: options.find((c) => c.move === chosen)?.pv.slice(1, 3),
    forecast: traps || lines.length ? analysis[chosen]?.forecast : undefined,
  }
}
