import type { Goal } from './verification'
import { MaiaPanel } from './MaiaPanel'
import { DEFAULT_POSITION } from 'chess.js'
import { PositionDialog } from './PositionDialog'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Bot,
  CodeXml,
  UserRound,
  Volume2,
  VolumeX,
  ArrowDownUp,
  RotateCcw,
  Timer,
  ListOrdered,
  X,
  Zap,
  NotebookPen,
  Infinity as Unlimited,
} from 'lucide-react'
import '@fontsource-variable/inter/index.css'
import '@lichess-org/chessground/assets/chessground.base.css'
import '@lichess-org/chessground/assets/chessground.brown.css'
import '@lichess-org/chessground/assets/chessground.cburnett.css'
import './style.css'
import { createGame, type Snapshot } from './game'

function Clock({ remaining, since }: Snapshot) {
  const [now, tick] = useState(() => performance.now())
  useEffect(() => {
    if (since === null) return
    const id = setInterval(() => tick(performance.now()), 25)
    return () => clearInterval(id)
  }, [since])
  const tenths = Math.max(
    0,
    Math.ceil(
      (remaining - (since === null ? 0 : Math.max(0, now - since))) / 100,
    ),
  )
  return (
    <time className={tenths <= 100 ? 'low' : ''}>
      {String(Math.floor(tenths / 600)).padStart(2, '0')}:
      {String(Math.floor(tenths / 10) % 60).padStart(2, '0')}
      <small>.{tenths % 10}</small>
    </time>
  )
}

function App() {
  const [goal, setGoal] = useState<Goal>('free')
  const [fen, setFen] = useState<string>(DEFAULT_POSITION)
  const [, firstSide, , , , fullMove] = fen.split(' ')
  const node = useRef<HTMLDivElement>(null)
  const game = useRef<ReturnType<typeof createGame> | null>(null)
  const log = useRef<HTMLDivElement>(null)
  const [seconds, setSeconds] = useState(40)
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
  const [muted, mute] = useState(false)
  const silent = useRef(false)
  const audio = useRef<AudioContext | null>(null)
  function unlock() {
    if (!window.AudioContext || silent.current) return
    audio.current ??= new AudioContext()
    if (audio.current.state === 'suspended') void audio.current.resume()
  }
  useLayoutEffect(() => {
    const session = createGame(
      node.current!,
      seconds,
      fen,
      goal,
      setState,
      (capture) => {
        const ctx = audio.current
        if (!ctx || silent.current) return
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
  }, [seconds, id, fen, goal])
  const moves = state?.history ?? []
  const cells = firstSide === 'b' && moves.length ? ['', ...moves] : moves
  useLayoutEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight
  }, [moves.length, developer])
  const player = (
    <div className="player">
      <i>
        <UserRound />
      </i>
      You <span className="tag">{firstSide === 'w' ? 'White' : 'Black'}</span>
      <span
        className="status"
        data-failed={state?.status.startsWith('Failed')}
        role="status"
      >
        {state?.status}
      </span>
    </div>
  )
  const bot = (
    <div className="player">
      <i>
        <Bot />
      </i>
      Stockfish <span className="tag">19</span>
      {goal === 'free' ? (
        <Unlimited className="unlimited" />
      ) : (
        <span className="goal">
          {goal === 'win' ? 'Convert the win' : 'Hold the draw'}
        </span>
      )}
    </div>
  )
  return (
    <>
      <header>
        <nav>
          <strong>
            <Zap fill="currentColor" />
            Endrush
          </strong>
          <span className="subtitle">Blitz trainer</span>
          <PositionDialog
            startingFen={fen}
            initialGoal={goal}
            load={(value, next) => {
              setGoal(next)
              setFen(value)
              restart(id + 1)
            }}
          />
          <button
            aria-pressed={developer}
            aria-keyshortcuts="Meta+D Control+D"
            title="Developer panel (⌘D / Ctrl+D)"
            onClick={() => setDeveloper((open) => !open)}
          >
            <CodeXml />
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
          <button
            title={muted ? 'Enable sound' : 'Mute sound'}
            onClick={() => {
              silent.current = !muted
              mute(!muted)
              unlock()
            }}
          >
            {muted ? <VolumeX /> : <Volume2 />}
          </button>
        </nav>
      </header>
      <main>
        <section className="table">
          {flipped ? player : bot}
          <div className="board" ref={node} onPointerDown={unlock} />
          {flipped ? bot : player}
        </section>
        <aside>
          <section className="clock">
            <h2>
              <Timer />
              Your time
            </h2>
            {state && <Clock {...state} />}
            <div className="options">
              {[30, 40, 60].map((s) => (
                <button
                  key={s}
                  disabled={!!moves.length && !state?.over}
                  aria-pressed={seconds === s}
                  onClick={() => setSeconds(s)}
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
          <button className="restart" onClick={() => restart(id + 1)}>
            <RotateCcw />
            Restart game
          </button>
        </aside>
      </main>
    </>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
