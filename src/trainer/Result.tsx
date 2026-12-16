import type { GameResult } from '../game/verification'
import { useEffect, useRef, type ReactNode } from 'react'
import {
  ArrowRight,
  Undo2,
  RotateCcw,
  Shuffle,
  Trophy,
  Flag,
  X,
} from 'lucide-react'

const messages = {
  stalemate: 'Draw by stalemate',
  repetition: 'Draw by repetition',
  fiftyMoves: 'Draw by 50-move rule',
  insufficientMaterial: 'Draw by insufficient material',
  basicMate: 'Basic checkmate auto-completed',
  losingPosition: 'Losing position',
  advantageLost: 'Winning advantage lost',
  engineError: 'Engine failed to load',
  drawTarget: 'Draw successful',
}

function resultReason({ outcome, reason }: GameResult) {
  if (reason === 'checkmate')
    return outcome === 'win'
      ? 'You won by checkmate'
      : 'Stockfish won by checkmate'
  if (reason === 'timeout') {
    if (outcome === 'draw') return 'Draw due to timeout vs insufficient mating material'
    return outcome === 'win' ? 'You won on time' : 'Time’s up'
  }
  return messages[reason]
}

function successfulDraw(result: GameResult) {
  return (
    result.reason === 'drawTarget' ||
    (result.outcome === 'draw' && result.challenge === 'passed')
  )
}

export function resultStatus(result: GameResult) {
  if (successfulDraw(result)) return messages.drawTarget
  const reason = resultReason(result)
  if (!result.challenge) return reason
  return (result.challenge === 'passed' ? 'Passed · ' : 'Failed · ') + reason
}

export function Result({
  result,
  analysis,
  retry,
  undo,
  shuffle,
  next,
  home,
}: {
  result: GameResult
  analysis: ReactNode
  retry: () => void
  undo?: () => void
  shuffle: () => void
  next?: () => void
  home: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    dialog.current?.showModal()
  }, [])
  const passed = result.challenge === 'passed'
  const draw = successfulDraw(result)
  const randomButton = (
    <button className={!next && passed ? 'restart' : ''} onClick={shuffle}>
      <Shuffle />
      Random position
    </button>
  )
  return (
    <dialog className="result" ref={dialog} aria-labelledby="result-title">
      {passed && (
        <div className="celebrate" aria-hidden="true">
          {Array.from({ length: 46 }, (_, i) => (
            <span
              key={i}
              style={{
                left: ((i * 37) % 100) + '%',
                animationDelay: ((i * 13) % 47) * 18 + 'ms',
                background: ['#93e8bc', '#ffd573', '#ae9aff', '#79beff'][i % 4],
              }}
            />
          ))}
        </div>
      )}
      <button aria-label="Close" onClick={() => dialog.current?.close()}>
        <X />
      </button>
      {passed ? <Trophy /> : <Flag />}
      <h2 id="result-title">
        {draw
          ? messages.drawTarget
          : passed
            ? 'Challenge passed!'
            : 'Challenge failed'}
      </h2>
      {!draw && <p>{resultReason(result)}</p>}
      {next && (
        <button className="restart" onClick={next}>
          <ArrowRight />
          Next position
        </button>
      )}
      {(next || passed) && randomButton}
      <button className={!next && !passed ? 'restart' : ''} onClick={retry}>
        <RotateCcw />
        Retry
      </button>
      {undo && (
        <button onClick={undo}>
          <Undo2 />
          Undo last move
        </button>
      )}
      {!next && !passed && randomButton}
      {analysis}
      <button onClick={home}>Back to library</button>
    </dialog>
  )
}
