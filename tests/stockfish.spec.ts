import { test, expect } from '@playwright/test'
import { MoveSearch } from '../src/engine/stockfish'
import { info, search } from './support/stockfish'

function defenses(root: MoveSearch, best: string) {
  return root.candidates(best, { includeLost: true }).map((c) => c.move)
}

test('weights close alternatives and rejects losses over 20 centipawns for either side', () => {
  for (const cp of [-500, 0, 300]) {
    const root = search({
      e7e5: cp,
      c7c5: cp - 10,
      e7e6: cp - 20,
      c7c6: cp - 21,
      a7a6: cp - 600,
    })
    const draws = Array.from({ length: 1000 }, (_, i) =>
      root.choose('e7e5', () => i / 1000),
    )
    expect([...new Set(draws)]).toEqual(['e7e5', 'c7c5', 'e7e6'])
    expect(draws.filter((m) => m === 'e7e5').length).toBeGreaterThan(600)
  }
})

test('uses only the latest matching depth and exact scores', () => {
  const root = search({ e7e5: 0, c7c5: 0 })
  expect(root.choose('e7e5', () => 0.75)).toBe('c7c5')
  search(
    { e7e5: 0, c7c5: 'cp 0 upperbound', c7c6: 'cp 0 lowerbound' },
    13,
    root,
  )
  root.observe(info('e7e6', 0, 12, 4))
  root.observe(info('a7a6', 'mate -2', 13, 5))
  expect(root.choose('e7e5', () => 0.99)).toBe('e7e5')
})

test('respects bestmove for mate, shallow, missing, or conflicting analysis', () => {
  const root = new MoveSearch()
  expect(root.choose('e7e5')).toBe('e7e5')
  for (const score of [
    'mate 3',
    'mate -5',
    'cp 12 upperbound',
    'cp 12 lowerbound',
  ]) {
    search({ e7e5: score, c7c5: 12 }, 12, root)
    expect(root.choose('e7e5', () => 0.99)).toBe('e7e5')
  }
  for (const depth of [4, 12]) {
    search({ e7e5: 10, c7c5: 10 }, depth, root)
    expect(root.choose('c7c6', () => 0)).toBe('c7c6')
    if (depth === 4) expect(root.choose('e7e5', () => 0.99)).toBe('e7e5')
  }
})

test('reply analysis retains forced wins and losses without dropping other replies', () => {
  const root = search({ e4e5: 'mate 11', d6e6: 610 }, 12, new MoveSearch(7))
  root.observe(info('d6c6', 0, 12, 6))
  root.observe(info('d6c7', 'mate -3', 12, 7))
  expect(root.scores().map((s) => s.cp)).toEqual([10000, 610, 0, -10000])
})

test('only practical defense compares clearly lost lines beyond the normal cutoff', () => {
  for (const cp of [-349, -350, -6500]) {
    const root = search({ f7g7: cp, f7e8: -8200, f7g8: 'mate -9' })
    expect(defenses(root, 'f7g7')).toEqual(
      cp <= -350 ? ['f7g7', 'f7e8'] : ['f7g7'],
    )
    expect(root.choose('f7g7', () => 0.99)).toBe('f7g7')
    search({ f7g7: 'mate -15', f7e8: 'mate -11' }, 12, root)
    expect(defenses(root, 'f7g7')).toEqual([])
  }
})

test('the fortress prefers a queen regardless of promotion ranking', () => {
  for (const lines of [
    { h2h1q: 0, h2h1r: 0, h2h1b: 0, h2h1n: 0 },
    { h2h1r: 0, h2h1n: 0, h2h1b: 0, h2h1q: 0 },
  ]) {
    const root = search(lines)
    const best = Object.keys(lines)[0]
    expect(root.choose(best)).toBe('h2h1q')
    expect(defenses(root, best)).toEqual(['h2h1q'])
  }
})

test('compare promotion pieces only for the same move and within the score margin', () => {
  const root = search({ b7a8r: 20, b7b8q: 10, b7a8q: 0 })
  expect(root.candidates('b7a8r').map((c) => c.move)).toEqual([
    'b7b8q',
    'b7a8q',
  ])
})

test('preserve a superior or forced underpromotion', () => {
  for (const [piece, score, queen] of [
    ['r', 'cp 500', 'cp 0'],
    ['b', 'cp 0', 'cp -450'],
    ['n', 'mate 2', 'cp 900'],
    ['n', 'cp -400', 'cp -700'],
  ]) {
    const best = 'h2h1' + piece
    const root = search({ [best]: score, h2h1q: queen })
    expect(root.choose(best)).toBe(best)
    expect(defenses(root, best)).not.toContain('h2h1q')
  }
})

test('missing queen scores never introduce a random underpromotion', () => {
  const root = search({ b8c8: 0, h2h1r: 0 })
  expect(root.choose('b8c8', () => 0.99)).toBe('b8c8')
  root.observe(info('h2h1n', 0, 13))
  expect(root.choose('h2h1n')).toBe('h2h1n')
})
