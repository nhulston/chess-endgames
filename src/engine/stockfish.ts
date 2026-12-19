export const multiPv = 5
export const pvLength = 16
const maxLoss = 20
const clearlyLost = -350
const minimumDepth = 8

export type Score = { value: number; mate: boolean }

export function readScore(message: string): Score | undefined {
  if (/upperbound|lowerbound/.test(message)) return
  const match = message.match(/\bscore (cp|mate) (-?\d+)\b/)
  if (match) return { value: Number(match[2]), mate: match[1] === 'mate' }
}

export function enginePosition(fen: string, moves: string[]) {
  return (
    'position fen ' + fen + (moves.length ? ' moves ' + moves.join(' ') : '')
  )
}

export type Line = {
  move: string
  depth: number
  cp: number
  mateIn?: number
  pv: string[]
}
export type Candidate = Line & { weight: number }

export function sample(
  candidates: { move: string; weight: number }[],
  random = Math.random,
) {
  if (candidates.length === 1) return candidates[0].move
  let draw = random() * candidates.reduce((sum, c) => sum + c.weight, 0)
  for (const candidate of candidates) {
    draw -= candidate.weight
    if (draw < 0) return candidate.move
  }
  return candidates[0].move
}

// Compare promotions on the same route before randomizing or ranking defenses.
function preferredPromotion(line: Line, lines: Line[]) {
  const path = line.move.slice(0, 4)
  const best = lines.find((entry) => entry.move.startsWith(path))!
  const queen = lines.find((entry) => entry.move === path + 'q')
  // Without a queen score, only trust an underpromotion if Stockfish chose it.
  if (!queen) return best === lines[0] ? best : undefined
  return best.cp - queen.cp <= maxLoss ? queen : best
}

// Stockfish starts each update with PV 1. At timeout the remaining lines
// can be from a previous depth or carry only upper/lower bounds.
export class MoveSearch {
  constructor(private replyCount = 0) {}

  private top?: { move: string; cp: number }
  private lines = new Map<number, Line>()

  observe(message: string) {
    const rank = Number(message.match(/\bmultipv (\d+)/)?.[1])
    if (!rank || rank > (this.replyCount || multiPv)) return
    if (rank === 1) this.lines.clear()
    this.lines.delete(rank)
    const depth = Number(message.match(/\bdepth (\d+)/)?.[1])
    const score = readScore(message)
    const move = message.match(/\bpv ([a-h][1-8][a-h][1-8][qrbn]?)\b/)?.[1]
    if (!move || !depth || !score) return
    const { value: cp, mate } = score
    if (rank === 1 && (mate || depth >= minimumDepth)) {
      this.top = { move, cp: mate ? Math.sign(cp) * Infinity : cp }
    }
    if (mate && !this.replyCount) return
    this.lines.set(rank, {
      move,
      depth,
      cp: mate ? Math.sign(cp) * 10000 : cp,
      mateIn: mate ? cp : undefined,
      pv: message.split(' pv ')[1].split(' ', pvLength),
    })
  }

  playerScore(bestMove: string) {
    if (this.top?.move === bestMove) return -this.top.cp
  }

  scores() {
    const top = this.lines.get(1)
    if (!top) return []
    return [...this.lines.values()].filter((line) => line.depth === top.depth)
  }

  candidates(bestMove: string, { includeLost = false } = {}): Candidate[] {
    const lines = this.scores()
    const best = lines[0]
    if (
      !best ||
      best.move !== bestMove ||
      best.depth < minimumDepth ||
      lines.some((line) => line.cp > best.cp)
    )
      return []
    const compareDefenses = includeLost && best.cp <= clearlyLost
    const candidates = new Map<string, Candidate>()
    for (const line of lines) {
      if (line.move.length === 5 && preferredPromotion(line, lines) !== line)
        continue
      const loss = best.cp - line.cp
      if (candidates.has(line.move) || (!compareDefenses && loss > maxLoss))
        continue
      // In a lost position even large score gaps can reflect two easy wins.
      const weight = compareDefenses ? 1 : Math.exp(-loss / 10)
      candidates.set(line.move, { ...line, weight })
    }
    return [...candidates.values()]
  }

  choose(bestMove: string, random = Math.random) {
    const candidates = this.candidates(bestMove)
    return candidates.length ? sample(candidates, random) : bestMove
  }
}
