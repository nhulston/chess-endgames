import { createElement } from 'react'
import { DEFAULT_POSITION } from 'chess.js'
import { read } from '@lichess-org/chessground/fen'
import {
  ChevronRight,
  Settings,
  Shuffle,
  Trophy,
  Shield,
  Zap,
} from 'lucide-react'
import { PositionDialog } from './PositionDialog'
import { positions, randomPosition, type Position } from './positions'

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
  settings,
}: {
  play: (position: Position) => void
  settings: () => void
}) {
  return (
    <>
      <header>
        <nav className="library-nav">
          <strong>
            <Zap fill="currentColor" />
            Endrush
          </strong>
          <span className="subtitle">Blitz trainer</span>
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
          <div>
            <h1>Endgame library</h1>
            <p>
              Stockfish moves after two seconds. Your clock starts when the move
              lands.
            </p>
          </div>
          <button className="restart" onClick={() => play(randomPosition())}>
            <Shuffle />
            Random position
          </button>
        </div>
        {[...new Set(positions.map((p) => p.category))].map((category) => (
          <section key={category}>
            <h2>{category}</h2>
            <div className="choices">
              {positions
                .filter((p) => p.category === category)
                .map((position) => {
                  const { fen, title, goal } = position
                  return (
                    <a key={position.id} href={`#play/${position.id}`}>
                      <Preview fen={fen} />
                      <span className="details">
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
                        <b>{title}</b>
                        <span>
                          {fen.split(' ')[1] === 'w' ? 'White' : 'Black'} to
                          move · {position.times.hard}s
                        </span>
                      </span>
                      <ChevronRight />
                    </a>
                  )
                })}
            </div>
          </section>
        ))}
      </main>
    </>
  )
}
