import { useLayoutEffect, useRef, useState } from 'react'
import {
  savedPreferences,
  savePreferences,
  basicMates,
  type Preferences,
} from './preferences'
import {
  ChevronRight,
  Trash2,
  Timer,
  Gauge,
  Info,
  SlidersHorizontal,
  X,
} from 'lucide-react'
import { difficulties } from '../positions/position'
import { savedRating, saveRating } from './rating'

export function SettingsDialog({
  close,
  resetProgress,
}: {
  close: () => void
  resetProgress?: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const [preferences] = useState(savedPreferences)
  const [editingMates, editMates] = useState(false)
  const [mates, setMates] = useState(preferences.mates)
  const [shuffle, setShuffle] = useState(preferences.shuffle)
  const [rating] = useState(savedRating)
  const [platform, setPlatform] = useState(rating?.platform ?? 'chesscom')
  const lichess = platform === 'lichess'

  useLayoutEffect(() => {
    dialog.current!.showModal()
    input.current!.focus()
  }, [])

  return (
    <>
      <dialog
        className="preferences"
        ref={dialog}
        aria-labelledby="settings-title"
        onCancel={(event) => {
          if (!rating) event.preventDefault()
        }}
        onClose={close}
      >
        <form
          onSubmit={(event) => {
            event.preventDefault()
            saveRating({ platform, value: input.current!.valueAsNumber })
            const form = new FormData(event.currentTarget)
            savePreferences({
              mates,
              shuffle,
              opponentClock: form.has('opponentClock'),
              sound: form.has('sound'),
              showObjective: form.has('showObjective'),
              showAnalysis: form.has('showAnalysis'),
              showAfterDrill: form.has('showAfterDrill'),
            })
            dialog.current!.close()
          }}
        >
          <div className="dialog-title">
            <h2 id="settings-title">
              <SlidersHorizontal />
              {rating ? 'Settings' : 'Set your blitz rating'}
            </h2>
            {rating && (
              <button
                type="button"
                aria-label="Close"
                onClick={() => dialog.current!.close()}
              >
                <X />
              </button>
            )}
          </div>
          <fieldset>
            <legend>Rating platform</legend>
            {(['chesscom', 'lichess'] as const).map((site) => (
              <label key={site}>
                <input
                  type="radio"
                  name="platform"
                  checked={platform === site}
                  onChange={() => setPlatform(site)}
                />
                {site === 'lichess' ? 'Lichess' : 'Chess.com'}
              </label>
            ))}
          </fieldset>
          <div className="rating-label">
            <label htmlFor="rating">Your blitz rating</label>
            <button
              type="button"
              aria-label="How Endrush uses your rating"
              aria-describedby="rating-help"
            >
              <Info />
            </button>
            <span id="rating-help" role="tooltip">
              Endrush uses your rating to help your opponent make more realistic
              moves.
            </span>
          </div>
          <div className="rating-field">
            <Gauge />
            <input
              id="rating"
              ref={input}
              type="number"
              inputMode="numeric"
              placeholder="e.g. 1500"
              required
              min={lichess ? 300 : 100}
              max="4000"
              defaultValue={rating?.value}
            />
          </div>
          {lichess && (
            <p>
              Maia estimates your Chess.com rating by subtracting 200 points.
            </p>
          )}
          <fieldset className="shuffle-levels">
            <legend>Random position difficulties</legend>
            {difficulties.map((level) => {
              const checked = shuffle.includes(level)
              return (
                <label key={level}>
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={checked && shuffle.length === 1}
                    onChange={() =>
                      setShuffle(
                        checked
                          ? shuffle.filter((item) => item !== level)
                          : [...shuffle, level],
                      )
                    }
                  />
                  {level}
                </label>
              )
            })}
          </fieldset>
          <div className="play-settings">
            <label>
              Move sounds
              <input
                type="checkbox"
                role="switch"
                name="sound"
                defaultChecked={preferences.sound}
              />
            </label>
            <label>
              Opponent clock
              <input
                type="checkbox"
                role="switch"
                name="opponentClock"
                defaultChecked={preferences.opponentClock}
              />
            </label>
            <label>
              Show win/draw objective
              <input
                type="checkbox"
                role="switch"
                name="showObjective"
                defaultChecked={preferences.showObjective}
              />
            </label>
            <label>
              Show evaluation bar while playing
              <input
                type="checkbox"
                role="switch"
                name="showAnalysis"
                defaultChecked={preferences.showAnalysis}
              />
            </label>
            <label>
              Show evaluation bar after drill
              <input
                type="checkbox"
                role="switch"
                name="showAfterDrill"
                defaultChecked={preferences.showAfterDrill}
              />
            </label>
            <button
              type="button"
              className="mate-link"
              aria-haspopup="dialog"
              onClick={() => editMates(true)}
            >
              Auto-complete basic checkmates <ChevronRight />
            </button>
            {rating && (
              <button
                type="button"
                className="reset-progress"
                disabled={!resetProgress}
                onClick={() => {
                  if (
                    window.confirm(
                      'Clear all completed positions in this browser? This cannot be undone.',
                    )
                  )
                    resetProgress?.()
                }}
              >
                Reset all progress <Trash2 />
              </button>
            )}
          </div>
          <div className="dialog-actions">
            {rating && (
              <button type="button" onClick={() => dialog.current!.close()}>
                Cancel
              </button>
            )}
            <button className="restart" type="submit">
              {rating ? 'Save settings' : 'Save rating'}
            </button>
          </div>
          <p className="shortcut-help">
            On your turn, press <kbd>H</kbd> for a hint or <kbd>S</kbd> for the
            solution. Use <kbd>←</kbd> and <kbd>→</kbd> to step through moves,{' '}
            <kbd>↑</kbd> to jump to the start, and <kbd>↓</kbd> to return to
            the latest move.
          </p>
        </form>
      </dialog>
      {editingMates && (
        <MateDialog
          mates={mates}
          apply={setMates}
          close={() => editMates(false)}
        />
      )}
    </>
  )
}

function MateDialog({
  mates,
  apply,
  close,
}: {
  mates: Preferences['mates']
  apply: (next: Preferences['mates']) => void
  close: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [draft, setDraft] = useState(mates.map((m) => String(m.seconds || '')))
  useLayoutEffect(() => {
    dialog.current!.showModal()
  }, [])
  return (
    <dialog
      className="preferences mate-settings"
      ref={dialog}
      aria-labelledby="mates-title"
      onClose={close}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault()
          apply(
            mates.map((rule, i) => ({ ...rule, seconds: Number(draft[i]) })),
          )
          dialog.current!.close()
        }}
      >
        <div className="dialog-title">
          <h2 id="mates-title">
            <Timer />
            Basic checkmates
          </h2>
          <button
            type="button"
            aria-label="Close"
            onClick={() => dialog.current!.close()}
          >
            <X />
          </button>
        </div>
        <p>
          Against a lone king, you pass automatically if you have at least this
          much time left.
        </p>
        <div className="mate-list">
          {mates.map(({ id, label, pieces }, i) => (
            <label className="mate-rule" key={id}>
              <span aria-hidden="true">{pieces}</span>
              {label}
              <span className="mate-time">
                <input
                  type="number"
                  min="1"
                  inputMode="numeric"
                  placeholder="Off"
                  aria-label={label + ' seconds'}
                  value={draft[i]}
                  onChange={(event) =>
                    setDraft(
                      draft.map((value, index) =>
                        i === index ? event.target.value : value,
                      ),
                    )
                  }
                />
                {draft[i] && 's'}
              </span>
            </label>
          ))}
        </div>
        <p>Clear a time to turn it off.</p>
        <div className="dialog-actions">
          <button
            type="button"
            onClick={() =>
              setDraft(basicMates.map((m) => String(m.seconds || '')))
            }
          >
            Reset defaults
          </button>
          <button type="submit" className="restart">
            Done
          </button>
        </div>
      </form>
    </dialog>
  )
}
