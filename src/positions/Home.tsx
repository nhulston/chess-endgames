import { Completed } from './Completed'
import type { Progress } from './progress'
import { DifficultyBadge } from './DifficultyBadge'
import { createElement } from 'react'
import { DEFAULT_POSITION } from 'chess.js'
import { read } from '@lichess-org/chessground/fen'
import {
  ChevronLeft,
  ChevronRight,
  Settings,
  Shuffle,
  Trophy,
  Shield,
  Zap,
} from 'lucide-react'
import { PositionDialog } from './PositionDialog'
import { positions, type Position } from '.'

function Preview({ fen }: { fen: string }) {
  const white = fen.split(' ')[1] === 'w'
  return (
    <span aria-hidden="true" className="cg-wrap preview">
      {[...read(fen)].map(([key, piece]) => {
        const x = key.charCodeAt(0) - 97,
          y = 8 - Number(key[1])
        return createElement('piece', {
          key,
          className: piece.color + ' ' + piece.role,
          style: {
            left: (white ? x : 7 - x) * 12.5 + '%',
            top: (white ? y : 7 - y) * 12.5 + '%',
          },
        })
      })}
    </span>
  )
}

export function Home({
  play,
  shuffle,
  settings,
  progress,
  showObjective,
  pages,
  changePage,
}: {
  pages: Record<string, number>
  changePage: (category: string, page: number) => void
  shuffle: () => void
  play: (position: Position) => void
  settings: () => void
  progress: Progress
  showObjective: boolean
}) {
  return (
    <>
      <header>
        <nav className="library-nav">
          <strong>
            <Zap fill="currentColor" />
            Endrush
          </strong>
          <PositionDialog
            startingFen={DEFAULT_POSITION}
            initialGoal="free"
            load={(fen, goal) => play({ fen, goal })}
          />
          <button
            className="settings"
            title="Settings"
            aria-haspopup="dialog"
            onClick={settings}
          >
            <Settings />
            <span>Settings</span>
          </button>
        </nav>
      </header>
      <main className="library">
        <div className="library-heading">
          <h1>Endgame library</h1>
          <button className="restart" onClick={shuffle}>
            <Shuffle />
            Random position
          </button>
        </div>
        {categories.map(({ category, items }) => (
          <Category
            key={category}
            progress={progress}
            showObjective={showObjective}
            category={category}
            items={items}
            page={pages[category] ?? 0}
            setPage={(page) => changePage(category, page)}
          />
        ))}
      </main>
    </>
  )
}

const categories = [...new Set(positions.map((p) => p.category))].map(
  (category) => ({
    category,
    items: positions.filter((p) => p.category === category),
  }),
)
const pageSize = 6

function Category({
  progress,
  showObjective,
  category,
  items,
  page,
  setPage,
}: {
  category: string
  progress: Progress
  showObjective: boolean
  items: typeof positions
  page: number
  setPage: (page: number) => void
}) {
  const pages = Math.ceil(items.length / pageSize)
  return (
    <section>
      <div className="category-header">
        <h2>{category}</h2>
        {pages > 1 && (
          <div className="pagination">
            <button
              aria-label={'Previous ' + category}
              disabled={page === 0}
              onClick={() => setPage(page - 1)}
            >
              <ChevronLeft />
            </button>
            <select
              aria-label={category + ' positions'}
              value={page}
              onChange={(e) => setPage(Number(e.target.value))}
            >
              {Array.from({ length: pages }, (_, i) => (
                <option key={i} value={i}>
                  {i * pageSize + 1}–
                  {Math.min((i + 1) * pageSize, items.length)} of {items.length}
                </option>
              ))}
            </select>
            <button
              aria-label={'Next ' + category}
              disabled={page === pages - 1}
              onClick={() => setPage(page + 1)}
            >
              <ChevronRight />
            </button>
          </div>
        )}
      </div>
      <div className="choices">
        {items.slice(page * pageSize, (page + 1) * pageSize).map((position) => {
          const { id, fen, title, goal } = position
          return (
            <div className="choice" key={id}>
              <a href={`#play/${id}`}>
                <Preview fen={fen} />
                <span className="details">
                  <span className="position-badges">
                    {showObjective && (
                      <span className={'badge ' + goal}>
                        {goal === 'win' ? (
                          <>
                            <Trophy />
                            Win
                          </>
                        ) : (
                          <>
                            <Shield />
                            Draw
                          </>
                        )}
                      </span>
                    )}
                    <DifficultyBadge difficulty={position.difficulty} />
                  </span>
                  <b>{title}</b>
                  <span>
                    {fen.split(' ')[1] === 'w' ? 'White' : 'Black'} to move ·{' '}
                    {position.times.hard}s
                  </span>
                </span>
              </a>
              <Completed id={id} title={title} progress={progress} />
            </div>
          )
        })}
      </div>
    </section>
  )
}
