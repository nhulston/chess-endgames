import { expect, test } from '@playwright/test'
import { replyDelay } from '../src/engine/timing'

const played = { lan: 'e2e4', to: 'e4' } as const
const context = { played, forced: false }
const previous = { chosen: 'b8c6', lines: [], pressure: 0.25 }
const typical = () => 0.5

test('forced moves, obvious recaptures and anticipated lines are faster', () => {
  const normal = replyDelay('e7e5', context, typical)
  const forced = replyDelay('e7e5', { ...context, forced: true }, typical)
  const capture = replyDelay(
    'd5e4',
    {
      ...context,
      played: { lan: 'f3e4', to: 'e4', captured: 'p' },
    },
    typical,
  )
  const anticipated = {
    ...context,
    previous: { ...previous, continuation: ['e2e4', 'e7e5'] },
  }
  expect(forced).toBeLessThan(capture)
  expect(capture).toBeLessThan(replyDelay('e7e5', anticipated, typical))
  expect(replyDelay('e7e5', anticipated, typical)).toBeLessThan(normal)
  expect(replyDelay('c7c5', anticipated, typical)).toBe(normal)
})

test('unlikely replies and surprising player moves take longer', () => {
  const normal = replyDelay('e7e5', context, typical)
  const predict = (probability: number) =>
    replyDelay(
      'e7e5',
      {
        ...context,
        predictions: [{ lan: 'e7e5', san: 'e5', probability }],
      },
      typical,
    )
  expect(predict(0.85)).toBeLessThan(normal)
  expect(predict(0.05)).toBeGreaterThan(normal)
  const surprise = {
    ...previous,
    forecast: [{ lan: 'e2e4', san: 'e4', probability: 0.01 }],
  }
  expect(
    replyDelay('e7e5', { ...context, previous: surprise }, typical),
  ).toBeGreaterThan(normal)
  expect(
    replyDelay(
      'e7e5',
      {
        ...context,
        previous: surprise,
        predictions: [{ lan: 'e7e5', san: 'e5', probability: 0 }],
      },
      () => 1,
    ),
  ).toBe(2400)
})

test('timing is varied, skewed and never below a tenth', () => {
  const sample = (r: number) => replyDelay('e7e5', context, () => r)
  expect(sample(0)).toBeLessThan(sample(0.5))
  expect(sample(0.5) - sample(0)).toBeLessThan(sample(1) - sample(0.5))
  expect(
    replyDelay('e7e5', { ...context, forced: true }, () => 0),
  ).toBeGreaterThanOrEqual(100)
})
