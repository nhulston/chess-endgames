import { useEffect, useState } from 'react'
import { predict, currentBackend, selectBackend } from '../engine/maia/client'
import { blitzRating, saveRating } from '../settings/rating'
import { BrainCircuit } from 'lucide-react'
import type { Snapshot } from '../game/game'
import type { Backend, Response } from '../engine/maia/model'

export function MaiaPanel({ state }: { state: Snapshot }) {
  const [backend, setBackend] = useState(currentBackend)
  const [rating, setRating] = useState(blitzRating)
  const [result, setResult] = useState<Response>()
  const [error, setError] = useState(false)
  const [fallback, setFallback] = useState(false)
  const fen = state.result || state.thinking ? null : state.fen
  const decision = state.decision
  const lines = decision?.traps ?? decision?.lines ?? []
  const totalWeight = lines.reduce((sum, line) => sum + line.weight, 0)

  useEffect(() => {
    let active = true
    setResult(undefined)
    setError(false)
    if (fen)
      predict([fen], rating).then((response) => {
        if (!active) return
        if (currentBackend() !== backend) {
          setFallback(true)
          setBackend(currentBackend())
        }
        setResult(response)
        setError(!response)
      })
    return () => {
      active = false
    }
  }, [fen, rating, backend])

  return (
    <section className="maia">
      <h2>
        <BrainCircuit />
        Maia 3 · 5M{' '}
        <span>{result ? result.inference.toFixed(1) + ' ms' : ''}</span>
      </h2>
      <div className="maia-options">
        <select
          aria-label="Maia backend"
          value={backend}
          onChange={(e) => {
            setFallback(false)
            setError(false)
            selectBackend(e.target.value as Backend)
            setBackend(currentBackend())
          }}
        >
          <option value="webgpu">WebGPU</option>
          <option value="wasm">WASM</option>
        </select>
        <select
          aria-label="Blitz rating"
          value={rating}
          onChange={(e) => {
            setRating(Number(e.target.value))
            saveRating({ platform: 'chesscom', value: Number(e.target.value) })
          }}
        >
          {rating % 100 || rating < 500 || rating > 3000 ? (
            <option value={rating}>{rating} Elo</option>
          ) : null}
          {Array.from({ length: 26 }, (_, i) => 500 + i * 100).map((r) => (
            <option key={r} value={r}>
              {r} Elo
            </option>
          ))}
        </select>
      </div>
      {fallback && <p>WebGPU unavailable. Using WASM.</p>}
      {error ? (
        <p>Maia failed to load. Reopen the panel to retry.</p>
      ) : !fen ? (
        <p>{state.result ? 'Game over' : 'Waiting for your turn…'}</p>
      ) : !result ? (
        <p>Running Maia…</p>
      ) : (
        <>
          <p>Predicted moves · {result.total.toFixed(1)} ms total</p>
          {result.predictions[0].slice(0, 5).map(({ san, probability }) => (
            <div className="prediction" key={san}>
              <b>{san}</b>
              <div>
                <div style={{ width: probability * 100 + '%' }} />
              </div>
              <span>{(probability * 100).toFixed(1)}%</span>
            </div>
          ))}
        </>
      )}
      {decision && !state.thinking && (
        <div className="defenses">
          {decision.traps ? (
            <p>Syzygy · {decision.forecast ? 'Maia' : 'Equal reply odds'}</p>
          ) : (
            <p>
              Last defense · {Math.round(decision.pressure * 100)}% flag weight
            </p>
          )}
          {lines.length ? (
            <table>
              <thead>
                <tr>
                  <th>Move</th>
                  {decision.traps ? (
                    <>
                      <th title="Chance of a mistake">Trap</th>
                      <th title="Correct replies / legal replies">Safe</th>
                      <th title="Chance of giving away material">Give</th>
                    </>
                  ) : (
                    <>
                      <th>Eval</th>
                      <th title="Estimated chance of dropping a win or draw">
                        Trap
                      </th>
                      <th>Flag</th>
                    </>
                  )}
                  <th>Pick</th>
                </tr>
              </thead>
              <tbody>
                {lines.map((line) => (
                  <tr
                    key={line.move}
                    className={line.move === decision.chosen ? 'chosen' : ''}
                  >
                    {'trap' in line ? (
                      <>
                        <td>{line.san}</td>
                        <td>{Math.round(line.trap * 100)}%</td>
                        <td>
                          {line.safe}/{line.total}
                        </td>
                        <td>{Math.round(line.giveaway * 100)}%</td>
                      </>
                    ) : (
                      <>
                        <td>{line.move}</td>
                        <td>{(line.cp / 100).toFixed(2)}</td>
                        <td>
                          {decision.forecast
                            ? Math.round(line.trapChance * 100) + '%'
                            : '-'}
                        </td>
                        <td>{line.flag.toFixed(2)}</td>
                      </>
                    )}
                    <td>{Math.round((100 * line.weight) / totalWeight)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p>{decision.chosen} · Stockfish only</p>
          )}
        </div>
      )}
      {!!state.queue.length && (
        <p>Premoves ({state.queue.length}) · Esc to clear</p>
      )}
    </section>
  )
}
