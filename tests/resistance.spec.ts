import { forcesGiveaway, rankTraps } from '../src/engine/traps'
import { test, expect } from '@playwright/test'
import { Chess } from 'chess.js'
import {
  drawnCandidates,
  flagWeight,
  playerReplies,
  replyRisk,
  rankDefenses,
} from '../src/engine/resistance'

const line = (move: string, cp: number) => ({ move, depth: 10, cp, pv: [move] })
const prediction = (lan: string, probability: number) => ({
  lan,
  san: lan,
  probability,
})

test('only evaluated replies that lose the draw count as traps', () => {
  const draw = { ...line('e7e5', 0), weight: 1 }
  const replies = [
    prediction('g1f3', 0.3),
    prediction('d2d4', 0.6),
    prediction('b1c3', 0.1),
  ]
  const risk = (cp: number) =>
    replyRisk(draw, replies, [line('g1f3', 0), line('d2d4', cp)])
  expect(risk(-200).trap).toBeCloseTo(0.6)
  expect(risk(-90).trap).toBe(0)
  expect(replyRisk(draw, replies, []).trap).toBe(0)
  expect(
    replyRisk(draw, replies, [line('g1f3', 400), line('d2d4', -250)]).trap,
  ).toBe(0)
})

test('a short search cannot turn the root best reply into a trap', () => {
  const move = { ...line('e7e5', -400), weight: 1, pv: ['e7e5', 'g1f3'] }
  const replies = [prediction('g1f3', 1)]
  expect(
    replyRisk(move, replies, [line('d2d4', 400), line('g1f3', -200)]).trap,
  ).toBe(0)
})

test('autoqueen combines promotion probabilities before choosing replies to search', () => {
  const replies = playerReplies([
    prediction('a7a8n', 0.35),
    prediction('a7a8q', 0.25),
    prediction('d5e5', 0.4),
  ])
  expect(replies).toEqual([prediction('a7a8q', 0.6), prediction('d5e5', 0.4)])
})

test('time trouble shifts the choice from high mistake cost to many plausible replies', () => {
  const fen = new Chess().move('e4').after
  const candidates = ['e7e5', 'c7c5'].map((move) => ({
    ...line(move, 0),
    weight: 1,
  }))
  const forecasts = [
    [prediction('g1f3', 0.95), prediction('d2d4', 0.05)],
    ['g1f3', 'b1c3', 'd2d4', 'f1c4'].map((m) => prediction(m, 0.25)),
  ]
  const scores = [
    [line('d2d4', 15), line('g1f3', -200)],
    [line('g1f3', 0), line('b1c3', 0)],
  ]
  const rank = (ms: number) =>
    rankDefenses(fen, ms, candidates, forecasts, scores)
  expect(rank(40000)[0].weight).toBeGreaterThan(rank(40000)[1].weight)
  expect(rank(2000)[0].weight).toBeGreaterThan(rank(2000)[1].weight)
  expect(rank(500)[0].weight).toBeLessThan(rank(500)[1].weight)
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
  const replies = [prediction('d6e6', 0.7), prediction('d6c6', 0.3)]
  expect(
    replyRisk({ ...line('f7e8', -600), weight: 1 }, replies, [
      line('e4e5', 9100),
      line('d6e6', 600),
      line('d6c6', 0),
    ]).trap,
  ).toBeCloseTo(0.3)
})

test('the opposition favors Ke8 over Kg7 even when Maia expects the right reply', () => {
  const fen = '8/5k2/3K4/8/4P3/8/8/8 b - - 2 3'
  const candidates = ['f7e8', 'f7g7'].map((move) => ({
    ...line(move, -630),
    weight: 1,
  }))
  const forecasts = candidates.map(() => [prediction('e4e5', 1)])
  const wins = [line('e4e5', 650), line('d6e6', 620)]
  const others = ['d6c5', 'd6d5', 'd6e5', 'd6c6', 'd6c7']
  const [block, retreat] = rankDefenses(fen, 30000, candidates, forecasts, [
    [...wins, ...others.map((move) => line(move, 0))],
    [...wins, ...others.map((move) => line(move, 600))],
  ])
  expect(block.weight).toBeGreaterThan(8 * retreat.weight)
})

test('delaying promotion breaks a tie between losing defenses', () => {
  const fen = '8/4P3/8/3K4/8/8/8/7k b - - 0 1'
  const candidates = [
    ['h1h2', 'e7e8q'],
    ['h1g2', 'd5e5', 'g2f3', 'e7e8q'],
  ].map((pv) => ({ ...line(pv[0], -600), pv, weight: 1 }))
  const [early, late] = rankDefenses(fen, 30000, candidates, [[], []], [[], []])
  expect(late.weight).toBeGreaterThan(early.weight)
})

