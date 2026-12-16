import {
  defaultSeconds,
  minSeconds,
  maxSeconds,
  savedSeconds,
  saveSeconds,
} from '../positions/timeLimit'
import { Completed } from '../positions/Completed'
import type { Progress } from '../positions/progress'
import { DifficultyBadge } from '../positions/DifficultyBadge'
import { Clock } from './Clock'
import { EvaluationBar } from './EvaluationBar'
import { analysisUrl } from './lichess'
import { drawProgress, drawTarget } from '../game/verification'
import { Result, resultStatus } from './Result'
import { nextPosition, type Position } from '../positions'
import type { Preferences } from '../settings/preferences'
import { MaiaPanel } from './MaiaPanel'
import { PositionDialog } from '../positions/PositionDialog'
import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import {
  ArrowLeft,
  ArrowRight,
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
import { createGame, type Snapshot } from '../game/game'

export function Trainer({
  settings,
  progress,
  preferences,
  position,
  play,
  shuffle,
  home,
}: {
  settings: () => void
  progress: Progress
  preferences: Preferences
  position: Position
  shuffle: () => void
  play: (next: Position) => void
  home: () => void
}) {
  const { fen, goal, id: exerciseId } = position
  const startFen = position.intro?.fen ?? fen
  const [, firstSide, , , , fullMove] = startFen.split(' ')
  const node = useRef<HTMLDivElement>(null)
  const game = useRef<ReturnType<typeof createGame> | null>(null)
  const log = useRef<HTMLDivElement>(null)
  const [nextSeconds, setNextSeconds] = useState(() => savedSeconds(position))
  const [attempt, setAttempt] = useState({ position, seconds: nextSeconds })
  if (attempt.position !== position) {
    const seconds = savedSeconds(position)
    setAttempt({ position, seconds })
    setNextSeconds(seconds)
  }
  const restart = () => setAttempt({ position, seconds: nextSeconds })
  function changeTime(seconds: number) {
    setNextSeconds(seconds)
    saveSeconds(position, seconds)
  }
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
  const setComplete = useEffectEvent(progress.setComplete)
  useLayoutEffect(() => {
    const session = createGame(
      node.current!,
      { player: attempt.seconds, opponent: defaultSeconds(attempt.position) },
      attempt.position,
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
      () => {
        if (exerciseId) setComplete(exerciseId, true)
      },
    )
    game.current = session
    flip(false)
    return session.destroy
  }, [attempt])
  useLayoutEffect(() => {
    game.current?.setPreferences(preferences)
  }, [preferences, attempt])
  const moves = state?.history ?? []
  const undo = state?.canUndo ? () => game.current?.undo() : undefined
  const next =
    state?.result?.challenge && position.id ? nextPosition(position) : undefined
  const advance = next ? () => play(next) : undefined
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
            state?.opponentClock ?? {
              remaining: defaultSeconds(position) * 1000,
              since: null,
            }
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
          {exerciseId && (
            <Completed
              id={exerciseId}
              title={position.title}
              progress={progress}
            />
          )}
          <PositionDialog
            startingFen={fen}
            initialGoal={preferences.showObjective ? goal : 'free'}
            load={(fen, goal) => play({ fen, goal })}
          />
          <button title="Random position" onClick={shuffle}>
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
                score={state.score}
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
            <div className="time-limit">
              <div>
                <label htmlFor="time-limit">On restart</label>
                {nextSeconds !== defaultSeconds(position) && (
                  <button onClick={() => changeTime(defaultSeconds(position))}>
                    Reset
                  </button>
                )}
                <span>{nextSeconds}s</span>
              </div>
              <input
                id="time-limit"
                type="range"
                min={minSeconds}
                max={maxSeconds}
                step={1}
                value={nextSeconds}
                aria-valuetext={nextSeconds + ' seconds'}
                onChange={(event) => changeTime(event.target.valueAsNumber)}
              />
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
            {advance && (
              <button className="restart" onClick={advance}>
                <ArrowRight />
                Next position
              </button>
            )}
            <button
              className={advance ? 'action-icon' : 'restart'}
              onClick={restart}
              title="Restart game"
              aria-label="Restart game"
            >
              <RotateCcw />
              {!advance && 'Restart game'}
            </button>
            {undo && (
              <button
                className="action-icon"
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
          retry={restart}
          shuffle={shuffle}
          next={advance}
          home={home}
        />
      )}
    </>
  )
}
