import { replay } from './support/replay'
import { resultStatus } from '../src/trainer/Result'
import { basicMates } from '../src/settings/preferences'
import { Chess } from 'chess.js'
import { expect, test } from '@playwright/test'
import { search } from './support/stockfish'
import {
  positionResult,
  timeoutVerdict,
  verifyEvaluation,
  type Goal,
} from '../src/game/verification'

test('only a confirmed evaluation below the goal threshold fails', () => {
  for (const [goal, score, initial, failure] of [
    ['win', 100, undefined],
    ['win', 99, 'review'],
    ['win', 55, 'review'],
    ['win', 30, 'review'],
    ['win', 29, 'review', 'advantageLost'],
    ['draw', -150, undefined],
    ['draw', -151, 'review', 'losingPosition'],
    ['free', -500, undefined],
    ['win', undefined, 'review'],
    ['draw', undefined, 'review'],
    ['free', undefined, undefined],
  ] as const) {
    const evaluation = (reviewing = false) =>
      verifyEvaluation(new Chess(), goal, score, {
        reviewing,
        remaining: 30000,
        mates: [],
      })
    const label = goal + ' at ' + score
    expect(evaluation(), label).toBe(initial)
    expect(evaluation(true), 'review ' + label).toEqual(
      failure
        ? { outcome: 'unfinished', challenge: 'failed', reason: failure }
        : undefined,
    )
  }
})

test('verification uses the player perspective and ignores inconclusive lines', () => {
  const score = (value: string, depth = 12) =>
    search({ e7e5: value }, depth).playerScore('e7e5')
  expect(score('cp 210')).toBe(-210)
  expect(score('mate 3')).toBe(-Infinity)
  expect(score('mate -4')).toBe(Infinity)
  expect(score('cp 210 lowerbound')).toBeUndefined()
  expect(score('cp 210', 4)).toBeUndefined()
})

test('the same game outcome is graded against the selected goal', () => {
  const stalemate = new Chess('7k/5K2/6Q1/8/8/8/8/8 b - - 0 1')
  const mate = replay('Qg7#', '7k/8/5KQ1/8/8/8/8/8 w - - 99 1')
  for (const [position, player, goal, outcome, challenge, reason] of [
    [stalemate, 'w', 'free', 'draw', null, 'stalemate'],
    [stalemate, 'w', 'win', 'draw', 'failed', 'stalemate'],
    [stalemate, 'w', 'draw', 'draw', 'passed', 'stalemate'],
    [mate, 'w', 'draw', 'win', 'passed', 'checkmate'],
    [mate, 'b', 'win', 'loss', 'failed', 'checkmate'],
  ] as const) {
    const result = positionResult(position, goal, player)
    expect(result).toEqual({ outcome, challenge, reason })
  }
})

function expectDrawTarget(chess: Chess, player: string) {
  const result = positionResult(chess, 'draw', player)
  expect(result).toEqual({
    outcome: 'unfinished',
    challenge: 'passed',
    reason: 'drawTarget',
  })
  expect(positionResult(chess, 'win', player)).toBeUndefined()
  expect(positionResult(chess, 'free', player)).toBeUndefined()
}

test('reaching the training draw target leaves the game unfinished', () => {
  const chess = replay('Ra3', '7k/8/8/8/8/8/R7/7K w - - 39 20')
  expectDrawTarget(chess, 'w')
})

test('a draw challenge passes when the player captures the last opposing piece', () => {
  const chess = new Chess('8/8/1p2k3/8/8/8/PP6/4K3 w - - 0 1')
  const line =
    'b3 b5 a3 Ke5 Kd1 Kd5 Ke2 Ke4 b4 Kd4 Kf2 Kc3 Ke2 Kb3 Kd2 Kxa3 Kc3 Ka4 Kc2'
  for (const move of line.split(' ')) {
    chess.move(move)
    expect(positionResult(chess, 'draw', 'b')).toBeUndefined()
  }
  chess.move('Kxb4')
  expectDrawTarget(chess, 'b')
  expect(positionResult(chess, 'draw', 'w')).toBeUndefined()
  expect(positionResult(new Chess(chess.fen()), 'draw', 'b')).toBeUndefined()
})

test('opposite bishops pass the drill as soon as the last pawn falls', () => {
  const chess = replay(
    'e5 Kf3 Be7 Bd3 e4+ Bxe4 Ba3',
    '8/8/3bp3/5pk1/8/4K3/2B5/8 b - - 0 1',
  )
  expect(positionResult(chess, 'draw', 'w')).toBeUndefined()
  chess.move('Bxf5')
  expect(positionResult(chess, 'draw', 'w')).toEqual({
    outcome: 'draw',
    reason: 'insufficientMaterial',
    challenge: 'passed',
  })
})

