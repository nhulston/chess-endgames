import { Chess } from 'chess.js'
import { predict } from './maia/client'
import {
  flagWeight,
  rankDefenses,
  winningScore,
  type Decision,
} from './resistance'
import { MoveSearch, multiPv, sample, type Line } from './stockfish'

type Turn = {
  position: string
  fen: string
  remaining: number
  rating: number
  deadline: number
}

export async function defend(
  turn: Turn,
  search: MoveSearch,
  best: string,
  evaluate: (position: string, replies: string[]) => Promise<Line[]>,
  active: () => boolean,
): Promise<Decision> {
  const { fen, remaining, rating, deadline, position } = turn
  const pressure = flagWeight(remaining)
  const candidates = search.candidates(best, { includeLost: true })
  const fallback = () => ({
    chosen: search.choose(best),
    lines: [],
    pressure,
  })
  if (candidates.length < 2) return fallback()
  const fens = candidates.map((c) => new Chess(fen).move(c.move).after)
  const budget = deadline - performance.now() - 45 * candidates.length
  if (budget <= 0) return fallback()
  let timer: number | undefined
  const timeout = new Promise<undefined>((resolve) => {
    timer = window.setTimeout(() => resolve(undefined), budget)
  })
  const prediction = await Promise.race([predict(fens, rating), timeout])
  clearTimeout(timer)
  const losing = candidates[0].cp <= -winningScore
  if (!active() || (!prediction && !losing)) return fallback()

  const replyLimit = losing ? 9 : multiPv
  const forecasts = prediction?.predictions ?? candidates.map(() => [])
  const scores: Line[][] = []
  for (const [i, candidate] of candidates.entries()) {
    const replies = prediction
      ? forecasts[i]
      : new Chess(fens[i]).moves({ verbose: true })
    if (!prediction && replies.length > replyLimit) return fallback()
    const expected = [candidate.pv[1], ...replies.map((r) => r.lan)]
    const moves = [...new Set(expected.filter(Boolean))].slice(0, replyLimit)
    if (!active() || performance.now() + 35 > deadline) return fallback()
    const lines =
      moves.length > 1
        ? await evaluate(position + ' ' + candidate.move, moves)
        : []
    scores.push(lines)
  }
  const lines = rankDefenses(fen, remaining, candidates, forecasts, scores)
  return { chosen: sample(lines), lines, pressure }
}

export function analyzeReplies(
  worker: Worker,
  position: string,
  moves: string[],
) {
  const search = new MoveSearch(moves.length)
  let completed: Line[] = []
  return new Promise<Line[]>((resolve) => {
    function observe({ data }: MessageEvent<string>) {
      if (data.startsWith('info ')) {
        search.observe(data)
        const lines = search.scores()
        if (lines.length === moves.length && lines[0].depth >= 5)
          completed = lines
      }
      if (data.startsWith('bestmove ')) {
        worker.removeEventListener('message', observe)
        if (moves.length > multiPv)
          worker.postMessage(`setoption name MultiPV value ${multiPv}`)
        resolve(completed)
      }
    }
    worker.addEventListener('message', observe)
    if (moves.length > multiPv)
      worker.postMessage(`setoption name MultiPV value ${moves.length}`)
    worker.postMessage(position)
    worker.postMessage('go movetime 35 searchmoves ' + moves.join(' '))
  })
}
