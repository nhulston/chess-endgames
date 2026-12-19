import { Chess, type Move } from 'chess.js'

// Keep side to move, castling and en passant rights, but ignore both clocks.
function key(fen: string) {
  return fen.split(' ', 4).join(' ')
}

export function repetitionHistory(moves: readonly Move[]) {
  const counts = new Map<string, number>()
  let twice = false
  function visit(fen: string) {
    const position = key(fen)
    const count = (counts.get(position) ?? 0) + 1
    counts.set(position, count)
    if (count >= 2) twice = true
  }
  if (moves.length) visit(moves[0].before)
  for (const move of moves) visit(move.after)

  return (fen: string) => {
    const visits = counts.get(key(fen)) ?? 0
    if (visits >= 2) return 'threefold'
    if (
      twice &&
      new Chess(fen)
        .moves({ verbose: true })
        .some((reply) => (counts.get(key(reply.after)) ?? 0) >= 2)
    )
      return 'allows'
    return visits ? 'revisit' : 'fresh'
  }
}

export type Repetition = ReturnType<typeof repetitionHistory>

export function avoidRepetition<T extends { fen: string }>(
  candidates: T[],
  history: Repetition,
  losing: boolean,
  discourage: (candidate: T) => void,
) {
  const risks = candidates.map((candidate) => history(candidate.fen))
  // A guaranteed draw saves an otherwise lost game.
  if (losing && risks.includes('threefold'))
    return candidates.filter((_, i) => risks[i] === 'threefold')
  candidates.forEach((candidate, i) => {
    if (risks[i] === 'revisit') discourage(candidate)
  })
  const safe = candidates.filter(
    (_, i) => risks[i] === 'fresh' || risks[i] === 'revisit',
  )
  if (safe.length) return safe
  const playable = candidates.filter((_, i) => risks[i] === 'allows')
  return playable.length ? playable : candidates
}
