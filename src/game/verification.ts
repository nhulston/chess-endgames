import type { Chess, Color } from 'chess.js'
import type { Preferences } from '../settings/preferences'
import { winningScore } from '../engine/resistance'

export type Goal = 'free' | 'win' | 'draw'
type Outcome = 'win' | 'draw' | 'loss'
type GameReason =
  | 'checkmate'
  | 'timeout'
  | 'stalemate'
  | 'repetition'
  | 'fiftyMoves'
  | 'insufficientMaterial'

export type GameResult =
  | {
      outcome: Outcome
      challenge: 'passed' | 'failed' | null
      reason: GameReason
    }
  | {
      outcome: 'unfinished'
      challenge: 'passed'
      reason: 'drawTarget' | 'basicMate'
    }
  | {
      outcome: 'unfinished'
      challenge: 'failed'
      reason: 'losingPosition' | 'advantageLost'
    }
  | { outcome: 'unfinished'; challenge: null; reason: 'engineError' }

export const drawTarget = 20

export function drawProgress(fen: string) {
  return Math.min(drawTarget, Math.floor(Number(fen.split(' ')[4]) / 2))
}

function verdict(goal: Goal, outcome: Outcome, reason: GameReason): GameResult {
  const passed = outcome === 'win' || (goal === 'draw' && outcome === 'draw')
  return {
    outcome,
    challenge: goal === 'free' ? null : passed ? 'passed' : 'failed',
    reason,
  }
}

export function positionResult(
  chess: Chess,
  goal: Goal,
  player: string,
): GameResult | undefined {
  if (chess.isCheckmate())
    return verdict(goal, chess.turn() === player ? 'loss' : 'win', 'checkmate')
  if (chess.isStalemate()) return verdict(goal, 'draw', 'stalemate')
  if (chess.isThreefoldRepetition()) return verdict(goal, 'draw', 'repetition')
  if (chess.isDrawByFiftyMoves()) return verdict(goal, 'draw', 'fiftyMoves')
  if (materialDraw(chess)) return verdict(goal, 'draw', 'insufficientMaterial')
  if (goal !== 'draw') return
  const tookLastPiece =
    chess.turn() !== player &&
    chess
      .board()
      .flat()
      .every((p) => !p || p.color === player || p.type === 'k') &&
    chess.history({ verbose: true }).at(-1)?.captured
  if (
    tookLastPiece ||
    (drawProgress(chess.fen()) === drawTarget && chess.history().length)
  )
    return { outcome: 'unfinished', challenge: 'passed', reason: 'drawTarget' }
}

export function verifyEvaluation(
  chess: Chess,
  goal: Goal,
  score: number | undefined,
  {
    reviewing,
    remaining,
    mates,
  }: { reviewing: boolean; remaining: number; mates: Preferences['mates'] },
): GameResult | 'review' | undefined {
  if (goal === 'free') return
  if (score === undefined) return reviewing ? undefined : 'review'
  if (score >= winningScore)
    return verifyOutcome(chess, goal, 'win', remaining, mates)
  if (!reviewing) {
    if (score < (goal === 'win' ? 100 : -150)) return 'review'
    return
  }
  if (score < 30)
    return verifyOutcome(
      chess,
      goal,
      score < -150 ? 'loss' : 'draw',
      remaining,
      mates,
    )
}

export function verifyOutcome(
  chess: Chess,
  goal: Goal,
  outcome: Outcome,
  remaining: number,
  mates: Preferences['mates'],
): GameResult | undefined {
  if (goal === 'free') return
  if (outcome === 'win' && canAutoComplete(chess, remaining, mates))
    return { outcome: 'unfinished', challenge: 'passed', reason: 'basicMate' }
  if (outcome === 'loss')
    return {
      outcome: 'unfinished',
      challenge: 'failed',
      reason: 'losingPosition',
    }
  if (goal === 'win' && outcome === 'draw')
    return {
      outcome: 'unfinished',
      challenge: 'failed',
      reason: 'advantageLost',
    }
}

function nonKings(chess: Chess) {
  return chess
    .board()
    .flat()
    .filter((piece) => piece !== null)
    .filter((piece) => piece.type !== 'k')
}

function insufficient(
  chess: Chess,
  pieces: ReturnType<typeof nonKings>,
  color: Color,
) {
  const material = pieces.filter((piece) => piece.color === color)
  const knights = material.filter((piece) => piece.type === 'n').length
  const bishops = material.filter((piece) => piece.type === 'b')
  return (
    material.length === 0 ||
    (knights === material.length &&
      (knights === 1 || (knights === 2 && pieces.length === 2))) ||
    (bishops.length === material.length &&
      bishops.every(
        (piece) =>
          chess.squareColor(piece.square) ===
          chess.squareColor(bishops[0].square),
      ))
  )
}

function materialDraw(chess: Chess) {
  const pieces = nonKings(chess)
  return (
    insufficient(chess, pieces, 'w') &&
    insufficient(chess, pieces, 'b') &&
    !chess.moves().some((move) => move.endsWith('#'))
  )
}

export function timeoutVerdict(
  goal: Goal,
  chess: Chess,
  playerFlagged: boolean,
) {
  const opponent = chess.turn() === 'w' ? 'b' : 'w'
  if (insufficient(chess, nonKings(chess), opponent))
    return verdict(goal, 'draw', 'timeout')
  return verdict(goal, playerFlagged ? 'loss' : 'win', 'timeout')
}

function canAutoComplete(
  chess: Chess,
  remaining: number,
  mates: Preferences['mates'],
) {
  if (!mates.length) return false
  const pieces = chess.board().flat()
  if (pieces.some((p) => p?.color === chess.turn() && p.type !== 'k'))
    return false
  const replies = chess.moves({ verbose: true })
  const material = { q: 0, r: 0, n: 0, b: new Set<string>() }
  for (const piece of pieces) {
    if (!piece || piece.type === 'k' || piece.type === 'p') continue
    if (replies.some((move) => move.to === piece.square)) continue
    if (piece.type === 'b') material.b.add(chess.squareColor(piece.square)!)
    else material[piece.type]++
  }
  const matches = {
    qq: material.q >= 2,
    qr: material.q >= 1 && material.r >= 1,
    rr: material.r >= 2,
    q: material.q >= 1,
    r: material.r >= 1,
    bb: material.b.size === 2,
    bn: material.b.size >= 1 && material.n >= 1,
  }
  return mates.some(
    ({ id, seconds }) =>
      seconds > 0 && matches[id] && remaining >= seconds * 1000,
  )
}
