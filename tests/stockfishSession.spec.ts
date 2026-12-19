import { expect, test } from '@playwright/test'
import { createSession } from '../src/engine/stockfishSession'

function scriptedWorker() {
  const commands: string[] = []
  const worker = {
    postMessage: (command: string) => commands.push(command),
    terminate: () => commands.push('terminate'),
  } as Worker
  const send = (data: string) =>
    worker.onmessage!(new MessageEvent('message', { data }))
  return {
    worker,
    commands,
    send,
    ready() {
      send('uciok')
      send('readyok')
    },
  }
}

test('only the latest analysis runs, and late results from stopped searches are ignored', () => {
  const { worker, commands, send, ready } = scriptedWorker()
  const session = createSession(worker)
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
  const { worker, commands, send, ready } = scriptedWorker()
  const session = createSession(worker)
  ready()
  const root = session.findMove('root')
  send('info depth 10 multipv 1 score cp -30 pv e7e5')
  send('bestmove e7e5')
  expect((await root)?.score).toBe(30)
  const review = session.findMove('review', 'review')
  send('info depth 15 multipv 1 score mate 3 pv d7d5')
  send('bestmove d7d5')
  expect((await review)?.score).toBe(-Infinity)
  const moves = ['a2a4', 'b2b4', 'c2c4', 'd2d4', 'e2e4', 'f2f4']
  const replies = session.replies('child', moves)
  moves.forEach((move, i) =>
    send(`info depth 7 multipv ${i + 1} score cp ${i} pv ${move}`),
  )
  send('info depth 8 multipv 1 score cp 99 pv a2a4')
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
  const { worker, commands, ready } = scriptedWorker()
  let errors = 0
  const session = createSession(worker, { error: () => errors++ })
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
  const { worker, commands, send, ready } = scriptedWorker()
  const session = createSession(worker)
  ready()
  const batches: string[][] = []
  session.variations('position startpos', 2, (lines) =>
    batches.push(lines.map((l) => l.pv.join(' ') + ' ' + (l.mateIn ?? l.cp))),
  )
  expect(commands).toContain('setoption name MultiPV value 2')
  send('info depth 3 multipv 1 score cp 12 pv d2d4')
  send('info depth 2 multipv 2 score cp 5 pv e2e4')
  expect(batches).toEqual([])
  send('info depth 4 multipv 1 score mate 3 pv d2d4 d7d5')
  send('info depth 4 multipv 2 score cp 12 pv e2e4')
  expect(batches).toEqual([['d2d4 d7d5 3', 'e2e4 12']])
  session.destroy()
})
