import { expect, test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { Chess } from 'chess.js'
import { probe, type Tables } from '../../src/engine/syzygy'
import { planDefense, decide, type Turn } from '../../src/engine/decision'
import { search } from './stockfish'
import { board, startFen, expectStatus } from './board'
import { replay } from './replay'

let tables: Tables
export function outcome(fen: string) {
  tables ??= new WebAssembly.Instance(
    new WebAssembly.Module(
      readFileSync(new URL('../../src/engine/syzygy.wasm', import.meta.url)),
    ),
  ).exports as Tables
  return probe(tables, fen)
}

type Scenario = {
  fen: string
  moves?: string
  play?: string[]
  avoid?: string[]
  // Also exercise the board with Stockfish suggesting this move.
  browser?: {
    stockfish: string
    score?: string
    goal?: 'Win' | 'Hold draw'
    check?: (page: Page) => Promise<void>
  }
}

export function turn(position: Chess, remaining = 30000): Turn {
  const moves = position.history({ verbose: true })
  return {
    fen: position.fen(),
    moves,
    previous: moves.at(-2)?.lan,
    remaining,
    forced: position.moves().length === 1,
  }
}

export function opponent(name: string, scenario: Scenario) {
  const { fen, moves = '', play, avoid = [], browser } = scenario
  const position = replay(moves, fen)
  const state = turn(position)
  const at = state.fen
  const score = browser?.score ?? 'cp -120'
  const best = browser && new Chess(at).move(browser.stockfish).lan

  function check(choices: string[]) {
    const legal = position.moves()
    expect(choices.length).toBeGreaterThan(0)
    expect(play?.length || avoid.length).toBeTruthy()
    for (const san of [...(play ?? []), ...avoid]) expect(legal).toContain(san)
    for (const san of choices) {
      if (play) expect(play).toContain(san)
      expect(avoid).not.toContain(san)
    }
  }

  test(name, () => {
    const root = best ?? position.moves({ verbose: true })[0].lan
    const plan = planDefense(state, search({ [root]: score }), root, outcome)
    const { traps, chosen } = decide(plan, 0.5)
    expect(traps, 'Expected draw or loss at ' + at).toBeDefined()
    check(traps!.filter((l) => l.weight > 0).map((l) => l.san))
    check([new Chess(at).move(chosen).san])
  })

  if (!browser || !best) return
  test('board: ' + name, { tag: '@browser' }, async ({ page }) => {
    // Replay the final exchange on the board, and the full line in the ranking test.
    const last = state.moves.at(-1)
    if (!last) throw new Error('Browser cases need a player move')
    const move = await board(page, [{ move: best, score }])
    await startFen(page, last.before, browser.goal)
    if (last.color === 'b') await page.getByTitle('Flip board').click()
    await move(last.from + last.to)
    const rows = page.locator('.row button')
    await expect(rows).toHaveCount(2)
    await expect(rows.first()).toHaveText(last.san)
    check([await rows.last().innerText()])
    await expectStatus(page)
    await browser.check?.(page)
  })
}
