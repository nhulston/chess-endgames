import type { Position } from '.'

export const minSeconds = 1
export const maxSeconds = 180

export function validSeconds(seconds: number) {
  return (
    Number.isInteger(seconds) && seconds >= minSeconds && seconds <= maxSeconds
  )
}

function key(position: Position) {
  return 'endrush.seconds.' + (position.id ?? position.fen)
}

export function defaultSeconds(position: Position) {
  return position.seconds ?? 40
}

export function savedSeconds(position: Position) {
  try {
    const seconds = Number(localStorage.getItem(key(position)))
    if (validSeconds(seconds)) return seconds
  } catch {
    // Storage may be blocked.
  }
  return defaultSeconds(position)
}

export function saveSeconds(position: Position, seconds: number) {
  try {
    if (seconds === defaultSeconds(position))
      localStorage.removeItem(key(position))
    else localStorage.setItem(key(position), String(seconds))
  } catch {
    // The slider still works for this session.
  }
}
