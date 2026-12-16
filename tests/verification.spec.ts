import { basicMates } from '../src/preferences'
import { Chess } from 'chess.js'
import { expect, test } from '@playwright/test'
import { MoveSearch } from '../src/stockfish'
import {
  canAutoComplete,
  needsReview,
  failure,
  verdict,
  timeoutVerdict,
} from '../src/verification'

test('only a confirmed evaluation below the goal threshold fails', () => {
  expect(needsReview('win', 55)).toBe(true)
  expect(failure('win', 55)).toBeUndefined()
  expect(failure('win', 29)).toContain('Failed')
  expect(failure('win', 30)).toBeUndefined()
  expect(needsReview('draw', -150)).toBe(false)
  expect(needsReview('draw', -151)).toBe(true)
  expect(failure('draw', -150)).toBeUndefined()
  expect(failure('draw', -151)).toContain('Failed')
  expect(needsReview('free', -500)).toBe(false)
  expect(failure('draw', undefined)).toBeUndefined()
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

test('winning also passes a draw challenge while a loss on time fails', () => {
  expect(verdict('draw', 'win', 'Checkmate')).toMatch(/^Passed/)
  expect(verdict('win', 'draw', 'Repetition')).toMatch(/^Failed/)
  for (const goal of ['win', 'draw'] as const)
    expect(verdict(goal, 'loss', 'Time’s up')).toMatch(/^Failed/)
})

test('timeout checks the material of the side with time left', () => {
  const timeout = (white: string, black = '7k') =>
    timeoutVerdict(
      'free',
      new Chess(black + '/8/8/8/8/8/' + white + '/8 b - - 0 1'),
      false,
    )
  for (const white of ['K7', 'KB6', 'KN6', 'KNN5', 'KB1B4'])
    expect(timeout(white)).toBe('Draw by insufficient material')
  for (const white of ['KP6', 'KR6', 'KBB5', 'KBN5', 'KNNN4'])
    expect(timeout(white)).toBe('You won on time')
  expect(timeout('KNN5', '6rk')).toBe('You won on time')
  const chess = new Chess('7k/8/8/8/8/8/8/KR6 w - - 0 1')
  expect(timeoutVerdict('draw', chess, true)).toBe('Draw successful')
  expect(timeoutVerdict('win', chess, true)).toMatch(/^Failed/)
})

test('basic mate defaults require a lone king, winning evaluation and sufficient time', () => {
  const settings = basicMates.map((m) => ({ ...m, seconds: Number(m.seconds) }))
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
    expect(
      canAutoComplete(board(rank), 'win', seconds * 1000, 500, settings),
    ).toBe(true)
    expect(
      canAutoComplete(board(rank), 'draw', seconds * 1000 - 1, 500, settings),
    ).toBe(false)
  }
  for (const rank of ['Q5p1', 'BN6', 'B1B5', 'NN6', 'P7'])
    expect(canAutoComplete(board(rank), 'win', 90000, 500, settings)).toBe(
      false,
    )
  const queen = board('Q7')
  for (const score of [undefined, 0, -500])
    expect(canAutoComplete(queen, 'win', 20000, score, settings)).toBe(false)
  expect(canAutoComplete(queen, 'free', 20000, 500, settings)).toBe(false)
  settings.find((m) => m.id === 'bn')!.seconds = 60
  expect(canAutoComplete(board('BN6'), 'draw', 60000, Infinity, settings)).toBe(
    true,
  )
})
