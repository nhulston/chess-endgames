import type { Score } from '../engine/stockfish'

export function EvaluationBar({
  score,
  playerWhite,
  playerTurn,
  flipped,
}: {
  score?: Score
  playerWhite: boolean
  playerTurn: boolean
  flipped: boolean
}) {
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
