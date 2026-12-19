import { expect, test } from '@playwright/test'
import { info, scriptedSession } from './support/stockfish'

test('only the latest analysis runs, and late results from stopped searches are ignored', () => {
  const { session, commands, send, ready } = scriptedSession()
  const moves: string[] = []
  const update = (_: unknown, move?: string) => {
    if (move) moves.push(move)
  }
  session.analyze('first', update)
  session.analyze('second', update)
  expect(commands).toEqual(['uci'])
  ready()
  expect(commands).toEqual(['uci', 'isready', 'second', 'go infinite'])
  send('info depth 10 score cp 25 pv e2e4')
  session.analyze('third', update)
  session.analyze('fourth', update)
  send('info depth 12 score cp 60 pv a2a3')
  expect(commands.slice(4)).toEqual(['stop'])
  send('bestmove a2a3')
  expect(commands.slice(5)).toEqual(['fourth', 'go infinite'])
  send('info depth 12 score mate 4 pv g1f3')
  session.destroy()
  send('bestmove a2a4')
  expect(moves).toEqual(['e2e4', 'g1f3'])
})

test('opponent, review and reply searches restore their own MultiPV settings', async () => {
  const { session, commands, send, ready } = scriptedSession()
  ready()
  const root = session.findMove('root')
  send(info('e7e5', -30, 10, 1))
  send('bestmove e7e5')
  expect((await root)?.score).toBe(30)
  const review = session.findMove('review', 'review')
  send(info('d7d5', 'mate 3', 15, 1))
  send('bestmove d7d5')
  expect((await review)?.score).toBe(-Infinity)
  const moves = ['a2a4', 'b2b4', 'c2c4', 'd2d4', 'e2e4', 'f2f4']
  const replies = session.replies('child', moves)
  moves.forEach((move, i) => send(info(move, i, 7, i + 1)))
  send(info('a2a4', 99, 8, 1))
  send('bestmove a2a4')
  expect((await replies).map((line) => line.depth)).toEqual(moves.map(() => 7))
  const next = session.findMove('next')
  expect(commands.filter((c) => c.startsWith('setoption'))).toEqual(
    [5, 1, 6, 5].map((n) => 'setoption name MultiPV value ' + n),
  )
  session.destroy()
  expect(await next).toBeUndefined()
})

test('worker failure settles pending work and closes the session once', async () => {
  let errors = 0
  const { session, worker, commands, ready } = scriptedSession({
    error: () => errors++,
  })
  ready()
  const replies = session.replies('child', ['a2a4', 'b2b4'])
  const next = session.findMove('next')
  worker.onerror!(new Event('error') as ErrorEvent)
  session.destroy()
  expect(await replies).toEqual([])
  expect(await next).toBeUndefined()
  expect(errors).toBe(1)
  expect(commands.filter((c) => c === 'terminate')).toHaveLength(1)
})

test('review publishes complete variations at a single depth and retains mate distances', () => {
  const { session, commands, send, ready } = scriptedSession()
  ready()
  const batches: string[][] = []
  session.variations('position startpos', 2, (lines) =>
    batches.push(lines.map((l) => l.pv.join(' ') + ' ' + (l.mateIn ?? l.cp))),
  )
  expect(commands).toContain('setoption name MultiPV value 2')
  send(info('d2d4', 12, 3, 1))
  send(info('e2e4', 5, 2, 2))
  expect(batches).toEqual([])
  send(info('d2d4 d7d5', 'mate 3', 4, 1))
  send(info('e2e4', 12, 4, 2))
  expect(batches).toEqual([['d2d4 d7d5 3', 'e2e4 12']])
  session.destroy()
})
