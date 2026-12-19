import { expect } from '@playwright/test'
import { createClocks, timeLeft } from '../../src/game/clocks'

export function clockGame(seconds = { player: 1, opponent: 1 }) {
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
  function playerMove(ms: number) {
    clocks.startPlayer()
    advance(ms)
    clocks.playerMoved(false)
  }
  function opponentMove(ms: number) {
    clocks.startOpponent()
    advance(ms)
    clocks.pause()
  }
  return {
    clocks,
    flags,
    advance,
    playerMove,
    opponentMove,
    left: (side: keyof typeof seconds) => timeLeft(clocks[side], now),
  }
}
