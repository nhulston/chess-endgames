import { resultStatus } from '../src/trainer/Result'
import { basicMates } from '../src/settings/preferences'
import { Chess } from 'chess.js'
import { expect, test } from '@playwright/test'
import { MoveSearch } from '../src/engine/stockfish'
import {
  positionResult,
  verifyEvaluation,
  timeoutVerdict,
  type Goal,
} from '../src/game/verification'

test('only a confirmed evaluation below the goal threshold fails', () => {
  const chess = new Chess()
  const evaluate = (goal: Goal, score: number | undefined, reviewing = false) =>
    verifyEvaluation(chess, goal, score, {
      reviewing,
      remaining: 30000,
      mates: [],
    })
  expect(evaluate('win', 55)).toBe('review')
  expect(evaluate('win', 55, true)).toBeUndefined()
  expect(evaluate('win', 29, true)).toEqual({
    outcome: 'unfinished',
    challenge: 'failed',
    reason: 'advantageLost',
  })
  expect(evaluate('win', 30, true)).toBeUndefined()
  expect(evaluate('draw', -150)).toBeUndefined()
  expect(evaluate('draw', -151)).toBe('review')
  expect(evaluate('draw', -150, true)).toBeUndefined()
  expect(evaluate('draw', -151, true)).toEqual({
    outcome: 'unfinished',
    challenge: 'failed',
    reason: 'losingPosition',
  })
  expect(evaluate('free', -500)).toBeUndefined()
  for (const goal of ['win', 'draw'] as const) {
    expect(evaluate(goal, undefined)).toBe('review')
    expect(evaluate(goal, undefined, true)).toBeUndefined()
  }
  expect(evaluate('free', undefined)).toBeUndefined()
})

test('verification uses the player perspective and ignores inconclusive lines', () => {
  const score = (value: string, depth = 12) => {
    const search = new MoveSearch()
    search.observe(`info depth ${depth} multipv 1 score ${value} pv e7e5`)
    return search.playerScore('e7e5')
  }
  expect(score('cp 210')).toBe(-210)
  expect(score('mate 3')).toBe(-Infinity)
  expect(score('mate -4')).toBe(Infinity)
  expect(score('cp 210 lowerbound')).toBeUndefined()
  expect(score('cp 210', 4)).toBeUndefined()
})

test('the same game outcome is graded against the selected goal', () => {
  const stalemate = new Chess('7k/5K2/6Q1/8/8/8/8/8 b - - 0 1')
  for (const [goal, challenge] of [
    ['free', null],
    ['win', 'failed'],
    ['draw', 'passed'],
  ] as const)
    expect(positionResult(stalemate, goal, 'w')).toEqual({
      outcome: 'draw',
      challenge,
      reason: 'stalemate',
    })
  const mate = new Chess('7k/8/5KQ1/8/8/8/8/8 w - - 99 1')
  mate.move('Qg7#')
  expect(positionResult(mate, 'draw', 'w')).toEqual({
    outcome: 'win',
    challenge: 'passed',
    reason: 'checkmate',
  })
  expect(positionResult(mate, 'win', 'b')).toEqual({
    outcome: 'loss',
    challenge: 'failed',
    reason: 'checkmate',
  })
})

test('reaching the training draw target leaves the game unfinished', () => {
  const chess = new Chess('7k/8/8/8/8/8/R7/7K w - - 39 20')
  chess.move('Ra3')
  expect(positionResult(chess, 'draw', 'w')).toEqual({
    outcome: 'unfinished',
    challenge: 'passed',
    reason: 'drawTarget',
  })
  expect(positionResult(chess, 'win', 'w')).toBeUndefined()
  expect(positionResult(chess, 'free', 'w')).toBeUndefined()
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
  expect(positionResult(chess, 'draw', 'b')).toEqual({
    outcome: 'unfinished',
    challenge: 'passed',
    reason: 'drawTarget',
  })
  expect(positionResult(chess, 'draw', 'w')).toBeUndefined()
  expect(positionResult(chess, 'win', 'b')).toBeUndefined()
  expect(positionResult(chess, 'free', 'b')).toBeUndefined()
  expect(positionResult(new Chess(chess.fen()), 'draw', 'b')).toBeUndefined()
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
  for (const white of ['K7', 'KB6', 'KN6', 'KNN5', 'KB1B4'])
    expect(timeout(white)).toEqual({
      outcome: 'draw',
      challenge: null,
      reason: 'timeout',
    })
  for (const white of ['KP6', 'KR6', 'KBB5', 'KBN5', 'KNNN4'])
    expect(timeout(white)).toEqual({
      outcome: 'win',
      challenge: null,
      reason: 'timeout',
    })
  expect(timeout('KNN5', '6rk')).toEqual({
    outcome: 'win',
    challenge: null,
    reason: 'timeout',
  })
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

test('basic mate defaults require a lone king, winning evaluation and sufficient time', () => {
  const settings = basicMates.map((m) => ({ ...m, seconds: Number(m.seconds) }))
  const canAutoComplete = (
    chess: Chess,
    goal: Goal,
    remaining: number,
    score: number | undefined,
  ) => {
    const result = verifyEvaluation(chess, goal, score, {
      reviewing: false,
      remaining,
      mates: settings,
    })
    if (result === 'review' || !result) return false
    expect(result).toEqual({
      outcome: 'unfinished',
      challenge: 'passed',
      reason: 'basicMate',
    })
    return true
  }
  const board = (rank: string) =>
    new Chess('7k/8/8/8/8/8/' + rank + '/K7 b - - 0 1')
  for (const [rank, seconds] of [
    ['QQ6', 5],
    ['QR6', 5],
    ['RR6', 7],
    ['QP6', 10],
    ['R7', 20],
    ['BB6', 30],
  ] as const) {
    expect(canAutoComplete(board(rank), 'win', seconds * 1000, 500)).toBe(true)
    expect(canAutoComplete(board(rank), 'draw', seconds * 1000 - 1, 500)).toBe(
      false,
    )
  }
  for (const rank of ['Q5p1', 'BN6', 'B1B5', 'NN6', 'P7'])
    expect(canAutoComplete(board(rank), 'win', 90000, 500)).toBe(false)
  const defended = new Chess('8/8/8/3Qk3/2K5/8/8/8 b - - 0 1')
  expect(canAutoComplete(defended, 'win', 20000, 500)).toBe(true)
  const hanging = new Chess('8/8/8/3Qk3/8/8/8/K6R b - - 0 1')
  expect(canAutoComplete(hanging, 'win', 19999, 500)).toBe(false)
  expect(canAutoComplete(hanging, 'win', 20000, 500)).toBe(true)
  const queen = board('Q7')
  for (const score of [undefined, 0, -500])
    expect(canAutoComplete(queen, 'win', 20000, score)).toBe(false)
  expect(canAutoComplete(queen, 'free', 20000, 500)).toBe(false)
  settings.find((m) => m.id === 'bn')!.seconds = 60
  expect(canAutoComplete(board('BN6'), 'draw', 60000, Infinity)).toBe(true)
})
