import type { Progress } from './progress'

export function Completed({
  id,
  title,
  progress,
}: {
  id: string
  title?: string
  progress: Progress
}) {
  const checked = progress.completed.has(id)
  return (
    <label
      className="completed"
      title={checked ? 'Mark incomplete' : 'Mark completed'}
    >
      <input
        type="checkbox"
        aria-label={`${title ?? 'Position'} completed`}
        checked={checked}
        onChange={(event) => progress.setComplete(id, event.target.checked)}
      />
      <span>Completed</span>
    </label>
  )
}
