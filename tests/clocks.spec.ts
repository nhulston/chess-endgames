import { expect, test } from '@playwright/test'
import { clockGame } from './support/clocks'

test('premoves debit 100 ms and flag before committing a move at zero', () => {
  for (const left of [1, 99, 100, 101, 150, 199, 200]) {
    const { clocks, flags, playerMove, opponentMove } = clockGame()
    playerMove(1000 - left)
    opponentMove(300)
    clocks.playerMoved(true)
    expect(clocks.player.remaining).toBe(Math.max(0, left - 100))
    expect(flags).toEqual(left <= 100 ? ['player'] : [])
    expect(clocks.opponent.remaining).toBe(700)
  }
})

test('a review pauses both clocks and preserves the minimum reply delay', () => {
  const { clocks, flags, advance } = clockGame()
  clocks.startOpponent()
  advance(35)
  clocks.pauseForReview()
  advance(2000)
  expect(clocks.resumeAfterReview()).toBe(65)
  advance(65)
  clocks.pause()
  expect(clocks.opponent.remaining).toBe(900)
  expect(clocks.player.remaining).toBe(1000)
  expect(flags).toEqual([])
})

test('switching off the opponent clock preserves time until re-enabled', () => {
  const { clocks, flags, advance, left } = clockGame()
  clocks.startOpponent()
  advance(250)
  clocks.setOpponentEnabled(false)
  advance(5000)
  expect(left('opponent')).toBe(750)
  clocks.setOpponentEnabled(true)
  advance(749)
  expect(left('opponent')).toBe(1)
  expect(flags).toEqual([])
  advance(1)
  expect(flags).toEqual(['opponent'])
  expect(clocks.opponent.remaining).toBe(0)
})

test('a late timer cannot let a move through or flag twice', () => {
  const { clocks, flags, advance } = clockGame()
  clocks.startPlayer()
  advance(1001, true)
  clocks.playerMoved(false)
  advance(1000)
  expect(flags).toEqual(['player'])
  expect(clocks.player.remaining).toBe(0)
})

test('stopping freezes the current display and cancels expiry', () => {
  const { clocks, flags, advance } = clockGame()
  advance(5000)
  clocks.playerMoved(false)
  expect(clocks.player.remaining).toBe(1000)
  clocks.startOpponent()
  advance(100)
  clocks.stop()
  advance(5000)
  expect(clocks.opponent).toEqual({ remaining: 900, since: null })
  expect(flags).toEqual([])
})

test('undo restores the start of the last turn without refunding earlier turns', () => {
  const { clocks, advance, flags, playerMove, opponentMove } = clockGame()
  playerMove(240)
  opponentMove(330)
  clocks.startPlayer()
  advance(500)
  const before = clocks.turnStart()
  clocks.playerMoved(false)
  clocks.startOpponent()
  advance(200)
  clocks.stop()
  clocks.restore(before)
  advance(1000)
  expect(clocks.player).toEqual({ remaining: 760, since: null })
  expect(clocks.opponent).toEqual({ remaining: 670, since: null })
  expect(flags).toEqual([])
  clocks.startPlayer()
  advance(760)
  expect(flags).toEqual(['player'])
})

test('each side flags against its own starting time', () => {
  const { clocks, flags, advance, playerMove } = clockGame({
    player: 3,
    opponent: 1,
  })
  playerMove(1500)
  clocks.startOpponent()
  advance(1000)
  expect(flags).toEqual(['opponent'])
  expect(clocks.player.remaining).toBe(1500)
})
