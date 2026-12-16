import { DifficultyBadge } from './DifficultyBadge'
import { timeLeft, type ClockReading } from './clocks'
import { EvaluationBar } from './EvaluationBar'
import { analysisUrl } from './lichess'
import { drawProgress, drawTarget } from './verification'
import { Home } from './Home'
import { Result, resultStatus } from './Result'
import { SettingsDialog } from './SettingsDialog'
import { positions, randomPosition, type Position } from './positions'
import { savedPreferences, type Preferences } from './preferences'
import { savedRating } from './maiaClient'
import { MaiaPanel } from './MaiaPanel'
import { PositionDialog } from './PositionDialog'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ArrowLeft,
  ExternalLink,
  Bot,
  UserRound,
  Settings,
  ArrowDownUp,
  Shuffle,
  RotateCcw,
  Undo2,
  Timer,
  ListOrdered,
  X,
  NotebookPen,
  Infinity as Unlimited,
} from 'lucide-react'
import '@fontsource-variable/inter/index.css'
import '@lichess-org/chessground/assets/chessground.base.css'
import '@lichess-org/chessground/assets/chessground.brown.css'
import '@lichess-org/chessground/assets/chessground.cburnett.css'
import './style.css'
import { createGame, type Snapshot } from './game'

function Clock({ clock, label }: { clock: ClockReading; label: string }) {
  const { since } = clock
  const [now, tick] = useState(() => performance.now())
  useEffect(() => {
    if (since === null) return
    const id = setInterval(() => tick(performance.now()), 25)
    return () => clearInterval(id)
  }, [since])
  const tenths = Math.ceil(timeLeft(clock, now) / 100)
  return (
    <time
      aria-label={label}
      data-running={since !== null}
      className={tenths <= 100 ? 'low' : ''}
    >
      {String(Math.floor(tenths / 600)).padStart(2, '0')}:
      {String(Math.floor(tenths / 10) % 60).padStart(2, '0')}
      <small>.{tenths % 10}</small>
    </time>
  )
}

function currentPosition(): Position | null {
  if (location.hash === '#play') return history.state
  return positions.find((p) => location.hash === '#play/' + p.id) ?? null
}

function App() {
  const [position, setPosition] = useState(currentPosition)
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
    const url = next?.id
      ? '#play/' + next.id
      : next
        ? '#play'
        : location.pathname + location.search
    const state = next?.id ? null : next
    if (next && !position) history.pushState(state, '', url)
    else history.replaceState(state, '', url)
    setPosition(next)
    window.scrollTo(0, 0)
  }
  return (
    <>
      {position && editing !== 'setup' ? (
        <Trainer
          preferences={preferences}
          settings={openSettings}
          position={position}
          play={play}
          home={() => play(null)}
        />
      ) : (
        <Home
          play={play}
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
          close={() => {
            setPreferences(savedPreferences())
            edit(null)
          }}
        />
      )}
    </>
  )
}

