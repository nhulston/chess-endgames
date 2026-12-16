import { useEffect, useState } from 'react'
import { canonicalId } from '.'

const key = 'endrush.completed'

function readProgress(): Set<string> {
  try {
    const ids = JSON.parse(localStorage.getItem(key) ?? '[]')
    if (Array.isArray(ids))
      return new Set(
        ids.filter((id) => typeof id === 'string').map(canonicalId),
      )
  } catch {
    // Storage may be unavailable or contain invalid data.
  }
  return new Set()
}

export function useProgress() {
  const [completed, setCompleted] = useState(readProgress)

  useEffect(() => {
    function sync(event: StorageEvent) {
      if (event.key === key || event.key === null) setCompleted(readProgress())
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [])

  function save(ids: Set<string>) {
    setCompleted(ids)
    try {
      if (ids.size) localStorage.setItem(key, JSON.stringify([...ids]))
      else localStorage.removeItem(key)
    } catch {
      // Keep progress for this session when storage is blocked.
    }
  }

  function setComplete(id: string, checked: boolean) {
    if (completed.has(id) === checked) return
    const next = new Set(completed)
    if (checked) next.add(id)
    else next.delete(id)
    save(next)
  }

  return { completed, setComplete, reset: () => save(new Set()) }
}

export type Progress = ReturnType<typeof useProgress>
