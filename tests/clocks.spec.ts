import { expect, test } from '@playwright/test'
import { createClocks, timeLeft } from '../src/game/clocks'

function setup(seconds = { player: 1, opponent: 1 }) {
  let now = 0
  const flags: string[] = []
  let pending: { at: number; fire: () => void } | undefined
  const clocks = createClocks(seconds, (side) => flags.push(side), {
    now: () => now,
    alarm(ms, fire) {
      expect(pending).toBeUndefined()
      pending = { at: now + ms, fire }
      return () => {
        pending = undefined
      }
    },
  })
  function advance(ms: number, delayed = false) {
    now += ms
    if (!delayed && pending && now >= pending.at) pending.fire()
  }
  return { clocks, flags, advance, now: () => now }
}

test('premoves debit 100 ms and flag before committing a move at zero', () => {
  for (const left of [1, 99, 100, 101, 150, 199, 200]) {
    const { clocks, flags, advance } = setup()
    clocks.startPlayer()
    advance(1000 - left)
    clocks.playerMoved(false)
    clocks.startOpponent()
    advance(300)
    clocks.pause()
    clocks.playerMoved(true)
    expect(clocks.player.remaining).toBe(Math.max(0, left - 100))
    expect(flags).toEqual(left <= 100 ? ['player'] : [])
    expect(clocks.opponent.remaining).toBe(700)
  }
})

test('a review pauses both clocks and preserves the minimum reply delay', () => {
  const { clocks, flags, advance } = setup()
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
  const { clocks, flags, advance, now } = setup()
  clocks.startOpponent()
  advance(250)
  clocks.setOpponentEnabled(false)
  advance(5000)
  expect(timeLeft(clocks.opponent, now())).toBe(750)
  clocks.setOpponentEnabled(true)
  advance(749)
  expect(timeLeft(clocks.opponent, now())).toBe(1)
  expect(flags).toEqual([])
  advance(1)
  expect(flags).toEqual(['opponent'])
  expect(clocks.opponent.remaining).toBe(0)
})

test('a late timer cannot let a move through or flag twice', () => {
  const { clocks, flags, advance } = setup()
  clocks.startPlayer()
  advance(1001, true)
  clocks.playerMoved(false)
  advance(1000)
  expect(flags).toEqual(['player'])
  expect(clocks.player.remaining).toBe(0)
})

test('stopping freezes the current display and cancels expiry', () => {
  const { clocks, flags, advance } = setup()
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
  const { clocks, advance, flags } = setup()
  clocks.startPlayer()
  advance(240)
  clocks.playerMoved(false)
  clocks.startOpponent()
  advance(330)
  clocks.pause()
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
  const { clocks, flags, advance } = setup({ player: 3, opponent: 1 })
  clocks.startPlayer()
  advance(1500)
  clocks.playerMoved(false)
  clocks.startOpponent()
  advance(1000)
  expect(flags).toEqual(['opponent'])
  expect(clocks.player.remaining).toBe(1500)
})
