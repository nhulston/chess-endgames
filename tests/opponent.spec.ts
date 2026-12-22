import { test, expect } from '@playwright/test'
import { planDefense, planReplies, decide } from '../src/engine/decision'
import { predictions, scores } from './support/analysis'
import { search } from './support/stockfish'
import { replay } from './support/replay'
import { opponent, outcome, turn } from './support/opponent'

const pawnRace = '8/8/8/6k1/8/8/1K1P4/8 b - - 0 1'
const raceMoves =
  '1... Kf6 2. Kc2 Ke7 3. Kc3 Kd6 4. Kd4 Kc6 5. Ke5 Kb5 6. d4 Kc4 7. d5 Kc5 8. Ke6'

opponent('make the player find the narrow win instead of retreating', {
  fen: pawnRace,
  moves: raceMoves,
  play: ['Kd4'],
  browser: { stockfish: 'Kb6', goal: 'Win' },
})

opponent('return to the pawn instead of drifting to the edge', {
  fen: pawnRace,
  moves: raceMoves + ' Kb6 9. d6',
  play: ['Kc6'],
  browser: { stockfish: 'Ka6', goal: 'Win' },
})

const opposition = '8/8/3k4/8/3K4/4P3/8/8 w - - 0 1'
opponent('protect e3 even when Stockfish only suggests Kc2', {
  fen: opposition,
  moves: 'Ke4 Ke6 Kd4 Kd6 Kd3 Ke5 Kc3 Ke4 Kd2 Ke5 Kc3 Ke4',
  play: ['Kd2'],
  browser: { stockfish: 'Kc2', goal: 'Hold draw' },
})

opponent('push the pawn instead of allowing Ke6 to repeat', {
  fen: opposition,
  moves: 'Ke4 Ke6 Kd4 Kd6 Ke4 Ke6 Kf4 Kf6',
  play: ['e4'],
  avoid: ['Ke4'],
})

opponent('offer a pawn with check to lure the king away from promotion', {
  fen: '8/6kP/8/6N1/4K3/8/8/8 w - - 0 1',
  moves: 'Kd5 Kh8 Ke6 Kg7 Kf5 Kh8',
  play: ['Nf7+'],
  browser: { stockfish: 'Ke5', goal: 'Hold draw' },
})

opponent('set a stalemate trap on h8', {
  fen: '7k/8/6KP/8/6N1/8/8/8 b - - 0 1',
  moves: 'Kg8 Nf6+',
  play: ['Kh8'],
  browser: {
    stockfish: 'Kf8',
    goal: 'Win',
    async check(page) {
      await page.keyboard.press('Control+d')
      await expect(page.locator('.defenses .chosen')).toContainText('7/13')
    },
  },
})

const bishopPawn = '8/K7/8/8/3Q4/8/5p2/6k1 w - - 0 1'

opponent('keep the queen instead of offering an immediate draw on f2', {
  fen: bishopPawn,
  moves: 'Ka8 Kg2',
  avoid: ['Qxf2+'],
  browser: { stockfish: 'Qxf2+', score: 'cp 0', goal: 'Hold draw' },
})

test('an obvious Kxf2 recapture earns no trap weight with Maia', () => {
  const state = turn(replay('Ka8 Kg2', bishopPawn))
  const plan = planDefense(state, search({ d4f2: 0 }), 'd4f2', outcome)
  const { traps } = decide(plan, 0.5, {
    d4f2: { forecast: predictions({ g2f2: 0.988, g2h3: 0.012 }) },
  })
  expect(traps?.find((t) => t.move === 'd4f2')).toMatchObject({
    giveaway: 0.988,
    weight: 0,
  })
})

opponent('sacrifice the bishop when it is the only way to draw', {
  fen: 'K7/8/8/2B5/8/8/5pk1/8 w - - 0 1',
  play: ['Bxf2'],
})

opponent('avoid promoting into an obvious queen capture', {
  fen: '1K6/6Q1/8/8/8/8/4p3/4k3 b - - 0 1',
  moves: 'Kf1 Qf6+ Kg2 Qg5+ Kf2 Qf4+ Kg2 Qe3',
  avoid: ['e1=Q', 'e1=R', 'e1=B', 'e1=N'],
  browser: { stockfish: 'e1=Q', goal: 'Win' },
})

