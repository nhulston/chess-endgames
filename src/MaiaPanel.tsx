import { useEffect, useRef, useState } from 'react'
import { BrainCircuit } from 'lucide-react'
import type { Snapshot } from './game'
import type { Backend, Response } from './maia'

export function MaiaPanel({ state }: { state: Snapshot }) {
  const [backend, setBackend] = useState<Backend>(
    'gpu' in navigator ? 'webgpu' : 'wasm',
  )
  const [rating, setRating] = useState(
    () => Number(localStorage.getItem('maiaRating')) || 1800,
  )
  const [result, setResult] = useState<Response>()
  const [error, setError] = useState(false)
  const [fallback, setFallback] = useState(false)
  const worker = useRef<Worker | null>(null)
  const request = useRef(0)
  const fen = state.over || state.thinking ? null : state.fen

  useEffect(() => {
    const engine = new Worker(new URL('./maia.worker.ts', import.meta.url), {
      type: 'module',
    })
    worker.current = engine
    function fail(reason: string) {
      console.warn('Maia', backend, reason)
      if (backend === 'webgpu') {
        setFallback(true)
        setBackend('wasm')
      } else setError(true)
    }
    engine.onerror = (event) => fail(event.message)
    engine.onmessage = ({ data }: MessageEvent<Response>) => {
      if (data.id !== request.current) return
      if (data.error) fail(data.error)
      else setResult(data)
    }
    return () => engine.terminate()
  }, [backend])

  useEffect(() => {
    setResult(undefined)
    const id = ++request.current
    if (fen) worker.current?.postMessage({ id, backend, rating, fens: [fen] })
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
            setBackend(e.target.value as Backend)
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
            localStorage.setItem('maiaRating', e.target.value)
          }}
        >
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
        <p>{state.over ? 'Game over' : 'Waiting for your turn…'}</p>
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
      {!!state.queue.length && (
        <p>Premoves ({state.queue.length}) · Esc to clear</p>
      )}
    </section>
  )
}
