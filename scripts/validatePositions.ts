import { readdirSync, readFileSync } from 'node:fs'
import { Chess } from 'chess.js'
import { difficulties, positionError } from '../src/positions/position'
import type { Exercise } from '../src/positions'

const slug = /^[a-z0-9]+(-[a-z0-9]+)*$/

export function validatePositions() {
  const directory = 'library/positions'
  const ids = new Set<string>()
  const diagrams = new Map<string, string>()
  const library: Exercise[] = []
  for (const file of readdirSync(directory).filter((f) =>
    f.endsWith('.json'),
  )) {
    try {
      const entry = JSON.parse(readFileSync(directory + '/' + file, 'utf8'))
      const diagram = validateExercise(entry, ids)
      if (diagrams.has(diagram))
        throw Error('Duplicate playable position: ' + diagrams.get(diagram))
      diagrams.set(diagram, entry.id)
      if (file !== entry.id + '.json') throw Error('Filename must match ID')
      library.push(entry)
    } catch (error) {
      throw Error(file + ': ' + error)
    }
  }
  if (!ids.size) throw Error('No exercises found')
  const categories = JSON.parse(readFileSync('library/categories.json', 'utf8'))
  validateCategories(categories, ids)
  const aliases: Record<string, string> = JSON.parse(
    readFileSync('library/aliases.json', 'utf8'),
  )
  for (const [alias, id] of Object.entries(aliases))
    if (!slug.test(alias) || ids.has(alias) || !ids.has(id))
      throw Error('Invalid alias: ' + alias)
  return library
}

export function validateCategories(
  categories: { id: string; name: string; positions: string[] }[],
  ids: Set<string>,
) {
  const seen = new Set<string>()
  for (const { id, name, positions } of categories) {
    if (typeof id !== 'string' || !slug.test(id) || seen.has(id))
      throw Error('Invalid or duplicate category ID: ' + id)
    seen.add(id)
    if (typeof name !== 'string' || !name.trim())
      throw Error('Missing category name: ' + id)
    if (
      !Array.isArray(positions) ||
      new Set(positions).size !== positions.length
    )
      throw Error('Invalid or duplicate positions in ' + id)
    for (const position of positions)
      if (!ids.has(position))
        throw Error('Unknown position in ' + id + ': ' + position)
  }
}

export function validateExercise(
  { id, title, difficulty, goal, times, fen, openingMove }: Exercise,
  ids: Set<string>,
) {
  if (typeof id !== 'string' || !slug.test(id)) throw Error('Invalid ID')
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
  return game.fen().split(' ').slice(0, 4).join(' ')
}
