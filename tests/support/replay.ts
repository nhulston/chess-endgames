import { Chess } from 'chess.js'

export function replay(moves: string, fen?: string) {
  const board = new Chess(fen)
  const san = moves.replace(/\d+\.+/g, ' ')
  for (const move of san.match(/\S+/g) ?? []) board.move(move)
  return board
}
