import { avoidRepetition, type Repetition } from './repetition'
import { activity } from './activity'
import { Chess, type Move } from 'chess.js'
import type { Prediction } from './maia/model'

export type Probe = (fen: string) => number | undefined

const value = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 }

export function losesExchange(move: Move, reply: Move) {
  return (
    !!move.captured &&
    !!reply.captured &&
    reply.to === move.to &&
    value[reply.captured] > value[move.captured]
  )
}

export function freeCapture(move: Move) {
  if (!move.captured) return false
  const after = new Chess(move.after)
  return !after.isAttacked(move.to, after.turn())
}

// After a quiet threat, can the defender move, cover the piece or trade?
export function forcesGiveaway(reply: Move, probe?: Probe, result = 0) {
  const board = new Chess(reply.after)
  const threatened = board
    .board()
    .flat()
    .some(
      (piece) =>
        piece &&
        piece.color === board.turn() &&
        piece.type !== 'k' &&
        board.isAttacked(piece.square, reply.color) &&
        !board.isAttacked(piece.square, piece.color),
    )
  if (!threatened) return false

  const defenses = board.moves({ verbose: true })
  return (
    defenses.length > 0 &&
    defenses.every((defense) => {
      // Saving the piece by turning a draw into a loss isn't a defense.
      if (result === 0 && probe?.(defense.after) === 1) return true
      if (defense.captured) return false
      return new Chess(defense.after)
        .moves({ verbose: true })
        .some(
          (capture) =>
            freeCapture(capture) && (!probe || probe(capture.after) === result),
        )
    })
  )
}

// All scores here are from the bot's perspective. Syzygy scores the side to move.
export function findTraps(
  fen: string,
  probe: Probe,
  previous: string | undefined,
  history: Repetition,
) {
  const result = probe(fen)
  if (result === undefined || result > 0) return
  const board = new Chess(fen)
  const moves = board.moves({ verbose: true })
  const candidates = []
  for (const move of moves) {
    const outcome = probe(move.after)
    if (outcome === undefined) return
    if (-outcome !== result) continue
    if (
      move.promotion &&
      move.promotion !== 'q' &&
      moves.some(
        (m) =>
          m.lan === move.from + move.to + 'q' && probe(m.after) === outcome,
      )
    )
      continue

    const next = new Chess(move.after)
    const replies = []
    let immediateDraw = next.isInsufficientMaterial()
    if (!immediateDraw) {
      for (const reply of next.moves({ verbose: true })) {
        if (reply.promotion && reply.promotion !== 'q') continue
        const after = probe(reply.after)
        if (after === undefined) return
        // A recapture leaving only kings is an immediate draw, even if it
        // happens to be the player's only safe reply.
        if (
          move.captured &&
          reply.captured &&
          new Chess(reply.after).isInsufficientMaterial()
        )
          immediateDraw = true
        const giveaway =
          after === result &&
          (move.captured
            ? losesExchange(move, reply)
            : reply.captured
              ? freeCapture(reply)
              : forcesGiveaway(reply, probe, result))
        replies.push({ lan: reply.lan, gain: after - result, giveaway })
      }
    }
    candidates.push({
      move: move.lan,
      san: move.san,
      fen: move.after,
      immediateDraw,
      replies,
      activity:
        result < 0 && replies.some((r) => r.lan.endsWith('q') && !r.gain)
          ? -1
          : activity(next, move, result < 0, previous),
    })
  }
  if (!candidates.length) return
  return avoidRepetition(candidates, history, result < 0, (candidate) => {
    candidate.activity -= 0.6
  })
}

type Candidate = NonNullable<ReturnType<typeof findTraps>>[number]

export function rankTraps(
  candidates: Candidate[],
  forecasts?: Prediction[][],
  stockfish?: string,
) {
  const lines = candidates.map(({ move, san, replies, activity }, i) => {
    const total = replies.length
    const safe = replies.filter((r) => !r.gain).length
    const probabilities = new Map<string, number>()
    for (const { lan, probability } of forecasts?.[i] ?? []) {
      const route = lan.slice(0, 4)
      probabilities.set(route, (probabilities.get(route) ?? 0) + probability)
    }
    let trap = 0,
      reversal = 0,
      giveaway = 0
    for (const reply of replies) {
      const p = probabilities.size
        ? (probabilities.get(reply.lan.slice(0, 4)) ?? 0)
        : 1 / total
      if (reply.gain) trap += p
      if (reply.gain === 2) reversal += p
      if (reply.giveaway) giveaway += p
    }
    // Keep real traps ahead of shuffling. Discount a sacrifice when the
    // refutation is obvious, especially without a human forecast.
    const narrow = 1 / (1 + safe)
    const exposure = probabilities.size ? giveaway : giveaway > 0 ? 0.9 : 0
    let score = -giveaway
    if (candidates[i].immediateDraw || !total) score = -2
    else if (total > safe)
      score = 0.1 + (trap + 0.5 * reversal + narrow) * (1 - exposure)
    return { move, san, total, safe, trap, giveaway, score, activity }
  })
  const best = Math.max(...lines.map((l) => l.score))
  if (best <= 0) {
    const tied = lines.filter((line) => line.score === best)
    const mostActive = Math.max(...tied.map((line) => line.activity))
    const preferred = tied.filter((line) => line.activity === mostActive)
    const engine = preferred.find((line) => line.move === stockfish)
    return lines.map((line) => ({
      ...line,
      weight: Number(engine ? line === engine : preferred.includes(line)),
    }))
  }
  return lines.map((line) => {
    const gap = best - line.score
    const tieBreak = gap <= 0.02 ? 0.6 * line.activity : 0
    return { ...line, weight: gap > 0.05 ? 0 : Math.exp(-gap * 40 + tieBreak) }
  })
}
