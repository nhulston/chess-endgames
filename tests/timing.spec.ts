import { expect, test } from '@playwright/test'
import { replyDelay, type Timing } from '../src/engine/timing'
import { predictions } from './support/analysis'

const played = { lan: 'e2e4', to: 'e4' } as const
const previous = { chosen: 'b8c6', lines: [], pressure: 0.25 }
function delay(options: Partial<Timing> = {}, move = 'e7e5', random = 0.5) {
  return replyDelay(move, { played, forced: false, ...options }, () => random)
}

const anticipated = { ...previous, continuation: ['e2e4', 'e7e5'] }
const surprise = { ...previous, forecast: predictions({ e2e4: 0.01 }) }

test('forced moves, obvious recaptures and anticipated lines are faster', () => {
  const expected = delay({ previous: anticipated })
  const capture = delay(
    { played: { lan: 'f3e4', to: 'e4', captured: 'p' } },
    'd5e4',
  )
  expect(delay({ forced: true })).toBeLessThan(capture)
  expect(capture).toBeLessThan(expected)
  expect(expected).toBeLessThan(delay())
  expect(delay({ previous: anticipated }, 'c7c5')).toBe(delay())
})

test('unlikely replies and surprising player moves take longer', () => {
  const reply = (e7e5: number) => ({ predictions: predictions({ e7e5 }) })
  expect(delay(reply(0.85))).toBeLessThan(delay())
  expect(delay(reply(0.05))).toBeGreaterThan(delay())
  expect(delay({ previous: surprise })).toBeGreaterThan(delay())
  expect(delay({ ...reply(0), previous: surprise }, 'e7e5', 1)).toBe(2400)
})

test('timing is varied, skewed and never below a tenth', () => {
  const fast = delay({}, 'e7e5', 0)
  const slow = delay({}, 'e7e5', 1)
  expect(fast).toBeLessThan(delay())
  expect(delay() - fast).toBeLessThan(slow - delay())
  expect(delay({ forced: true }, 'e7e5', 0)).toBeGreaterThanOrEqual(100)
})
