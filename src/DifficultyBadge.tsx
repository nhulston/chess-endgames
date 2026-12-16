import { difficulties, type Difficulty } from './position'

export function DifficultyBadge({ difficulty }: { difficulty: Difficulty }) {
  const level = difficulties.indexOf(difficulty)
  return (
    <span className="difficulty" data-level={difficulty}>
      <svg viewBox="0 0 15 14" aria-hidden="true">
        {difficulties.map((name, i) => (
          <rect
            key={name}
            x={i * 4}
            y={10 - i * 3}
            width="3"
            height={4 + i * 3}
            rx="0.8"
            fill="currentColor"
            opacity={i <= level ? 1 : 0.22}
          />
        ))}
      </svg>
      {difficulty}
    </span>
  )
}