opponent('approach the pawn when the lone king has no trap', {
  fen: '8/8/8/7R/5K2/4P3/8/k7 w - - 0 1',
  moves: 'Rh6',
  play: ['Kb2'],
  browser: { stockfish: 'Ka2' },
})

opponent('keep h6 protected instead of forcing Kh7 and losing the pawn', {
  fen: '5k2/8/6K1/8/7P/8/8/8 w - - 0 1',
  moves: 'h5 Kg8 h6 Kh8',
  play: ['Kg5', 'Kh5'],
  browser: {
    stockfish: 'Kf7',
    goal: 'Hold draw',
    async check(page) {
      await page.keyboard.press('Control+d')
      const line = page.locator('.defenses tr').filter({ hasText: 'Kf7' })
      await expect(line.locator('td').nth(3)).toHaveText('100%')
      await expect(line.locator('td').last()).toHaveText('0%')
    },
  },
})

opponent('take the opposition instead of running away', {
  fen: '8/5k2/3K4/8/4P3/8/8/8 b - - 2 3',
  avoid: ['Kg7'],
})

test('Stockfish avoids repetition only when a sound alternative exists', () => {
  const state = turn(replay('Nf3 Nf6 Ng1 Ng8 Nf3 Nf6 Ng1'))
  const choice = (cp: number) => {
    const root = search({ f6g8: 0, d7d5: cp })
    return decide(planDefense(state, root, 'f6g8'), 0).chosen
  }
  expect(choice(-10)).toBe('d7d5')
  expect(choice(-100)).toBe('f6g8')
})

opponent('protect g7 even when Stockfish reports forced mate after Ke7', {
  fen: '8/8/8/6PK/8/3k4/8/1r6 w - - 0 1',
  moves: 'g6 Rg1 Kh6 Ke4 g7 Kf5 Kh7 Rh1+ Kg8 Kg6 Kf8 Rf1+',
  play: ['Kg8'],
  browser: { stockfish: 'Ke7', score: 'mate -16', goal: 'Win' },
})

test('keep Stockfish’s mating line when the bot is winning', () => {
  const state = turn(replay('', '7k/8/5KQ1/8/8/8/8/8 w - - 0 1'))
  const plan = planDefense(state, search({ g6g7: 'mate 1' }), 'g6g7', () => 1)
  expect(planReplies(plan)).toBeUndefined()
  expect(decide(plan, 0.5).chosen).toBe('g6g7')
})

test('keep Stockfish’s defense without a tablebase', () => {
  const state = turn(replay('', '7k/8/5K2/8/8/8/1Q6/8 b - - 0 1'))
  const root = search({ h8g8: 'mate -4' })
  const plan = planDefense(state, root, 'h8g8')
  expect(planReplies(plan)).toBeUndefined()
  expect(decide(plan, 0.5).chosen).toBe('h8g8')
})

test('partial analysis falls back and complete analysis uses Maia for the right move', () => {
  const root = search({ 'e7e5 g1f3 b8c6': 0, 'c7c5 g1f3': 0 })
  const plan = planDefense(turn(replay('e4')), root, 'e7e5')
  const forecast = predictions({ d2d4: 0.9, g1f3: 0.1 })
  const requests = planReplies(plan, [forecast, predictions({ g1f3: 1 })])
  expect(requests?.map((r) => r.replies)).toEqual([['g1f3', 'd2d4'], ['g1f3']])
  const trap = { forecast, scores: scores({ g1f3: 0, d2d4: -300 }) }
  const fallback = decide(plan, 0.75)
  expect(fallback.chosen).toBe('c7c5')
  expect(decide(plan, 0.75, { e7e5: trap })).toEqual(fallback)
  const complete = {
    c7c5: { forecast: requests![1].forecast, scores: [] },
    e7e5: trap,
  }
  const decision = decide(plan, 0.75, complete)
  expect(decision).toMatchObject({
    chosen: 'e7e5',
    forecast,
    continuation: ['g1f3', 'b8c6'],
  })
  expect(decision.lines[0].trapChance).toBeCloseTo(0.9)
  expect(decide(plan, 0.75, complete)).toEqual(decision)
})
