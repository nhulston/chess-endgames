import { forcesGiveaway, rankTraps } from '../src/engine/traps'
import { test, expect } from '@playwright/test'
import { Chess } from 'chess.js'
import {
  drawnCandidates,
  flagWeight,
  playerReplies,
  replyRisk,
} from '../src/engine/resistance'

import { line, predictions, rank, scores } from './support/analysis'

test('only evaluated replies that lose the draw count as traps', () => {
  const draw = line('e7e5')
  const replies = predictions({ g1f3: 0.3, d2d4: 0.6, b1c3: 0.1 })
  const risk = (values: Record<string, number>) =>
    replyRisk(draw, replies, scores(values)).trap
  expect(risk({ g1f3: 0, d2d4: -200 })).toBeCloseTo(0.6)
  expect(risk({ g1f3: 0, d2d4: -90 })).toBe(0)
  expect(risk({})).toBe(0)
  expect(risk({ g1f3: 400, d2d4: -250 })).toBe(0)
})

test('a short search cannot turn the root best reply into a trap', () => {
  const move = line('e7e5 g1f3', -400)
  const replies = predictions({ g1f3: 1 })
  const analysis = scores({ d2d4: 400, g1f3: -200 })
  expect(replyRisk(move, replies, analysis).trap).toBe(0)
})

test('autoqueen combines promotion probabilities before choosing replies to search', () => {
  const moves = predictions({ a7a8n: 0.35, a7a8q: 0.25, d5e5: 0.4 })
  expect(playerReplies(moves)).toEqual(predictions({ a7a8q: 0.6, d5e5: 0.4 }))
})

test('time trouble shifts the choice from high mistake cost to many plausible replies', () => {
  const fen = new Chess().move('e4').after
  const many = { g1f3: 0.25, b1c3: 0.25, d2d4: 0.25, f1c4: 0.25 }
  for (const ms of [40000, 2000, 500]) {
    const [trap, complex] = rank(
      fen,
      [
        {
          pv: 'e7e5',
          maia: { g1f3: 0.95, d2d4: 0.05 },
          scores: { d2d4: 15, g1f3: -200 },
        },
        { pv: 'c7c5', maia: many, scores: { g1f3: 0, b1c3: 0 } },
      ],
      { ms },
    )
    if (ms === 500) expect(trap.weight).toBeLessThan(complex.weight)
    else expect(trap.weight).toBeGreaterThan(complex.weight)
  }
})

test('flagging weight ramps up gradually and peaks in the last half-second', () => {
  for (const [ms, weight] of [
    [40000, 0.15],
    [30000, 0.15],
    [15000, 0.25],
    [10000, 0.35],
    [7500, 0.425],
    [5000, 0.5],
    [2000, 0.65],
    [1500, 0.725],
    [1000, 0.8],
    [750, 0.875],
    [500, 0.95],
    [100, 0.95],
  ]) {
    expect(flagWeight(ms)).toBeCloseTo(weight, 6)
  }
})

test('a slower win is not a blunder, but throwing away the win is', () => {
  const replies = predictions({ d6e6: 0.7, d6c6: 0.3 })
  const analysis = scores({ e4e5: 9100, d6e6: 600, d6c6: 0 })
  expect(replyRisk(line('f7e8', -600), replies, analysis).trap).toBeCloseTo(0.3)
})

const opposition = '8/5k2/3K4/8/4P3/8/8/8 b - - 2 3'
test('the opposition favors Ke8 over Kg7 even when Maia expects the right reply', () => {
  const wins = { e4e5: 650, d6e6: 620 }
  const others = (cp: number) => ({
    d6c5: cp,
    d6d5: cp,
    d6e5: cp,
    d6c6: cp,
    d6c7: cp,
  })
  const [block, retreat] = rank(
    opposition,
    [
      { pv: 'f7e8', maia: { e4e5: 1 }, scores: { ...wins, ...others(0) } },
      { pv: 'f7g7', maia: { e4e5: 1 }, scores: { ...wins, ...others(600) } },
    ],
    { cp: -630 },
  )
  expect(block.weight).toBeGreaterThan(8 * retreat.weight)
})