function Trainer({
  settings,
  preferences,
  position,
  play,
  home,
}: {
  settings: () => void
  preferences: Preferences
  position: Position
  play: (next: Position) => void
  home: () => void
}) {
  const { fen, goal } = position
  const startFen = position.intro?.fen ?? fen
  const [, firstSide, , , , fullMove] = startFen.split(' ')
  const node = useRef<HTMLDivElement>(null)
  const game = useRef<ReturnType<typeof createGame> | null>(null)
  const log = useRef<HTMLDivElement>(null)
  const times = position.times
    ? [position.times.extreme, position.times.hard, position.times.medium]
    : [30, 40, 60]
  const [level, setLevel] = useState(1)
  const seconds = times[level]
  const [id, restart] = useState(0)
  const [state, setState] = useState<Snapshot>()
  const [flipped, flip] = useState(false)
  const [developer, setDeveloper] = useState(false)
  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (
        !(event.metaKey || event.ctrlKey) ||
        event.altKey ||
        event.shiftKey ||
        event.key.toLowerCase() !== 'd'
      )
        return
      event.preventDefault()
      if (!event.repeat) setDeveloper((open) => !open)
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  }, [])
  const soundEnabled = useRef(preferences.sound)
  useLayoutEffect(() => {
    soundEnabled.current = preferences.sound
  }, [preferences.sound])
  const audio = useRef<AudioContext | null>(null)
  function unlock() {
    if (!window.AudioContext || !soundEnabled.current) return
    audio.current ??= new AudioContext()
    if (audio.current.state === 'suspended') void audio.current.resume()
  }
  useLayoutEffect(() => {
    const session = createGame(
      node.current!,
      seconds,
      position,
      setState,
      (capture) => {
        const ctx = audio.current
        if (!ctx || !soundEnabled.current) return
        const osc = ctx.createOscillator(),
          gain = ctx.createGain(),
          t = ctx.currentTime
        osc.type = 'triangle'
        osc.frequency.setValueAtTime(capture ? 420 : 660, t)
        osc.frequency.exponentialRampToValueAtTime(95, t + 0.055)
        gain.gain.setValueAtTime(0.19, t)
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.09)
        osc.connect(gain).connect(ctx.destination)
        osc.start()
        osc.stop(t + 0.1)
      },
    )
    game.current = session
    flip(false)
    return session.destroy
  }, [seconds, id, position])
  useLayoutEffect(() => {
    game.current?.setPreferences(preferences)
  }, [preferences, seconds, id, position])
  const moves = state?.history ?? []
  const nextPosition = () => play(randomPosition(position.id))
  const undo = state?.canUndo ? () => game.current?.undo() : undefined
  const analysis = (
    <a
      className="analysis-link"
      aria-label="Analyze on Lichess"
      title="Analyze on Lichess"
      href={analysisUrl(
        startFen,
        moves,
        state?.fen ?? startFen,
        (fen.split(' ')[1] === 'b') !== flipped,
      )}
      target="_blank"
      rel="noopener noreferrer"
    >
      <ExternalLink />
      <span>Analyze on Lichess</span>
    </a>
  )
  const cells = firstSide === 'b' && moves.length ? ['', ...moves] : moves
  useLayoutEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight
  }, [moves.length, developer])
  const player = (
    <div className="player">
      <i>
        <UserRound />
      </i>
      You{' '}
      <span className="tag">
        {fen.split(' ')[1] === 'w' ? 'White' : 'Black'}
      </span>
      <span
        className="status"
        data-failed={state?.result?.challenge === 'failed'}
        role="status"
      >
        {state?.result ? resultStatus(state.result) : state?.status}
      </span>
    </div>
  )
  const bot = (
    <div className="player">
      <i>
        <Bot />
      </i>
      Stockfish <span className="tag">19</span>
      {goal !== 'free' && preferences.showObjective ? (
        <span className="goal">
          {goal === 'win' ? (
            'Convert the win'
          ) : (
            <>
              <span>Hold the draw</span>{' '}
              <span title="A pawn move or capture resets the count">
                {drawProgress(state?.fen ?? fen)}/{drawTarget}
              </span>
            </>
          )}
        </span>
      ) : null}
      {preferences.opponentClock ? (
        <Clock
          label="Opponent time"
          clock={
            state?.opponentClock ?? { remaining: seconds * 1000, since: null }
          }
        />
      ) : (
        goal === 'free' && <Unlimited className="unlimited" />
      )}
    </div>
  )
  return (
    <>
      <header>
        <nav>
          <button className="back" onClick={home} aria-label="Library">
            <ArrowLeft /> <span>Library</span>
          </button>
          {position.difficulty && (
            <DifficultyBadge difficulty={position.difficulty} />
          )}
          <PositionDialog
            startingFen={fen}
            initialGoal={preferences.showObjective ? goal : 'free'}
            load={(value, next) => {
              play({ fen: value, goal: next })
              restart(id + 1)
            }}
          />
          <button title="Random position" onClick={nextPosition}>
            <Shuffle />
          </button>
          <button
            title="Flip board"
            onClick={() => {
              game.current?.flip()
              flip(!flipped)
            }}
          >
            <ArrowDownUp />
          </button>
          <button title="Settings" aria-haspopup="dialog" onClick={settings}>
            <Settings />
          </button>
        </nav>
      </header>
      <main>
        <section className="table">
          {flipped ? player : bot}
          <div className="board-area">
            {preferences.showAnalysis && state && (
              <EvaluationBar
                position={state.enginePosition}
                playerWhite={fen.split(' ')[1] === 'w'}
                playerTurn={state.fen.split(' ')[1] === fen.split(' ')[1]}
                flipped={flipped}
              />
            )}
            <div className="board" ref={node} onPointerDown={unlock} />
          </div>
          {flipped ? bot : player}
        </section>
        <aside>
          <section className="clock">
            <h2>
              <Timer />
              Your time
            </h2>
            {state && <Clock label="Your time" clock={state.playerClock} />}
            <div className="options">
              {times.map((s, index) => (
                <button
                  key={s}
                  disabled={state?.timeLocked}
                  aria-pressed={seconds === s}
                  onClick={() => setLevel(index)}
                >
                  {s}s
                </button>
              ))}
            </div>
          </section>
          {developer && state ? (
            <MaiaPanel state={state} />
          ) : (
            <section className="moves">
              <h2>
                <ListOrdered />
                Move history <span>{moves.length}</span>
              </h2>
              <div className="log" ref={log}>
                {!moves.length && (
                  <div className="empty">
                    <NotebookPen />
                    No moves yet
                  </div>
                )}
                {cells.map(
                  (move, i) =>
                    i % 2 === 0 && (
                      <div className="row" key={i}>
                        <span>{i / 2 + Number(fullMove)}.</span>
                        <b>{move}</b>
                        <b>{cells[i + 1]}</b>
                      </div>
                    ),
                )}
              </div>
              {!!state?.queue.length && (
                <button
                  className="queue"
                  onClick={() => game.current?.cancel()}
                >
                  Premoves ({state.queue.length})<X />
                </button>
              )}
            </section>
          )}
          <div className="game-actions">
            <button className="restart" onClick={() => restart(id + 1)}>
              <RotateCcw />
              Restart game
            </button>
            {undo && (
              <button
                className="undo"
                onClick={undo}
                title="Undo last move"
                aria-label="Undo last move"
              >
                <Undo2 />
              </button>
            )}
            {analysis}
          </div>
        </aside>
      </main>
      {state?.result?.challenge && (
        <Result
          result={state.result}
          undo={undo}
          analysis={analysis}
          retry={() => restart(id + 1)}
          next={nextPosition}
          home={home}
        />
      )}
    </>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
