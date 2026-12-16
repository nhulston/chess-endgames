import { useEffect, useState } from 'react'
import { useProgress } from './positions/progress'
import { Home } from './positions/Home'
import {
  findPosition,
  positionHash,
  randomPosition,
  type Position,
} from './positions'
import { savedPreferences } from './settings/preferences'
import { savedRating } from './settings/rating'
import { SettingsDialog } from './settings/SettingsDialog'
import { Trainer } from './trainer/Trainer'

function currentPosition(): Position | null {
  if (location.hash === '#play') return history.state
  const match = /^#play\/([^/]+)(?:\/([^/]+))?$/.exec(location.hash)
  return match ? (findPosition(match[1], match[2]) ?? null) : null
}

export function App() {
  const [position, setPosition] = useState(currentPosition)
  const progress = useProgress()
  const [pages, setPages] = useState<Record<string, number>>({})
  const [preferences, setPreferences] = useState(savedPreferences)
  const [editing, edit] = useState<'setup' | 'settings' | null>(() =>
    savedRating() ? null : 'setup',
  )
  const openSettings = () => edit('settings')
  useEffect(() => {
    function navigate() {
      setPosition(currentPosition())
      if (location.hash.startsWith('#play')) window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', navigate)
    return () => window.removeEventListener('hashchange', navigate)
  }, [])
  function play(next: Position | null) {
    const url = next ? positionHash(next) : location.pathname + location.search
    const state = next?.id ? null : next
    if (next && (next.id || !position)) history.pushState(state, '', url)
    else history.replaceState(state, '', url)
    setPosition(next)
    window.scrollTo(0, 0)
  }
  function shuffle() {
    play(randomPosition(preferences.shuffle, position?.id))
  }
  return (
    <>
      {position && editing !== 'setup' ? (
        <Trainer
          preferences={preferences}
          settings={openSettings}
          position={position}
          play={play}
          progress={progress}
          shuffle={shuffle}
          home={() => play(null)}
        />
      ) : (
        <Home
          play={play}
          progress={progress}
          shuffle={shuffle}
          settings={openSettings}
          showObjective={preferences.showObjective}
          pages={pages}
          changePage={(category, page) =>
            setPages({ ...pages, [category]: page })
          }
        />
      )}
      {editing && (
        <SettingsDialog
          resetProgress={progress.completed.size ? progress.reset : undefined}
          close={() => {
            setPreferences(savedPreferences())
            edit(null)
          }}
        />
      )}
    </>
  )
}
