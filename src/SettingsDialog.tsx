import { useLayoutEffect, useRef, useState } from 'react'
import { Gauge, SlidersHorizontal, X } from 'lucide-react'
import { savedRating, saveRating } from './maiaClient'

export function SettingsDialog({ close }: { close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const [rating] = useState(savedRating)
  const [platform, setPlatform] = useState(rating?.platform ?? 'chesscom')
  const lichess = platform === 'lichess'

  useLayoutEffect(() => {
    dialog.current!.showModal()
    input.current!.focus()
  }, [])

  return (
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
        <p>Maia uses your rating to predict your opponent’s moves.</p>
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
        <label htmlFor="rating">Your blitz rating</label>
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
          <p>Maia estimates your Chess.com rating by subtracting 200 points.</p>
        )}
        <div className="dialog-actions">
          {rating && (
            <button type="button" onClick={() => dialog.current!.close()}>
              Cancel
            </button>
          )}
          <button className="restart" type="submit">
            Save rating
          </button>
        </div>
      </form>
    </dialog>
  )
}
