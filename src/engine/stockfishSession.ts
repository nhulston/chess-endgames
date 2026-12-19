import {
  MoveSearch,
  multiPv,
  readScore,
  type Line,
  type Score,
} from './stockfish'

type MoveResult = { best: string; search: MoveSearch; score?: number }

type Search = {
  position: string
  count: number
  command: string
  info: (message: string) => void
  finish: (move?: string) => void
}

export type SessionEvents = {
  ready?: () => void
  error?: () => void
}

export function createSession(worker: Worker, events: SessionEvents = {}) {
  let ready = false
  let closed = false
  let count = 1
  let current: Search | undefined
  let pending: Search | undefined
  let stopping = false

  function start() {
    if (!ready || current || !pending || closed) return
    current = pending
    pending = undefined
    if (current.count !== count) {
      count = current.count
      worker.postMessage('setoption name MultiPV value ' + count)
    }
    worker.postMessage(current.position)
    worker.postMessage(current.command)
  }

  // UCI has no request IDs. Drain the stopped search through bestmove before
  // sending the next position, even if the user has already moved again.
  function cancel() {
    pending?.finish()
    pending = undefined
    if (!current || stopping) return
    stopping = true
    current.finish()
    worker.postMessage('stop')
  }

  function run(request: Search) {
    if (closed) return request.finish()
    cancel()
    pending = request
    start()
  }

  function destroy() {
    if (closed) return
    closed = true
    worker.terminate()
    if (!stopping) current?.finish()
    pending?.finish()
    current = pending = undefined
  }

  worker.onerror = () => {
    if (closed) return
    destroy()
    events.error?.()
  }
  worker.onmessage = ({ data }: MessageEvent<string>) => {
    if (closed) return
    if (data === 'uciok') return worker.postMessage('isready')
    if (data === 'readyok' && !ready) {
      ready = true
      events.ready?.()
      start()
      return
    }
    if (!current) return
    if (data.startsWith('info ') && !stopping) current.info(data)
    if (data.startsWith('bestmove ')) {
      const finished = current
      current = undefined
      if (!stopping) finished.finish(data.split(' ')[1])
      stopping = false
      start()
    }
  }
  worker.postMessage('uci')

  function findMove(position: string, mode: 'normal' | 'review' = 'normal') {
    const review = mode === 'review'
    const search = new MoveSearch()
    return new Promise<MoveResult | undefined>((resolve) => {
      run({
        position,
        count: review ? 1 : multiPv,
        command: review ? 'go movetime 1000' : 'go movetime 250',
        info: (data) => search.observe(data),
        finish: (best) =>
          resolve(
            best
              ? { best, search, score: search.playerScore(best) }
              : undefined,
          ),
      })
    })
  }

  function replies(position: string, moves: string[]) {
    const search = new MoveSearch(moves.length)
    let completed: Line[] = []
    return new Promise<Line[]>((resolve) => {
      run({
        position,
        count: Math.max(multiPv, moves.length),
        command: 'go movetime 35 searchmoves ' + moves.join(' '),
        info(data) {
          search.observe(data)
          const lines = search.scores()
          if (lines.length === moves.length && lines[0].depth >= 5)
            completed = lines
        },
        finish: (best) => resolve(best ? completed : []),
      })
    })
  }

  function variations(
    position: string,
    count: number,
    update: (lines: Line[]) => void,
  ) {
    const search = new MoveSearch(count)
    run({
      position,
      count,
      command: 'go movetime 5000',
      info(data) {
        search.observe(data)
        const lines = search.scores()
        if (lines.length === count && data.includes(' pv ')) update(lines)
      },
      finish() {},
    })
  }

  function analyze(
    position: string,
    update: (score?: Score, move?: string) => void,
    moves?: string[],
  ) {
    run({
      position,
      count: 1,
      command: moves
        ? 'go infinite searchmoves ' + moves.join(' ')
        : 'go infinite',
      info(data) {
        const score = readScore(data)
        const move = data.match(/ pv (\S+)/)?.[1]
        if (score || move) update(score, move)
      },
      finish(best) {
        if (best) update(undefined, best)
      },
    })
  }

  return { findMove, replies, variations, analyze, cancel, destroy }
}
