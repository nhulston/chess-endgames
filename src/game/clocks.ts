export type ClockReading = { remaining: number; since: number | null }
type Side = 'player' | 'opponent'
export type StartingSeconds = Record<Side, number>

export function timeLeft(clock: ClockReading, now: number) {
  const elapsed = clock.since === null ? 0 : Math.max(0, now - clock.since)
  return Math.max(0, clock.remaining - elapsed)
}

const browserTime = {
  now: () => performance.now(),
  alarm(ms: number, expire: () => void) {
    const id = window.setTimeout(expire, Math.ceil(ms))
    return () => window.clearTimeout(id)
  },
}

export function createClocks(
  seconds: StartingSeconds,
  onFlag: (side: Side) => void,
  time = browserTime,
) {
  const clocks: Record<Side, ClockReading> = {
    player: { remaining: seconds.player * 1000, since: null },
    opponent: { remaining: seconds.opponent * 1000, since: null },
  }
  let turn: Side | null = null
  let opponentEnabled = true
  let cancel: (() => void) | undefined
  let opponentStarted = 0
  let reviewDelay = 0

  function stop() {
    const side = turn
    turn = null
    cancel?.()
    cancel = undefined
    if (side)
      clocks[side] = {
        remaining: timeLeft(clocks[side], time.now()),
        since: null,
      }
    return side
  }

  function flag(side: Side) {
    stop()
    clocks[side] = { remaining: 0, since: null }
    onFlag(side)
  }

  function start(side: Side) {
    turn = side
    if (side === 'opponent' && !opponentEnabled) return
    const { remaining } = clocks[side]
    clocks[side] = { remaining, since: time.now() }
    cancel = time.alarm(remaining, () => flag(side))
  }

  function pause() {
    const side = stop()
    if (side && clocks[side].remaining === 0) flag(side)
  }

  return {
    get player() {
      return clocks.player
    },
    get opponent() {
      return clocks.opponent
    },
    turnStart() {
      return {
        player: clocks.player.remaining,
        opponent: clocks.opponent.remaining,
      }
    },
    restore(times: Record<Side, number>) {
      stop()
      clocks.player = { remaining: times.player, since: null }
      clocks.opponent = { remaining: times.opponent, since: null }
    },
    startPlayer() {
      start('player')
    },
    playerMoved(premove: boolean) {
      if (!premove) return pause()
      const remaining = clocks.player.remaining - 100
      if (remaining <= 0) return flag('player')
      clocks.player = { remaining, since: null }
    },
    startOpponent() {
      opponentStarted = time.now()
      start('opponent')
    },
    pause,
    pauseForReview() {
      reviewDelay = Math.max(0, 100 - (time.now() - opponentStarted))
      pause()
    },
    resumeAfterReview() {
      start('opponent')
      return reviewDelay
    },
    setOpponentEnabled(enabled: boolean) {
      if (enabled === opponentEnabled) return
      opponentEnabled = enabled
      if (turn !== 'opponent') return
      pause()
      if (clocks.opponent.remaining > 0) start('opponent')
    },
    stop,
  }
}