test('delaying promotion breaks a tie between losing defenses', () => {
  const fen = '8/4P3/8/3K4/8/8/8/7k b - - 0 1'
  const [early, late] = rank(
    fen,
    [{ pv: 'h1h2 e7e8q' }, { pv: 'h1g2 d5e5 g2f3 e7e8q' }],
    {
      cp: -600,
    },
  )
  expect(late.weight).toBeGreaterThan(early.weight)
})

test('an obvious only move earns less precision credit than a surprising one', () => {
  const weight = (chance: number) => {
    const maia = { e4e5: chance, d6e6: 1 - chance }
    return rank(
      opposition,
      [{ pv: 'f7e8', maia, scores: { e4e5: 600, d6c5: 0 } }],
      {
        cp: -630,
      },
    )[0].weight
  }
  expect(weight(0.05)).toBeGreaterThan(weight(0.95))
})

test('after Qe3, protect the pawn instead of giving away a promoted queen', () => {
  const fen = '1K6/8/8/8/8/4Q3/4p1k1/8 b - - 8 5'
  const king = { e3f3: 600, e3e2: 0, e3d3: 600, e3h3: 600, e3f4: 600 }
  for (const ms of [30000, 500]) {
    for (const analyzed of [true, false]) {
      const [protect, promote] = rank(
        fen,
        [
          {
            pv: 'g2f1 e3f3 f1e1',
            maia: { e3f3: 0.96, e3e2: 0.04 },
            scores: king,
          },
          {
            pv: 'e2e1q e3e1',
            maia: { e3e1: 0.96, e3f3: 0.04 },
            scores: { e3e1: 600, e3f3: 0 },
          },
        ],
        { cp: -600, ms, analyzed },
      )
      expect(protect.weight).toBeGreaterThan(20 * promote.weight)
    }
  }
})

test('drawn candidates avoid free captures without Maia, unless all moves hang material', () => {
  const fen = '7r/8/8/8/4k3/2K1P3/8/R7 w - - 12 7'
  const [hang, protect, retreat] = [line('c3c2'), line('c3d2'), line('c3b3')]
  expect(drawnCandidates(fen, [hang, protect])).toEqual([protect])
  expect(drawnCandidates(fen, [hang, retreat])).toEqual([hang, retreat])
  const lost = [hang, protect].map((c) => ({ ...c, cp: -600 }))
  expect(drawnCandidates(fen, lost)).toEqual(lost)
})

test('the Stockfish fallback avoids sacrificing the queen for a pawn', () => {
  const fen = 'K7/8/8/8/3Q4/8/5pk1/8 w - - 0 2'
  const sacrifice = line('d4f2')
  const check = line('d4e4')
  expect(drawnCandidates(fen, [sacrifice, check])).toEqual([check])
  expect(drawnCandidates(fen, [sacrifice])).toEqual([sacrifice])
})

test('tablebase traps favor likely mistakes and reward a full reversal', () => {
  const candidate = (move: string, gain: number) => ({
    move,
    san: move,
    fen: '',
    immediateDraw: false,
    activity: 0,
    replies: [
      { lan: 'a2a3', gain: 0, giveaway: false },
      { lan: 'b2b3', gain, giveaway: false },
    ],
  })
  const replies = (risk: number) => predictions({ a2a3: 1 - risk, b2b3: risk })
  const choices = [candidate('e8d8', 1), candidate('e8f8', 2)]
  const equal = rankTraps(choices, [replies(0.4), replies(0.4)])
  expect(equal.map((l) => l.weight)).toEqual([0, 1])
  const likely = rankTraps(choices, [replies(0.6), replies(0.1)])
  expect(likely.map((l) => l.weight)).toEqual([1, 0])
  expect(likely[0].trap).toBeCloseTo(0.6)
})

