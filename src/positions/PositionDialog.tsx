import type { Goal } from '../game/verification'
import { useRef, useState } from 'react'
import { Chess, DEFAULT_POSITION } from 'chess.js'
import { X } from 'lucide-react'
import { positionError } from './position'

export function PositionDialog({
  startingFen,
  initialGoal,
  load,
}: {
  startingFen: string
  initialGoal: Goal
  load: (fen: string, goal: Goal) => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  const [error, setError] = useState<string>()
  const [goal, setGoal] = useState<Goal>(initialGoal)
  function open() {
    setGoal(initialGoal)
    setError(undefined)
    input.current!.value = startingFen
    dialog.current!.showModal()
    input.current!.select()
  }
  return (
    <>
      <button className="fen-open" onClick={open}>
        Load FEN
      </button>
      <dialog ref={dialog} aria-labelledby="position-title">
        <form
          onSubmit={(event) => {
            event.preventDefault()
            const fen = input.current!.value.trim().replace(/\s+/g, ' ')
            const problem = positionError(fen)
            if (problem) {
              setError(problem)
              input.current!.focus()
              return
            }
            if (goal !== 'free' && new Chess(fen).isGameOver()) {
              setError('This game is already over. Choose a playable position.')
              return
            }
            dialog.current!.close()
            load(fen, goal)
          }}
        >
          <div className="dialog-title">
            <h2 id="position-title">Load position</h2>
            <button
              type="button"
              aria-label="Close"
              onClick={() => dialog.current!.close()}
            >
              <X />
            </button>
          </div>
          <label htmlFor="fen">FEN</label>
          <textarea
            id="fen"
            ref={input}
            rows={3}
            spellCheck={false}
            onChange={() => setError(undefined)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault()
                event.currentTarget.form!.requestSubmit()
              }
            }}
            aria-invalid={!!error}
          />
          <div className="options goals" role="group" aria-label="Objective">
            {(['free', 'win', 'draw'] as const).map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={goal === option}
                onClick={() => {
                  setGoal(option)
                  setError(undefined)
                }}
              >
                {{ free: 'Free play', win: 'Win', draw: 'Hold draw' }[option]}
              </button>
            ))}
          </div>
          {error && (
            <div className="low" role="alert">
              {error}
            </div>
          )}
          <p>
            You play the side to move.
            {goal !== 'free' &&
              ' Stockfish rechecks suspected mistakes before ending the challenge.'}
          </p>
          <div className="dialog-actions">
            <button
              type="button"
              onClick={() => {
                setGoal('free')
                input.current!.value = DEFAULT_POSITION
                setError(undefined)
              }}
            >
              Standard position
            </button>
            <button className="restart" type="submit">
              Load position
            </button>
          </div>
        </form>
      </dialog>
    </>
  )
}
