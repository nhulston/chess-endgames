import { useLayoutEffect, useRef } from 'react'
import { Chess } from 'chess.js'
import {
  ChevronLeft,
  ChevronRight,
  ListOrdered,
  NotebookPen,
  X,
} from 'lucide-react'
import type { Snapshot } from '../game/game'

function notation(fen: string, pv: string[]) {
  const board = new Chess(fen)
  const text = []
  for (const lan of pv) {
    const number = board.moveNumber()
    const move = board.move(lan)
    if (move.color === 'w') text.push(number + '.')
    else if (!text.length) text.push(number + '...')
    text.push(move.san)
  }
  return text.join(' ')
}

function Lines({
  state,
  playerTurn,
}: {
  state: Snapshot
  playerTurn: boolean
}) {
  const { lines, fen, terminal } = state
  if (terminal)
    return <div className="empty">Game over. Step back to see lines.</div>
  if (!lines.length) return <div className="empty">Analyzing…</div>
  const sign = playerTurn ? 1 : -1
  return (
    <div className="variations">
      <div className="analysis-depth">
        Stockfish 19 <span>Depth {lines[0].depth}</span>
      </div>
      {lines.map(({ move, cp, mateIn, pv }) => {
        const value = sign * (mateIn ?? cp)
        const score =
          (value > 0 ? '+' : value < 0 ? '−' : '') +
          (mateIn === undefined
            ? (Math.abs(value) / 100).toFixed(2)
            : 'M' + Math.abs(value))
        return (
          <div className="variation" key={move}>
            <b data-ahead={value > 0} data-behind={value < 0}>
              {score}
            </b>
            <div tabIndex={0}>{notation(fen, pv)}</div>
          </div>
        )
      })}
    </div>
  )
}

export function MovePanel({
  state,
  startFen,
  playerTurn,
  seek,
  showLines,
  cancel,
}: {
  state: Snapshot
  startFen: string
  playerTurn: boolean
  seek: (index: number) => void
  showLines: (open: boolean) => void
  cancel: () => void
}) {
  const log = useRef<HTMLDivElement>(null)
  const { history, ply, result, linesOpen } = state
  const [, side, , , , number] = startFen.split(' ')
  const offset = side === 'b' ? 1 : 0
  useLayoutEffect(() => {
    const list = log.current
    if (!list || linesOpen) return
    const selected = list.querySelector<HTMLElement>('[aria-current="step"]')
    if (!selected) list.scrollTop = 0
    else if (ply === history.length) list.scrollTop = list.scrollHeight
    else {
      const row = selected.parentElement!
      if (row.offsetTop < list.scrollTop) list.scrollTop = row.offsetTop
      else if (
        row.offsetTop + row.offsetHeight >
        list.scrollTop + list.clientHeight
      )
        list.scrollTop = row.offsetTop + row.offsetHeight - list.clientHeight
    }
  }, [ply, history.length, linesOpen])
  function cell(index: number) {
    const move = history[index]
    return move ? (
      <button
        aria-current={index + 1 === ply ? 'step' : undefined}
        onClick={() => seek(index + 1)}
      >
        {move}
      </button>
    ) : (
      <span />
    )
  }
  return (
    <section className="moves">
      <div className="move-tools">
        {result ? (
          <div className="review-tabs">
            <button aria-pressed={!linesOpen} onClick={() => showLines(false)}>
              Move history
            </button>
            <button aria-pressed={linesOpen} onClick={() => showLines(true)}>
              Lines
            </button>
          </div>
        ) : (
          <h2>
            <ListOrdered /> Move history <span>{history.length}</span>
          </h2>
        )}
        <button
          disabled={!ply}
          aria-label="Previous move"
          title="Previous move (←)"
          onClick={() => seek(ply - 1)}
        >
          <ChevronLeft />
        </button>
        <button
          disabled={ply === history.length}
          aria-label="Next move"
          title="Next move (→)"
          onClick={() => seek(ply + 1)}
        >
          <ChevronRight />
        </button>
      </div>
      {linesOpen && <Lines state={state} playerTurn={playerTurn} />}
      <div className="log" ref={log} hidden={linesOpen}>
        {!history.length && (
          <div className="empty">
            <NotebookPen />
            No moves yet
          </div>
        )}
        {!!history.length &&
          Array.from(
            { length: Math.ceil((history.length + offset) / 2) },
            (_, i) => (
              <div className="row" key={i}>
                <span>{Number(number) + i}.</span>
                {cell(i * 2 - offset)}
                {cell(i * 2 - offset + 1)}
              </div>
            ),
          )}
      </div>
      {!!state.queue.length && (
        <button className="queue" onClick={cancel}>
          Premoves ({state.queue.length})<X />
        </button>
      )}
    </section>
  )
}
