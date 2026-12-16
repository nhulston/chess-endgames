import { useEffect, useRef, useState } from 'react'
import { createStockfish } from '../engine/stockfishWorker'

type Score = { position: string; value: number; mate: boolean }

function startAnalysis(update: (score: Score) => void) {
  const worker = createStockfish()
  let ready = false
  let active = ''
  let requested = ''
  function search() {
    if (!ready || active || !requested) return
    active = requested
    worker.postMessage(active)
    worker.postMessage('go movetime 350')
  }
  worker.onmessage = ({ data }) => {
    if (data === 'uciok') worker.postMessage('isready')
    if (data === 'readyok') {
      ready = true
      search()
    }
    if (data.startsWith('bestmove')) {
      const finished = active
      active = ''
      if (finished !== requested) search()
      return
    }
    if (!active || active !== requested || /lowerbound|upperbound/.test(data))
      return
    const score = data.match(/\bscore (cp|mate) (-?\d+)/)
    if (score)
      update({
        position: active,
        value: Number(score[2]),
        mate: score[1] === 'mate',
      })
  }
  worker.postMessage('uci')
  return {
    evaluate(position: string) {
      requested = position
      if (active && active !== position) worker.postMessage('stop')
      else search()
    },
    destroy: () => worker.terminate(),
  }
}

export function EvaluationBar({
  position,
  playerWhite,
  playerTurn,
  flipped,
}: {
  position: string
  playerWhite: boolean
  playerTurn: boolean
  flipped: boolean
}) {
  const [result, setResult] = useState<Score>()
  const engine = useRef<ReturnType<typeof startAnalysis> | null>(null)
  useEffect(() => {
    const session = startAnalysis(setResult)
    engine.current = session
    return session.destroy
  }, [])
  useEffect(() => engine.current?.evaluate(position), [position])

  const score = result?.position === position ? result : undefined
  const sign = playerTurn ? 1 : -1
  const value = score
    ? sign *
      (score.mate ? Math.sign(score.value || -1) * Infinity : score.value / 100)
    : 0
  const label = !score
    ? '…'
    : (value > 0 ? '+' : value < 0 ? '−' : '') +
      (score.mate ? 'M' + Math.abs(score.value) : Math.abs(value).toFixed(1))
  const percent = 50 + 50 * Math.tanh(value / 5)
  const playerAhead = value >= 0
  const whiteAhead = playerWhite === playerAhead
  return (
    <div
      className="evaluation"
      role="meter"
      aria-label="Stockfish evaluation from your perspective"
      aria-valuenow={Math.round(percent)}
      aria-valuetext={label}
      data-white={playerWhite}
      data-flipped={flipped}
    >
      <div style={{ height: percent + '%' }} />
      <span data-light={whiteAhead} data-top={flipped === playerAhead}>
        {label}
      </span>
    </div>
  )
}
