import { expect, test } from '@playwright/test'
import { MoveSearch } from '../src/stockfish'
import { needsReview, failure, verdict } from '../src/verification'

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

test('winning also passes a draw challenge while a flag always fails', () => {
  expect(verdict('draw', 'win', 'Checkmate')).toMatch(/^Passed/)
  expect(verdict('win', 'draw', 'Repetition')).toMatch(/^Failed/)
  for (const goal of ['win', 'draw'] as const)
    expect(verdict(goal, 'loss', 'Time’s up')).toMatch(/^Failed/)
})
