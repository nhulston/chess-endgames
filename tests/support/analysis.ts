import { rankDefenses } from '../../src/engine/resistance'

type Values = Record<string, number>
type Variation = { pv: string; maia?: Values; scores?: Values }
type Options = {
  ms?: number
  cp?: number
  previous?: string
  analyzed?: boolean
}

export function line(pv: string, cp = 0) {
  const moves = pv.split(' ')
  return { move: moves[0], depth: 10, cp, pv: moves, weight: 1 }
}

export function predictions(values: Values) {
  return Object.entries(values).map(([lan, probability]) => ({
    lan,
    san: lan,
    probability,
  }))
}

export function scores(values: Values) {
  return Object.entries(values).map(([move, cp]) => line(move, cp))
}

export function rank(fen: string, lines: Variation[], options: Options = {}) {
  const { cp, ms = 30000, previous, analyzed = true } = options
  const candidates = lines.map((v) => ({
    ...line(v.pv, cp),
    forecast: predictions(v.maia ?? {}),
    scores: analyzed ? scores(v.scores ?? {}) : [],
  }))
  return rankDefenses(fen, ms, candidates, previous)
}