test('an obvious only move earns less precision credit than a surprising one', () => {
  const fen = '8/5k2/3K4/8/4P3/8/8/8 b - - 2 3'
  const candidates = [{ ...line('f7e8', -630), weight: 1 }]
  const scores = [[line('e4e5', 600), line('d6c5', 0)]]
  const weight = (chance: number) =>
    rankDefenses(
      fen,
      30000,
      candidates,
      [[prediction('e4e5', chance), prediction('d6e6', 1 - chance)]],
      scores,
    )[0].weight
  expect(weight(0.05)).toBeGreaterThan(weight(0.95))
})

test('after Qe3, protect the pawn instead of giving away a promoted queen', () => {
  const fen = '1K6/8/8/8/8/4Q3/4p1k1/8 b - - 8 5'
  const candidates = [
    ['g2f1', 'e3f3', 'f1e1'],
    ['e2e1q', 'e3e1'],
  ].map((pv) => ({ ...line(pv[0], -600), pv, weight: 1 }))
  const forecasts = [
    [prediction('e3f3', 0.96), prediction('e3e2', 0.04)],
    [prediction('e3e1', 0.96), prediction('e3f3', 0.04)],
  ]
  const scores = [
    [
      line('e3f3', 600),
      line('e3e2', 0),
      line('e3d3', 600),
      line('e3h3', 600),
      line('e3f4', 600),
    ],
    [line('e3e1', 600), line('e3f3', 0)],
  ]
  for (const ms of [30000, 500]) {
    for (const replies of [scores, [[], []]]) {
      const [protect, promote] = rankDefenses(
        fen,
        ms,
        candidates,
        forecasts,
        replies,
      )
      expect(protect.weight).toBeGreaterThan(20 * promote.weight)
    }
  }
})

test('drawn candidates avoid free captures without Maia, unless all moves hang material', () => {
  const fen = '7r/8/8/8/4k3/2K1P3/8/R7 w - - 12 7'
  const [hang, protect, retreat] = ['c3c2', 'c3d2', 'c3b3'].map((move) => ({
    ...line(move, 0),
    weight: 1,
  }))
  expect(drawnCandidates(fen, [hang, protect])).toEqual([protect])
  expect(drawnCandidates(fen, [hang, retreat])).toEqual([hang, retreat])
  const lost = [hang, protect].map((c) => ({ ...c, cp: -600 }))
  expect(drawnCandidates(fen, lost)).toEqual(lost)
})

test('tablebase traps favor likely mistakes and reward a full reversal', () => {
  const candidate = (move: string, gain: number) => ({
    move,
    san: move,
    fen: '',
    activity: 0,
    replies: [
      { lan: 'a2a3', gain: 0, giveaway: false },
      { lan: 'b2b3', gain, giveaway: false },
    ],
  })
  const replies = (risk: number) => [
    prediction('a2a3', 1 - risk),
    prediction('b2b3', risk),
  ]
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
  const candidates = ['c1c6', 'c1c5'].map((move) => ({
    ...line(move, -400),
    weight: 1,
  }))
  const replies = [prediction('e2e7', 0.6), prediction('e2e5', 0.4)]
  const scores = (cp: number) => [line('e2e7', 400), line('e2e5', cp)]
  const [draw, loss] = rankDefenses(
    fen,
    30000,
    candidates,
    [replies, replies],
    [scores(0), scores(-300)],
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
  const candidates = moves.map((move) => ({ ...line(move, cp), weight: 1 }))
  return rankDefenses(
    fen,
    30000,
    candidates,
    moves.map(() => []),
    moves.map(() => []),
    previous,
  ).map((l) => l.weight)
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
  const candidates = ['d4e4', 'd4d8'].map((move) => ({
    ...line(move, 0),
    weight: 1,
  }))
  const [trap, check] = rankDefenses(
    fen,
    30000,
    candidates,
    [[prediction('h8h7', 0.65), prediction('h8g8', 0.35)], []],
    [[line('h8g8', 0), line('h8h7', -250)], []],
  )
  expect(trap.weight).toBeGreaterThan(10 * check.weight)
})

test('a forced attack only loses material if there is no way to defend it', () => {
  const attack = (placement: string) =>
    new Chess(placement + ' b - - 0 3').move('Kh7')
  expect(forcesGiveaway(attack('7k/5K2/7P/8/8/8/8/8'))).toBe(true)
  expect(forcesGiveaway(attack('7k/8/5K1P/8/8/8/8/8'))).toBe(false)
  expect(forcesGiveaway(attack('7k/8/7P/6K1/8/8/8/8'))).toBe(false)
})
