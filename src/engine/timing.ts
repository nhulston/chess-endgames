import type { Move } from 'chess.js'
import type { Prediction } from './maia/model'
import type { Decision } from './resistance'

export type Timing = {
  played: Pick<Move, 'lan' | 'captured' | 'to'>
  forced: boolean
  previous?: Decision
  predictions?: Prediction[]
}

export function replyDelay(
  move: string,
  { played, forced, previous, predictions }: Timing,
  random = Math.random,
) {
  // Sample from a right-skewed distribution, with occasional longer thinks.
  const base = 540 + 720 * random() ** 2
  if (forced) return Math.round(base * 0.25)

  const probability = predictions?.find((p) => p.lan === move)?.probability
  const recapture = played.captured && move.slice(2, 4) === played.to
  if (recapture && (probability === undefined || probability >= 0.35))
    return Math.round(base * 0.35)

  const [expected, continuation] = previous?.continuation ?? []
  if (played.lan === expected && move === continuation)
    return Math.round(base * 0.5)

  const surprise = previous?.forecast?.find((p) => p.lan === played.lan)
  const difficulty =
    probability === undefined
      ? 1
      : Math.max(0.55, Math.min(1.8, 1 + 0.35 * Math.log(0.25 / probability)))
  const delay =
    base * difficulty * (surprise && surprise.probability < 0.05 ? 1.4 : 1)
  return Math.min(2400, Math.round(delay))
}
