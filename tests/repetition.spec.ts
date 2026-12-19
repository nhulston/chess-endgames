import { test, expect } from '@playwright/test'
import { avoidRepetition, repetitionHistory } from '../src/engine/repetition'
import { replay } from './support/replay'

function position(moves: string, fen?: string) {
  const board = replay(moves, fen)
  const history = repetitionHistory(board.history({ verbose: true }))
  const candidates = board
    .moves({ verbose: true })
    .map(({ after: fen, san }) => ({ fen, san, weight: 1 }))
  return { board, history, candidates }
}

test('the pawn ending avoids letting Ke6 claim a third occurrence', () => {
  const { board, history } = position(
    'Ke4 Ke6 Kd4 Kd6 Ke4 Ke6 Kf4 Kf6',
    '8/8/3k4/8/3K4/4P3/8/8 w - - 0 1',
  )
  expect(history(board.move('Ke4').after)).toBe('allows')
  board.move('Ke6')
  expect(board.isThreefoldRepetition()).toBe(true)
})

test('avoid threefold including the starting board unless it saves the game', () => {
  const { history, candidates } = position('Nf3 Nf6 Ng1 Ng8 Nf3 Nf6 Ng1')
  const repeat = candidates.filter((c) => c.san === 'Ng8')
  expect(history(repeat[0].fen)).toBe('threefold')
  const choose = (moves: typeof candidates, losing = false) =>
    avoidRepetition(moves, history, losing, () => {})
  expect(choose(candidates)).not.toContainEqual(repeat[0])
  expect(choose(repeat)).toEqual(repeat)
  expect(choose(candidates, true)).toEqual(repeat)
})

test('revisits get a soft penalty that disappears after undo', () => {
  const { board, history, candidates } = position('Nf3 Nf6 Ng1')
  const preferred = avoidRepetition(candidates, history, false, (c) => {
    c.weight *= 0.65
  })
  expect(preferred).toHaveLength(candidates.length)
  expect(preferred.filter((c) => c.weight < 1).map((c) => c.san)).toEqual([
    'Ng8',
  ])
  const fen = board.fen()
  board.undo()
  expect(repetitionHistory(board.history({ verbose: true }))(fen)).toBe('fresh')
})
