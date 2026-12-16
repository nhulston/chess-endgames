import exercises from 'virtual:exercises'
import aliases from '../../library/aliases.json'
import groups from '../../library/categories.json'
import { Chess } from 'chess.js'
import type { Difficulty } from './position'
import type { Goal } from '../game/verification'

export type Exercise = {
  id: string
  title: string
  fen: string
  openingMove: string
  difficulty: Difficulty
  goal: Exclude<Goal, 'free'>
  seconds: number
}

export type Position = {
  fen: string
  goal: Goal
  id?: string
  category?: string
  practiceMate?: boolean
  title?: string
  difficulty?: Difficulty
  seconds?: number
  intro?: { fen: string; move: string }
}

const mateDrills = new Set(
  groups
    .filter((group) =>
      ['basic-checkmates', 'checkmate-patterns'].includes(group.id),
    )
    .flatMap((group) => group.positions),
)
const byId = new Map(exercises.map((exercise) => [exercise.id, exercise]))

function positionFor(
  { fen, openingMove, ...exercise }: Exercise,
  category?: string,
) {
  return {
    ...exercise,
    category,
    practiceMate: mateDrills.has(exercise.id),
    intro: { fen, move: openingMove },
    get fen() {
      return new Chess(fen).move(openingMove).after
    },
  }
}

const legacyIds = new Map(Object.entries(aliases))

export function canonicalId(id: string) {
  return legacyIds.get(id) ?? id
}

const primary = new Map<string, ReturnType<typeof positionFor>>()
export const categories = groups.map(({ id, name, positions }) => ({
  id,
  name,
  items: positions.map((key) => {
    const position = positionFor(byId.get(key)!, id)
    if (!primary.has(key)) primary.set(key, position)
    return position
  }),
}))

for (const exercise of exercises) {
  if (!primary.has(exercise.id)) primary.set(exercise.id, positionFor(exercise))
}

export function findPosition(key: string, category?: string) {
  const id = canonicalId(key)
  return (
    categories.find((g) => g.id === category)?.items.find((p) => p.id === id) ??
    primary.get(id)
  )
}

export function positionHash({ id, category }: Position) {
  if (!id) return '#play'
  return (
    '#play/' +
    id +
    (category && category !== primary.get(id)?.category ? '/' + category : '')
  )
}

export function nextPosition({ id, category }: Position) {
  const group = categories.find((g) => g.id === category)
  if (!group) return
  const index = group.items.findIndex((p) => p.id === id)
  if (index >= 0) return group.items[index + 1]
}

const positions = [...primary.values()]
export function randomPosition(allowed: Difficulty[], current?: string) {
  const pool = positions.filter(
    (p) => p.id !== current && allowed.includes(p.difficulty),
  )
  return pool[Math.floor(Math.random() * pool.length)]
}
