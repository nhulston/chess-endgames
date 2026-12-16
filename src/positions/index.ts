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
  times: { medium: number; hard: number; extreme: number }
}

export type Position = {
  fen: string
  goal: Goal
  id?: string
  title?: string
  difficulty?: Difficulty
  times?: Exercise['times']
  intro?: { fen: string; move: string }
}

const files = import.meta.glob<Exercise[]>('./*.json', {
  eager: true,
  import: 'default',
})

export const positions = Object.keys(files)
  .sort()
  .flatMap((file) => {
    const category = file
      .replace(/^\.\/(?:\d+-)?/, '')
      .replace(/\.json$/, '')
      .replaceAll('-', ' ')
      .replace(/^./, (c) => c.toUpperCase())
    return files[file].map(({ fen, openingMove, ...exercise }) => ({
      ...exercise,
      category,
      intro: { fen, move: openingMove },
      get fen() {
        return new Chess(fen).move(openingMove).after
      },
    }))
  })

export function nextPosition(id: string) {
  const index = positions.findIndex((p) => p.id === id)
  if (index < 0) return
  const next = positions[index + 1]
  if (next?.category === positions[index].category) return next
}

export function randomPosition(allowed: Difficulty[], current?: string) {
  const pool = positions.filter(
    (p) => p.id !== current && allowed.includes(p.difficulty),
  )
  return pool[Math.floor(Math.random() * pool.length)]
}
