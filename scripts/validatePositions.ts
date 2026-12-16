import { readdirSync, readFileSync } from 'node:fs'
import { Chess } from 'chess.js'
import { difficulties, positionError } from '../src/positions/position'
import type { Exercise } from '../src/positions'

export function validatePositions() {
  const directory = 'src/positions'
  const ids = new Set<string>()
  const library: Exercise[] = []
  for (const file of readdirSync(directory).filter((f) =>
    f.endsWith('.json'),
  )) {
    const entries = JSON.parse(readFileSync(directory + '/' + file, 'utf8'))
    if (!Array.isArray(entries) || !entries.length)
      throw Error(file + ' must contain an array of exercises')
    entries.forEach((entry, index) => {
      try {
        validateExercise(entry, ids)
        library.push(entry)
      } catch (error) {
        throw Error(
          `${file} exercise ${index + 1} (${entry?.id ?? 'missing ID'}): ${error}`,
        )
      }
    })
  }
  if (!ids.size) throw Error('No exercises found')
  return library
}

export function validateExercise(
  { id, title, difficulty, goal, times, fen, openingMove }: Exercise,
  ids: Set<string>,
) {
  if (typeof id !== 'string' || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id))
    throw Error('Invalid ID')
  if (ids.has(id)) throw Error('Duplicate ID')
  if (typeof title !== 'string' || !title.trim()) throw Error('Missing title')
  if (goal !== 'win' && goal !== 'draw') throw Error('Invalid goal')
  if (!difficulties.includes(difficulty)) throw Error('Invalid difficulty')
  const { medium, hard, extreme } = times ?? {}
  if (
    ![medium, hard, extreme].every(Number.isSafeInteger) ||
    !(medium > hard && hard > extreme && extreme > 0)
  )
    throw Error('Expected whole seconds with medium > hard > extreme > 0')
  if (typeof fen !== 'string') throw Error('Missing FEN')
  const problem = positionError(fen)
  if (problem) throw Error(problem)
  const game = new Chess(fen)
  if (game.isGameOver()) throw Error('Starting position is already over')
  if (
    typeof openingMove !== 'string' ||
    game.move(openingMove).lan !== openingMove
  )
    throw Error('Expected a legal UCI opening move')
  if (game.isGameOver()) throw Error('Opening move ends the game')
  ids.add(id)
}
