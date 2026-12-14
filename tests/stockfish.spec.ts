import { test, expect } from '@playwright/test'
import { MoveSearch } from '../src/stockfish'

function line(rank: number, move: string, score: string, depth = 12) {
  return `info depth ${depth} seldepth 22 multipv ${rank} score ${score} nodes 81144 time 220 pv ${move} g1f3`
}

test('weights close alternatives and rejects losses over 20 centipawns for either side', () => {
  for (const cp of [-500, 0, 300]) {
    const search = new MoveSearch()
    search.observe(line(1, 'e7e5', `cp ${cp}`))
    search.observe(line(2, 'c7c5', `cp ${cp - 10}`))
    search.observe(line(3, 'e7e6', `cp ${cp - 20}`))
    search.observe(line(4, 'c7c6', `cp ${cp - 21}`))
    search.observe(line(5, 'a7a6', `cp ${cp - 600}`))
    const draws = Array.from({ length: 1000 }, (_, i) =>
      search.choose('e7e5', () => i / 1000),
    )
    expect([...new Set(draws)]).toEqual(['e7e5', 'c7c5', 'e7e6'])
    expect(draws.filter((m) => m === 'e7e5').length).toBeGreaterThan(600)
  }
})

test('uses only the latest matching depth and exact scores', () => {
  const search = new MoveSearch()
  search.observe(line(1, 'e7e5', 'cp 0'))
  search.observe(line(2, 'c7c5', 'cp 0'))
  expect(search.choose('e7e5', () => 0.75)).toBe('c7c5')
  search.observe(line(1, 'e7e5', 'cp 0', 13))
  search.observe(line(2, 'c7c5', 'cp 0 upperbound', 13))
  search.observe(line(3, 'c7c6', 'cp 0 lowerbound', 13))
  search.observe(line(4, 'e7e6', 'cp 0', 12))
  search.observe(line(5, 'a7a6', 'mate -2', 13))
  expect(search.choose('e7e5', () => 0.99)).toBe('e7e5')
})

test('respects bestmove for mate, shallow, missing, or conflicting analysis', () => {
  const search = new MoveSearch()
  expect(search.choose('e7e5')).toBe('e7e5')
  for (const score of [
    'mate 3',
    'mate -5',
    'cp 12 upperbound',
    'cp 12 lowerbound',
  ]) {
    search.observe(line(1, 'e7e5', score))
    search.observe(line(2, 'c7c5', 'cp 12'))
    expect(search.choose('e7e5', () => 0.99)).toBe('e7e5')
  }
  for (const depth of [4, 12]) {
    search.observe(line(1, 'e7e5', 'cp 10', depth))
    search.observe(line(2, 'c7c5', 'cp 10', depth))
    expect(search.choose('c7c6', () => 0)).toBe('c7c6')
    if (depth === 4) expect(search.choose('e7e5', () => 0.99)).toBe('e7e5')
  }
})
