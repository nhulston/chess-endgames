import { useEffect, useState } from 'react'
import { timeLeft, type ClockReading } from '../game/clocks'

export function Clock({
  clock,
  label,
}: {
  clock: ClockReading
  label: string
}) {
  const { since } = clock
  const [now, tick] = useState(() => performance.now())
  useEffect(() => {
    if (since === null) return
    const id = setInterval(() => tick(performance.now()), 25)
    return () => clearInterval(id)
  }, [since])
  const tenths = Math.ceil(timeLeft(clock, now) / 100)
  return (
    <time
      aria-label={label}
      data-running={since !== null}
      className={tenths <= 100 ? 'low' : ''}
    >
      {String(Math.floor(tenths / 600)).padStart(2, '0')}:
      {String(Math.floor(tenths / 10) % 60).padStart(2, '0')}
      <small>.{tenths % 10}</small>
    </time>
  )
}