test('minor pieces draw unless the side to move can mate immediately', () => {
  for (const material of ['KN6', 'KB6']) {
    const chess = new Chess('6nk/8/8/8/8/8/8/' + material + ' w - - 0 1')
    expect(positionResult(chess, 'win', 'w')?.reason).toBe(
      'insufficientMaterial',
    )
  }
  const chess = new Chess('k7/b1K5/B7/8/8/8/8/8 w - - 0 1')
  expect(positionResult(chess, 'win', 'w')).toBeUndefined()
  chess.move('Bb7#')
  expect(positionResult(chess, 'win', 'w')?.reason).toBe('checkmate')
})

test('timeout draws explain why the flag did not decide the game', () => {
  const chess = new Chess('7k/8/8/8/8/8/R7/K7 w - - 0 1')
  expect(resultStatus(timeoutVerdict('free', chess, true))).toBe(
    'Draw due to timeout vs insufficient mating material',
  )
  const kings = new Chess('7k/8/8/8/8/8/8/K7 w - - 0 1')
  expect(resultStatus(positionResult(kings, 'free', 'w')!)).toBe(
    'Draw by insufficient material',
  )
})

test('timeout checks the material of the side with time left', () => {
  const timeout = (white: string, black = '7k') =>
    timeoutVerdict(
      'free',
      new Chess(black + '/8/8/8/8/8/' + white + '/8 b - - 0 1'),
      false,
    )
  const draw = { outcome: 'draw', challenge: null, reason: 'timeout' }
  const win = { ...draw, outcome: 'win' }
  for (const white of ['K7', 'KB6', 'KN6', 'KNN5', 'KB1B4'])
    expect(timeout(white), white).toEqual(draw)
  for (const white of ['KP6', 'KR6', 'KBB5', 'KBN5', 'KNNN4'])
    expect(timeout(white), white).toEqual(win)
  expect(timeout('KNN5', '6rk')).toEqual(win)
  const chess = new Chess('7k/8/8/8/8/8/8/KR6 w - - 0 1')
  expect(timeoutVerdict('draw', chess, true)).toMatchObject({
    outcome: 'draw',
    challenge: 'passed',
  })
  expect(timeoutVerdict('win', chess, true)).toMatchObject({
    outcome: 'draw',
    challenge: 'failed',
  })
})

type MateOptions = {
  goal?: Goal
  score?: number | null
  seconds?: Record<string, number>
}
function autoMate(
  position: string,
  remaining: number,
  options: MateOptions = {},
) {
  const { goal = 'win', score = 500, seconds = {} } = options
  const fen = position.includes('/')
    ? position
    : `7k/8/8/8/8/8/${position}/K7 b - - 0 1`
  const mates = basicMates.map((m) => ({
    ...m,
    seconds: seconds[m.id] ?? Number(m.seconds),
  }))
  const context = { reviewing: false, remaining, mates }
  const result = verifyEvaluation(
    new Chess(fen),
    goal,
    score ?? undefined,
    context,
  )
  if (!result || result === 'review') return false
  expect(result).toEqual({
    outcome: 'unfinished',
    challenge: 'passed',
    reason: 'basicMate',
  })
  return true
}

test('basic mate defaults require a lone king, winning evaluation and sufficient time', () => {
  for (const [rank, seconds] of [
    ['QQ6', 5],
    ['QR6', 5],
    ['RR6', 7],
    ['QP6', 10],
    ['R7', 20],
    ['BB6', 30],
  ] as const) {
    expect(autoMate(rank, seconds * 1000)).toBe(true)
    expect(autoMate(rank, seconds * 1000 - 1, { goal: 'draw' })).toBe(false)
  }
  for (const rank of ['Q5p1', 'BN6', 'B1B5', 'NN6', 'P7'])
    expect(autoMate(rank, 90000)).toBe(false)
})

test('a defended queen counts immediately and a hanging one leaves only rook time', () => {
  const defended = '8/8/8/3Qk3/2K5/8/8/8 b - - 0 1'
  const hanging = '8/8/8/3Qk3/8/8/8/K6R b - - 0 1'
  expect(autoMate(defended, 20000)).toBe(true)
  expect(autoMate(hanging, 19999)).toBe(false)
  expect(autoMate(hanging, 20000)).toBe(true)
})

test('auto-completion requires a winning score and follows the selected rules', () => {
  for (const score of [null, 0, -500])
    expect(autoMate('Q7', 20000, { score })).toBe(false)
  expect(autoMate('Q7', 20000, { goal: 'free' })).toBe(false)
  const custom = { score: Infinity, seconds: { bn: 60 } }
  expect(autoMate('BN6', 60000, { ...custom, goal: 'draw' })).toBe(true)
})