test('without Maia a real trap beats a shuffle or an immediate draw', () => {
  const safe = { lan: 'h8h7', gain: 0, giveaway: true }
  const check = {
    move: 'g5f7',
    san: 'Nf7+',
    fen: '',
    immediateDraw: false,
    activity: 0,
    replies: [safe, { lan: 'h8g7', gain: 1, giveaway: false }],
  }
  const lines = rankTraps([
    check,
    { ...check, move: 'f5e5', replies: [{ ...safe, giveaway: false }] },
    { ...check, move: 'f5f6', replies: [] },
  ])
  expect(lines.map((l) => l.weight)).toEqual([1, 0, 0])
  expect(lines[0]).toMatchObject({
    safe: 1,
    total: 2,
    trap: 0.5,
    giveaway: 0.5,
  })
})

test('in a five-piece rook ending a likely reversal outweighs an equally likely draw', () => {
  const fen = '3K4/3P1k2/8/8/8/8/4R3/2r5 b - - 1 2'
  const maia = { e2e7: 0.6, e2e5: 0.4 }
  const [draw, loss] = rank(
    fen,
    [
      { pv: 'c1c6', maia, scores: { e2e7: 400, e2e5: 0 } },
      { pv: 'c1c5', maia, scores: { e2e7: 400, e2e5: -300 } },
    ],
    { cp: -400 },
  )
  expect(draw.trapChance).toBeCloseTo(0.4)
  expect(loss.trapChance).toBeCloseTo(0.4)
  expect(loss.weight).toBeGreaterThan(draw.weight)
})

function quietWeights(
  fen: string,
  moves: string[],
  previous?: string,
  cp = -500,
) {
  const lines = rank(
    fen,
    moves.map((pv) => ({ pv })),
    { previous, cp },
  )
  return lines.map((l) => l.weight)
}

test('a king closes on a pawn and a passed pawn advances in a quiet ending', () => {
  const fen = '8/8/4k3/8/7p/1P6/1K6/6R1 b - - 0 1'
  const [closer, retreat, push] = quietWeights(fen, ['e6d5', 'e6f7', 'h4h3'])
  expect(closer).toBeGreaterThan(retreat)
  expect(push).toBeGreaterThan(retreat)
})

test('safe checks and threats beat shuffling, with a penalty for going straight back', () => {
  const fen = '7k/8/2p5/7p/3R4/8/2K5/8 w - - 0 1'
  const [check, threat, quiet, back] = quietWeights(
    fen,
    ['d4d8', 'd4c4', 'd4e4', 'd4d3'],
    'd3d4',
    0,
  )
  expect(check).toBeGreaterThan(quiet)
  expect(threat).toBeGreaterThan(quiet)
  expect(quiet).toBeGreaterThan(back)
})

test('a losing rook avoids a trade but still takes a free rook', () => {
  const moves = ['a1a7', 'a1b1']
  const [trade, keep] = quietWeights('1k6/r7/8/3p4/8/8/6K1/R7 w - - 0 1', moves)
  expect(trade).toBeLessThan(keep)
  const [take, wait] = quietWeights('6k1/r7/8/3p4/8/8/6K1/R7 w - - 0 1', moves)
  expect(take).toBeGreaterThan(wait)
})

test('a quiet move with a strong trap beats an empty check', () => {
  const fen = '7k/8/2p5/7p/3R4/8/2K5/8 w - - 0 1'
  const [trap, check] = rank(fen, [
    {
      pv: 'd4e4',
      maia: { h8h7: 0.65, h8g8: 0.35 },
      scores: { h8g8: 0, h8h7: -250 },
    },
    { pv: 'd4d8' },
  ])
  expect(trap.weight).toBeGreaterThan(10 * check.weight)
})

test('a forced attack only loses material if there is no way to defend it', () => {
  const attack = (placement: string) =>
    new Chess(placement + ' b - - 0 3').move('Kh7')
  expect(forcesGiveaway(attack('7k/5K2/7P/8/8/8/8/8'))).toBe(true)
  expect(forcesGiveaway(attack('7k/8/5K1P/8/8/8/8/8'))).toBe(false)
  expect(forcesGiveaway(attack('7k/8/7P/6K1/8/8/8/8'))).toBe(false)
})
