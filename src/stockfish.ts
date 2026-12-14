export const multiPv = 5
const maxLoss = 20
const minimumDepth = 8

type Line = { move: string; depth: number; cp: number }

// Stockfish starts each update with PV 1. At timeout the remaining lines
// can be from a previous depth or carry only upper/lower bounds.
export class MoveSearch {
  private lines = new Map<number, Line>()

  observe(message: string) {
    const rank = Number(message.match(/\bmultipv (\d+)/)?.[1])
    if (!rank || rank > multiPv) return
    if (rank === 1) this.lines.clear()
    this.lines.delete(rank)
    const depth = Number(message.match(/\bdepth (\d+)/)?.[1])
    const cp = Number(message.match(/\bscore cp (-?\d+)\b/)?.[1])
    const move = message.match(/\bpv ([a-h][1-8][a-h][1-8][qrbn]?)\b/)?.[1]
    if (
      !move ||
      !depth ||
      !Number.isFinite(cp) ||
      /upperbound|lowerbound/.test(message)
    )
      return
    this.lines.set(rank, { move, depth, cp })
  }

  choose(bestMove: string, random = Math.random) {
    const best = this.lines.get(1)
    if (!best || best.move !== bestMove || best.depth < minimumDepth)
      return bestMove

    const candidates = new Map<string, number>()
    let total = 0
    for (const { move, depth, cp } of this.lines.values()) {
      if (depth !== best.depth || candidates.has(move)) continue
      const loss = best.cp - cp
      if (loss < 0) return bestMove
      if (loss > maxLoss) continue
      const weight = Math.exp(-loss / 10)
      candidates.set(move, weight)
      total += weight
    }
    if (candidates.size === 1) return bestMove
    let draw = random() * total
    for (const [move, weight] of candidates) {
      draw -= weight
      if (draw < 0) return move
    }
    return bestMove
  }
}
