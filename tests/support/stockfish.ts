import { MoveSearch } from '../../src/engine/stockfish'
import {
  createSession,
  type SessionEvents,
} from '../../src/engine/stockfishSession'

type Score = number | string

export function info(pv: string, score: Score, depth = 12, rank = 1) {
  const value = typeof score === 'number' ? 'cp ' + score : score
  return `info depth ${depth} multipv ${rank} score ${value} nodes 81144 time 220 pv ${pv}`
}

// Object order determines MultiPV rank. A new batch can update an existing search.
export function search(
  lines: Record<string, Score>,
  depth = 12,
  target = new MoveSearch(),
) {
  Object.entries(lines).forEach(([pv, score], i) =>
    target.observe(info(pv, score, depth, i + 1)),
  )
  return target
}

export function scriptedSession(events?: SessionEvents) {
  const commands: string[] = []
  const worker = {
    postMessage: (command: string) => void commands.push(command),
    terminate: () => void commands.push('terminate'),
  } as Worker
  const send = (data: string) =>
    worker.onmessage!(new MessageEvent('message', { data }))
  return {
    session: createSession(worker, events),
    worker,
    commands,
    send,
    ready() {
      send('uciok')
      send('readyok')
    },
  }
}
