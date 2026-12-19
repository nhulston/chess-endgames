import {
  setting,
  button,
  expectStatus,
  board,
  square,
  loadFen,
  pausedBoard,
  startFen,
} from './support/board'
import { test, expect, type Page } from '@playwright/test'
import { Chess } from 'chess.js'

async function analysisGame(page: Page, dialog = false) {
  const scope = dialog ? page.getByRole('dialog') : page
  const link = scope.getByRole('link', { name: 'Analyze on Lichess' })
  await expect(link).toHaveAttribute('target', '_blank')
  const url = new URL((await link.getAttribute('href'))!)
  expect(url.origin).toBe('https://lichess.org')
  expect(url.pathname).toMatch(/^\/analysis\/pgn\//)
  expect(url.hash).toBe('#last')
  const game = new Chess()
  game.loadPgn(
    decodeURIComponent(url.pathname.slice('/analysis/pgn/'.length))
      .replaceAll('_', ' ')
      .replaceAll('+', ' '),
  )
  return game
}

for (const action of ['click', 'drag']) {
  test(`pending ${action} can capture after a reply`, async ({ page }) => {
    const move = await pausedBoard(page, ['d7d5'])
    await move('e2e4', 30)
    const origin = await square(page, 'e4')
    const target = await square(page, 'd5')
    if (action === 'drag') {
      await page.mouse.move(...origin)
      await page.mouse.down()
      await page.mouse.move(...target)
    } else await page.mouse.click(...origin)
    await page.clock.runFor(40)
    const active = page.locator(
      action === 'drag' ? 'piece.dragging' : 'square.selected:visible',
    )
    await expect(active).toHaveCount(1)
    await page.clock.runFor(2500)
    await expect(page.getByText('d5', { exact: true })).toBeVisible()
    await page.clock.runFor(40)
    await expect(active).toHaveCount(1, { timeout: 500 })
    if (action === 'drag') await page.mouse.up()
    else await page.mouse.click(...target)
    await page.clock.runFor(30)
    await expect(page.getByText('exd5')).toBeVisible()
  })
}

test('capture clears the selected piece', async ({ page }) => {
  const move = await pausedBoard(page, ['d7d5', 'd5e4'])
  await move('e2e4', 2500)
  await expect(page.getByText('d5', { exact: true })).toBeVisible()
  await page.clock.runFor(40)
  await move('g1f3', 30)
  await page.mouse.click(...(await square(page, 'e4')))
  await page.clock.runFor(30)
  await expect(page.locator('square.selected:visible')).toHaveCount(1)
  await page.clock.runFor(2500)
  await expect(page.getByText('dxe4')).toBeVisible()
  await page.clock.runFor(40)
  await expect(page.locator('square.selected:visible')).toHaveCount(0)
})

test('Stockfish, clocks and restart', async ({ page }) => {
  const move = await board(page)
  await move('e2e4')
  await expectStatus(page)
  await expect(page.getByLabel('Your time')).not.toHaveText('00:40.0')
  const opponent = page.getByLabel('Opponent time')
  await expect(opponent).not.toHaveText('00:40.0')
  await expect(opponent).toHaveAttribute('data-running', 'false')
  await page.getByText('Restart game').click()
  await expect(page.getByLabel('Your time')).toHaveText('00:40.0')
  await expectStatus(page)
})

test('board marks clear after either side moves', async ({ page }) => {
  const move = await pausedBoard(page, ['e7e5'])
  const marks = page.locator('cg-board square.marked:visible')
  const arrows = page.locator('.cg-shapes line')
  async function draw() {
    await page.mouse.click(...(await square(page, 'e4')), { button: 'right' })
    await page.mouse.move(...(await square(page, 'g1')))
    await page.mouse.down({ button: 'right' })
    await page.mouse.move(...(await square(page, 'f3')))
    await page.mouse.up({ button: 'right' })
    await page.clock.runFor(40)
  }
  async function check(count: number) {
    await expect(marks).toHaveCount(count)
    await expect(arrows).toHaveCount(count)
  }
  await draw()
  await check(1)
  await draw()
  await check(0)
  await draw()
  await move('e2e4', 40)
  await check(0)
  await draw()
  await check(1)
  await page.clock.runFor(2500)
  await expect(page.getByText('e5', { exact: true })).toBeVisible()
  await check(0)
})

test('opening premoves wait and cost 100 ms', async ({ page }) => {
  const move = await pausedBoard(page, ['e5d5'])
  await page.getByText('Library').click()
  await page.getByText('Two rooks').click()
  await expectStatus(page, 'Opponent’s move')
  await move('a1a6', 100)
  await expect(page.locator('.queue')).toHaveText('Premoves (1)')
  await page.keyboard.press('Escape')
  await expect(page.locator('.queue')).toHaveCount(0)
  await move('a1a6', 1500)
  await expect(page.locator('piece.anim.black.king')).toHaveCount(1)
  await expect(page.locator('.row')).toHaveCount(0)
  await expect(page.getByLabel('Your time')).toHaveText('00:12.0')
  await page.clock.runFor(150)
  await expect(page.locator('.row')).toHaveText(['1.Kxe5', '2.Ra6'])
  await expect(page.getByLabel('Your time')).toHaveText('00:11.9')
  await expect(page.locator('.queue')).toHaveCount(0)
})

test('opening captures cancel invalid premoves', async ({ page }) => {
  const move = await pausedBoard(page)
  await page.getByText('Library').click()
  await page.getByText('The opposition').click()
  await expectStatus(page, 'Opponent’s move')
  await move('e7e8', 100)
  await expect(page.locator('.queue')).toHaveText('Premoves (1)')
  await page.clock.runFor(1999)
  await expect(page.locator('.queue')).toHaveCount(0)
  await expect(page.locator('.row')).toHaveText('1.Kxe7')
  await expectStatus(page)
  await expect(page.getByLabel('Your time')).toHaveText('00:29.7')
})

test('two legal premoves take a tenth each', async ({ page }) => {
  const move = await pausedBoard(page, ['e7e5', 'b8c6'])
  for (const lan of ['e2e4', 'g1f3', 'f1c4']) await move(lan, 20)
  await expect(page.locator('.queue')).toHaveText('Premoves (2)')
  expect((await analysisGame(page)).history()).toEqual(['e4'])
  await page.clock.runFor(2500)
  await expect(page.getByText('Nf3')).toBeVisible()
  await page.clock.runFor(2500)
  await expect(page.getByText('Bc4')).toBeVisible()
  await expect(page.getByLabel('Your time')).toHaveText('00:39.8')
  const game = await analysisGame(page)
  expect(game.history()).toEqual(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4'])
})

for (const left of [100, 150]) {
  test(`100 ms premove with ${left} ms left`, async ({ page }) => {
    const move = await pausedBoard(page, ['e7e5', 'b8c6'])
    await move('e2e4', 30)
    await expectStatus(page, 'Opponent’s move')
    await page.clock.fastForward(2500)
    await expectStatus(page)
    // Chessground delivers the move one millisecond after the click.
    await page.clock.fastForward(40000 - left - 1)
    await move('g1f3', 30)
    await move('f1c4', 30)
    await expect(page.locator('.queue')).toHaveText('Premoves (1)')
    await page.clock.runFor(2500)
    const game = await analysisGame(page)
    if (left === 100) {
      await expectStatus(page, 'Time’s up')
      expect(game.history()).toEqual(['e4', 'e5', 'Nf3', 'Nc6'])
    } else {
      await expectStatus(page, 'Opponent’s move')
      await expect(page.getByLabel('Your time')).toHaveText('00:00.1')
      expect(game.history()).toEqual(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4'])
    }
  })
}

test('invalid premoves clear the queue and start time', async ({ page }) => {
  const move = await pausedBoard(page, ['e7e5'])
  for (const lan of ['e2e4', 'e4e5', 'g1f3']) await move(lan, 20)
  await expect(page.locator('.queue')).toHaveText('Premoves (2)')
  await page.clock.runFor(2500)
  await expectStatus(page)
  await expect(page.locator('.queue')).toHaveCount(0)
  await expect(page.getByLabel('Your time')).not.toHaveText('00:40.0')
})

test('promotes to a queen', async ({ page }) => {
  const move = await board(page, ['h7h5', 'h5h4', 'h4h3', 'h3g2'])
  for (const lan of ['a2a4', 'a4a5', 'a5a6', 'a6b7']) {
    await move(lan)
    await expectStatus(page)
  }
  await move('b7a8')
  await expect(page.getByText('bxa8=Q')).toBeVisible()
})

test('cancel a premove and flag on the next turn', async ({ page }) => {
  await page.clock.install()
  const move = await board(page, ['e7e5'])
  await move('e2e4')
  await move('g1f3')
  await expect(page.locator('.queue')).toBeVisible()
  await page.locator('cg-board').click({ button: 'right' })
  await expect(page.locator('.queue')).toHaveCount(0)
  await expect(page.locator('square.marked:visible')).toHaveCount(0)
  await expectStatus(page)
  await page.clock.fastForward(41000)
  await expectStatus(page, 'Time’s up')
  await expect(page.getByLabel('Your time')).toHaveText('00:00.0')
})

test('double pushes show a dot on the last move', async ({ page }) => {
  const move = await board(page, ['e4f5'])
  await startFen(page, '8/p7/8/8/4k3/8/P3P3/7K w - - 0 1')
  await move('h1g1')
  await expect(page.getByText('Kf5', { exact: true })).toBeVisible()
  await page.mouse.click(...(await square(page, 'e2')))
  await expect(page.locator('square.move-dest:visible')).toHaveCount(2)
  await expect(page.locator('square.last-move.move-dest:visible')).toHaveCSS(
    'background-image',
    /radial-gradient/,
  )
  await page.mouse.click(...(await square(page, 'e4')))
  await expect(page.getByText('e4+', { exact: true })).toBeVisible()
})

test('forced replies still cost time', async ({ page }) => {
  await page.clock.install()
  const move = await board(page, ['h8h7'])
  await startFen(page, '7k/8/5K2/8/8/8/R7/8 w - - 0 1')
  await page.clock.pauseAt(
    new Date(await page.evaluate(() => Date.now() + 1000)),
  )
  await move('a2a8', 100)
  await expectStatus(page, 'Opponent’s move')
  await page.clock.runFor(240)
  await expectStatus(page)
  await expect(page.getByLabel('Opponent time')).not.toHaveText('00:40.0')
})

test('Black promotes and restarts from a FEN', async ({ page }) => {
  const move = await board(page)
  await loadFen(page, '7k/8/8/8/8/8/p7/7K b - - 0 37')
  await expect(page.locator('.orientation-black')).toBeVisible()
  await expectStatus(page)
  await expect(page.getByText('Black', { exact: true })).toBeVisible()
  await move('h7h8')
  await expect(page.locator('.row').first()).toHaveText('37.a1=Q+')
  await expectStatus(page)
  await expect(page.locator('.row')).toHaveCount(2)
  await page.getByText('Restart game').click()
  await expect(page.locator('piece.black.pawn')).toHaveCount(1)
  await expect(page.getByLabel('Your time')).toHaveText('00:40.0')
  await page.getByText('Load FEN').click()
  await page.getByText('Standard position').click()
  await button(page, 'Load position').click()
  await expect(page.locator('.orientation-white')).toBeVisible()
  await expect(page.locator('cg-board piece')).toHaveCount(32)
})

test('invalid FEN and halfmove clock handling', async ({ page }) => {
  const move = await board(page)
  await loadFen(page, 'invalid')
  await expect(page.getByRole('alert')).toContainText('Invalid FEN')
  await page.keyboard.press('Escape')
  await expect(page.locator('cg-board piece')).toHaveCount(32)
  await startFen(page, '7k/8/8/8/8/8/R7/7K w - - 99 15')
  await move('a2a3')
  await expectStatus(page, 'Draw by 50-move rule')
  await loadFen(page, '7k/6Q1/5K2/8/8/8/8/8 b - - 0 15')
  await expectStatus(page, 'Stockfish won by checkmate')
})

test('premoves cannot influence Maia or bot scores', async ({ page }) => {
  const move = await board(page, ({ data, position, info, best }) => {
    if (!data.startsWith('go ')) return
    if (!data.includes('searchmoves')) {
      return setTimeout(() => {
        info('e7e5 g1f3', 'cp 0')
        info('c7c5 g1f3', 'cp 0', 12, 2)
        info('g7g5 g1f3', 'cp -25', 12, 3)
        best('e7e5')
      }, 200)
    }
    const moves = data.split('searchmoves ')[1].split(' ')
    moves.forEach((m, i) =>
      info(m, i && position.endsWith('e7e5') ? 'cp -300' : 'cp 0', 9, i + 1),
    )
    best(moves[0])
  })
  await page.keyboard.press('Control+d')
  await expect(page.locator('.prediction').first()).toBeVisible({
    timeout: 15000,
  })
  await page.keyboard.press('Control+d')
  await move('e2e4')
  await expectStatus(page)
  await page.keyboard.press('Control+d')
  const rows = page.locator('.defenses tbody tr')
  await expect(rows).toHaveCount(2)
  const baseline = await rows.allTextContents()
  expect(
    parseFloat(await rows.first().locator('td').nth(2).innerText()),
  ).toBeGreaterThan(0)
  await page.getByText('Restart game').click()
  await expectStatus(page)
  await move('e2e4')
  await move('e4d5')
  await expect(page.getByText(/Premoves \(1\)/)).toBeVisible()
  await expectStatus(page)
  await expect(rows).toHaveCount(2)
  expect(await rows.allTextContents()).toEqual(baseline)
})

const pawnEnding = '8/4k3/8/4K3/8/4P3/8/8 w - - 0 1'

test('deep review verifies a lost win without Syzygy', async ({ page }) => {
  await page.route(/syzygy.*wasm/, (route) => route.abort())
  const move = await board(page, ({ data, position, multiPV, info, best }) => {
    if (!data.startsWith('go')) return
    const review = data === 'go movetime 1000'
    if (multiPV !== (review ? 1 : 5)) throw Error('Wrong MultiPV')
    const cp = review ? (position.endsWith('e5e4') ? 0 : -300) : -55
    info('e7d6', 'cp ' + cp, 14)
    best('e7d6')
  })
  await startFen(page, pawnEnding, 'Win')
  await expect(page.getByText('Convert the win')).toBeVisible()
  await move('e5e4')
  await expectStatus(page, 'Failed · Winning advantage lost')
  await expect(page.locator('.row')).toHaveText('1.Ke4')
  await page.getByText('Retry').click()
  await expectStatus(page)
  await expect(page.getByText('Convert the win')).toBeVisible()
  await move('e5f5')
  await expectStatus(page)
})

const fortress = 'k7/1p6/1P6/KP6/8/1P5q/P7/8 w - - 2 9'

test('Syzygy catches a lost win before the reply', async ({ page }) => {
  const move = await board(page, [])
  await startFen(page, pawnEnding, 'Win')
  await move('e5e4')
  await expectStatus(page, 'Failed · Winning advantage lost')
  await expect(page.locator('.row')).toHaveText('1.Ke4')
  await expect(page.getByLabel('Opponent time')).toHaveText('00:40.0')
})

test('Syzygy overrides a false draw at 12.Qf6+', async ({ page }) => {
  const move = await board(page, ({ data, info, best }) => {
    if (!data.startsWith('go')) return
    info('f1g2', 'cp 0', 18)
    best('f1g2')
  })
  await startFen(page, '1K6/8/8/8/3Q4/8/4p3/5k2 w - - 21 12', 'Win')
  await move('d4f6')
  // Both king retreats leave White a winning continuation.
  await expect(page.locator('.row')).toHaveText(/^12\.Qf6\+Kg[12]$/)
  await expectStatus(page)
})

test('interrupted searches still catch losing Ka4', async ({ page }) => {
  const move = await board(page, ({ data, info, best }) => {
    if (data === 'go movetime 250') {
      info('h3c3', 'cp 800')
      info('h3d3', 'cp 900 lowerbound', 13)
      best('h3d3')
    }
    if (data === 'go movetime 1000') {
      info('h3c3', 'mate 6', 20)
      best('h3c3')
    }
  })
  await startFen(page, fortress, 'Hold draw')
  await move('a5a4')
  await expectStatus(page, 'Failed · Losing position')
  const game = await analysisGame(page, true)
  expect(game.history()).toEqual(['Ka4'])
})

test('undo a losing 9.Ka4 and draw with 9.a4', async ({ page }) => {
  const move = await board(page)
  await startFen(page, fortress, 'Hold draw')
  await move('a5a4')
  await expectStatus(page, 'Failed · Losing position')
  await page.getByRole('dialog').getByText('Undo last move').click()
  await expectStatus(page)
  await expect(page.locator('.row')).toHaveCount(0)
  await move('a2a4')
  await expect(page.locator('.row')).toContainText('a4')
  await expectStatus(page)
  const game = await analysisGame(page)
  expect(game.history()[0]).toBe('a4')
  expect(game.history()).toHaveLength(2)
})

test('Syzygy catches a losing Réti pawn push', async ({ page }) => {
  const move = await board(page)
  await page.getByText('Library').click()
  await page.getByText('Réti’s study').click()
  await expect(page.getByText('Hold the draw')).toBeVisible()
  await expectStatus(page)
  await move('c6c7')
  await expectStatus(page, 'Failed · Losing position')
  const replay = await analysisGame(page, true)
  expect(replay.history()).toEqual(['h5', 'c7'])
  expect(replay.fen()).toBe('7K/2P5/k7/7p/8/8/8/8 b - - 0 2')
  await page.keyboard.press('Escape')
  await button(page, 'Undo last move').click()
  await expectStatus(page)
  const restored = await analysisGame(page)
  expect(restored.history()).toEqual(['h5'])
  await move('c6c7')
  await expectStatus(page, 'Failed · Losing position')
  await page.getByRole('dialog').getByText('Random position').click()
  await expectStatus(page)
  await expect(page).not.toHaveURL(/#play\/reti-study$/)
})

test('a bot reply can finish the 20-move draw', async ({ page }) => {
  const move = await board(page, ['h8g8'])
  await page.evaluate(() => {
    document.cookie = 'mate-r=0; Path=/'
  })
  await page.reload()
  await startFen(page, '7k/8/8/8/8/8/R7/7K w - - 38 20', 'Hold draw')
  await expect(page.locator('.goal')).toContainText('19/20')
  await move('a2a3')
  await expectStatus(page, 'Draw successful')
  await expect(page.locator('.row')).toHaveText('20.Ra3Kg8')
})

test('pawn moves and captures reset the draw target', async ({ page }) => {
  const move = await board(page, ['h8g8', 'h8g8', 'h8g8', 'h8g8'])
  await page.evaluate(() => {
    document.cookie = 'mate-r=0; Path=/'
  })
  await page.reload()
  for (const goal of [undefined, 'Win'] as const) {
    await startFen(page, '7k/8/8/8/8/8/R7/7K w - - 39 20', goal)
    await move('a2a3')
    await expectStatus(page)
  }
  for (const fen of [
    '7k/8/8/8/8/8/P7/7K w - - 39 20',
    '7k/1p6/8/8/8/n7/R7/7K w - - 39 20',
  ]) {
    await startFen(page, fen, 'Hold draw')
    await move('a2a3')
    await expectStatus(page)
    await expect(page.locator('.goal')).toContainText('0/20')
  }
})

test('50-move draws and mate take priority', async ({ page }) => {
  const move = await board(page)
  await loadFen(page, '7k/8/8/8/8/8/R7/7K w - - 99 15', 'Hold draw')
  await expect(page.getByText('Hold the draw')).toBeVisible()
  await expectStatus(page)
  await move('a2a3')
  await expectStatus(page, 'Draw successful')
  await expect(
    page.getByRole('heading', { name: 'Draw successful' }),
  ).toBeVisible()
  await expect(page.locator('.celebrate')).toBeVisible()
  await page.keyboard.press('Escape')
  await startFen(page, '7k/8/5KQ1/8/8/8/8/8 w - - 0 1', 'Win')
  await move('g6g7')
  await expectStatus(page, 'Passed · You won by checkmate')
  const replay = await analysisGame(page, true)
  expect(replay.isCheckmate()).toBe(true)
})

test('settings keep time running and save sound', async ({ page }) => {
  const move = await board(page, ['e7e5'])
  await move('e2e4')
  await expectStatus(page)
  await page.getByTitle('Settings').click()
  const sound = setting(page, 'Move sounds')
  await expect(sound).toBeChecked()
  await sound.uncheck()
  const clock = page.getByLabel('Your time')
  const before = await clock.innerText()
  await expect(clock).not.toHaveText(before)
  await page.getByText('Save settings').click()
  await expect(page.locator('.row')).toHaveText('1.e4e5')
  await expectStatus(page)
  await page.reload()
  await page.getByTitle('Settings').click()
  await expect(sound).not.toBeChecked()
})

test('opponent flags and both clocks reset', async ({ page }) => {
  await page.clock.install()
  const move = await board(page, [])
  await startFen(page, pawnEnding, 'Win')
  const bot = page.getByLabel('Opponent time')
  await expect(bot).toHaveText('00:40.0')
  await move('e5f5')
  await expect(bot).toHaveAttribute('data-running', 'true')
  await page.clock.fastForward(41000)
  await expectStatus(page, 'Passed · You won on time')
  await expect(bot).toHaveText('00:00.0')
  await expect(page.getByLabel('Your time')).toHaveText('00:40.0')
  const primary = page.locator('.result button.restart')
  await expect(primary).toHaveText('Random position')
  const retry = page.locator('.result button.restart + button')
  await expect(retry).toHaveText('Retry')
  await retry.click()
  await expect(bot).toHaveText('00:40.0')
})

test('disable the opponent clock across reloads', async ({ page }) => {
  await page.clock.install()
  const move = await board(page, [])
  await move('e2e4')
  await page.getByTitle('Settings').click()
  const toggle = setting(page, 'Opponent clock')
  await expect(toggle).toBeChecked()
  await toggle.uncheck()
  await page.getByText('Save settings').click()
  await expect(page.getByLabel('Opponent time')).toHaveCount(0)
  await page.clock.fastForward(41000)
  await expectStatus(page, 'Opponent’s move')
  await page.reload()
  await page.getByTitle('Settings').click()
  await expect(toggle).not.toBeChecked()
})

test('a capturable queen cannot auto-complete', async ({ page }) => {
  const move = await board(page, ['b7a8'])
  await startFen(page, '8/Pk5P/8/8/8/8/8/4K3 w - - 0 1', 'Win')
  await move('a7a8')
  await expect(page.locator('.row')).toHaveText('1.a8=Q+Kxa8')
  await expectStatus(page)
  await move('h7h8')
  await expectStatus(page, 'Passed · Basic checkmate auto-completed')
})

test('Syzygy checks promotions for both goals', async ({ page }) => {
  const move = await board(page)
  for (const goal of ['Win', 'Hold draw'] as const) {
    await startFen(page, '7k/P7/8/8/8/8/8/K7 w - - 0 1', goal)
    await move('a7a8')
    await expectStatus(page, 'Passed · Basic checkmate auto-completed')
    await expect(page.locator('.row')).toHaveText('1.a8=Q+')
    await page.keyboard.press('Escape')
  }
})

test('save and reset basic mate times', async ({ page }) => {
  const move = await board(page)
  const open = button(page, 'Auto-complete basic checkmates')
  await page.getByTitle('Settings').click()
  await open.click()
  const queen = page.getByLabel('Queen seconds', { exact: true })
  const rook = page.getByLabel('Rook seconds', { exact: true })
  await expect(page.getByLabel('Bishop + knight seconds')).toHaveValue('')
  await expect(queen).toHaveValue('10')
  await queen.fill('41')
  await rook.clear()
  await page.getByText('Done', { exact: true }).click()
  await page.getByText('Save settings').click()
  await page.reload()
  await page.getByTitle('Settings').click()
  await open.click()
  await expect(queen).toHaveValue('41')
  await expect(rook).toHaveValue('')
  await page.getByText('Reset defaults').click()
  await expect(queen).toHaveValue('10')
  await page.keyboard.press('Escape')
  await page.getByText('Save settings').click()
  await startFen(page, '7k/P7/8/8/8/8/8/K7 w - - 0 1', 'Win')
  await move('a7a8')
  await expectStatus(page)
})

test('undo restores both clocks and locks play for 1s', async ({ page }) => {
  await page.clock.install()
  const move = await board(page, ['e7e5'])
  await startFen(page, new Chess().fen(), 'Win')
  await move('e2e4')
  await expect(page.locator('.row')).toHaveText('1.e4e5')
  await expectStatus(page)
  await page.clock.fastForward(41000)
  const dialog = page.getByRole('dialog')
  await expect(dialog).toHaveText(/Challenge failed/)
  await page.clock.pauseAt(
    new Date(await page.evaluate(() => Date.now() + 1000)),
  )
  await dialog.getByRole('button', { name: 'Undo last move' }).click()
  await expect(dialog).toHaveCount(0)
  await expectStatus(page, '')
  const clock = page.getByLabel('Your time')
  await expect(clock).toHaveText('00:40.0')
  await expect(page.getByLabel('Opponent time')).toHaveText('00:40.0')
  await page.clock.runFor(500)
  await move('d2d4', 499)
  await expect(page.locator('.row')).toHaveCount(0)
  await expect(clock).toHaveAttribute('data-running', 'false')
  await expectStatus(page, '')
  await page.clock.runFor(1)
  await expectStatus(page)
  await expect(clock).toHaveAttribute('data-running', 'true')
  await page.clock.runFor(200)
  await expect(clock).toHaveText('00:39.8')
  await move('d2d4', 2500)
  await expect(page.locator('.row')).toHaveText('1.d4e5')
})

test('H and S show the same winning move', async ({ page }) => {
  const move = await board(page)
  await startFen(page, '7k/8/5KQ1/8/8/8/8/8 w - - 0 1')
  const hint = page.locator('cg-board square.hint:visible')
  const arrows = page.locator('.cg-shapes line')
  await page.getByTitle('Settings').click()
  await expect(page.locator('.shortcut-help')).toContainText('On your turn')
  await page.keyboard.press('h')
  await page.keyboard.press('Escape')
  await page.mouse.click(...(await square(page, 'b2')), { button: 'right' })
  await page.keyboard.press('h')
  await expect(hint).toBeVisible()
  expect(await hint.evaluate((el) => Reflect.get(el, 'cgKey'))).toBe('g6')
  await expect(arrows).toHaveCount(0)
  await page.keyboard.press('s')
  await expect(page.locator('.cg-shapes [cgHash*="g6,g7"] line')).toHaveCount(1)
  await expect(page.locator('square.marked:visible')).toHaveCount(1)
  await expect(page.locator('.row')).toHaveCount(0)
  await move('g6g7')
  await expectStatus(page, 'You won by checkmate')
  await expect(hint).toHaveCount(0)
  await expect(arrows).toHaveCount(0)
})

test('Black’s solution clears after moving', async ({ page }) => {
  const move = await board(page)
  await startFen(page, '7K/8/5kq1/8/8/8/8/8 b - - 0 1')
  await page.keyboard.press('s')
  await expect(page.locator('.cg-shapes [cgHash*="g6,g7"] line')).toHaveCount(1)
  await page.getByTitle('Flip board').click()
  await expect(page.locator('.cg-shapes [cgHash*="g6,g7"] line')).toHaveCount(1)
  await move('g6g7')
  await expectStatus(page, 'You won by checkmate')
  await expect(page.locator('.cg-shapes line')).toHaveCount(0)
})

test('solutions update live until Escape or play', async ({ page }) => {
  const move = await board(page, ({ data, info }) => {
    if (!data.startsWith('go infinite')) return
    info('e2e4 e7e5', 'cp 20', 10)
    setTimeout(() => info('d2d4 d7d5', 'cp 25', 18), 700)
  })
  await page.keyboard.press('s')
  await expect(page.locator('.cg-shapes [cgHash*="e2,e4"] line')).toHaveCount(1)
  await expect(page.locator('.cg-shapes [cgHash*="d2,d4"] line')).toHaveCount(1)
  await expect(page.locator('.cg-shapes line')).toHaveCount(1)
  await page.keyboard.press('h')
  const hint = page.locator('square.hint:visible')
  await expect(hint).toHaveJSProperty('cgKey', 'd2')
  await page.keyboard.press('Escape')
  await expect(hint).toHaveCount(0)
  await page.keyboard.press('s')
  await expect(page.locator('.cg-shapes line')).toHaveCount(1)
  await move('e2e4')
  await expectStatus(page, 'Opponent’s move')
  await page.keyboard.press('s')
  await expect(page.locator('.cg-shapes line')).toHaveCount(0)
})

test('saved progress can be cleared from either page', async ({ page }) => {
  // Keep the scripted ladder mate independent of tablebase move selection.
  await page.route(/syzygy.*wasm/, (route) => route.abort())
  const move = await board(page, ['e5d5', 'd5c4', 'c4d3', 'd3e2', 'e2f1'])
  async function ladderMate() {
    for (const lan of ['a1a6', 'b1b5', 'a6a4', 'b5b3', 'a4a2', 'b3b1']) {
      await expectStatus(page)
      await move(lan)
    }
    await expect(
      page.getByText('You won by checkmate', { exact: true }),
    ).toBeVisible()
  }
  await page.getByText('Library').click()
  const check = page.getByRole('checkbox', {
    name: 'Two rooks completed',
  })
  await page.getByText('Two rooks').click()
  await expect(check).not.toBeChecked()
  await ladderMate()
  await page.keyboard.press('Escape')
  await expect(check).toBeChecked()
  await page.reload()
  await expect(check).toBeChecked()
  await check.click()
  await expect(check).not.toBeChecked()
  await ladderMate()
  await page.getByText('Back to library').click()
  await expect(check).toBeChecked()
  await check.click()
  await expect(page.getByText('Endgame library')).toBeVisible()
  await page.reload()
  await expect(check).not.toBeChecked()
})

test('hints and evaluation share an analysis worker', async ({ page }) => {
  const workers: string[] = []
  page.on('worker', (worker) => {
    if (worker.url().includes('stockfish')) workers.push(worker.url())
  })
  const move = await board(page, ({ data, analyses, info, best }) => {
    if (data === 'go infinite') {
      info('e2e4', analyses === 1 ? 'cp 23' : 'cp 99', 10)
      setTimeout(() => info('d2d4', 'cp 52', 15), 1500)
    }
    if (data === 'stop') best('e2e4')
    if (data === 'go movetime 250') best('e7e5')
  })
  await page.getByTitle('Settings').click()
  await setting(page, 'Show evaluation bar while playing').check()
  await page.getByText('Save settings').click()
  const bar = page.getByRole('meter')
  await expect(bar).toHaveText('+0.2')
  await page.keyboard.press('s')
  await expect(page.locator('.cg-shapes [cgHash*="e2,e4"] line')).toHaveCount(1)
  await expect(bar).toHaveText('+0.5')
  await expect(page.locator('.cg-shapes [cgHash*="d2,d4"] line')).toHaveCount(1)
  expect(workers).toHaveLength(2)
  await move('e2e4')
  await expect(page.locator('.cg-shapes line')).toHaveCount(0)
  await expect(page.locator('.row')).toHaveText('1.e4e5')
  expect(workers).toHaveLength(2)
})

test('idle cutoff and unrestricted promotion scores', async ({ page }) => {
  const commands: string[] = []
  page.on('console', (msg) => {
    if (msg.text().startsWith('analysis:')) commands.push(msg.text().slice(9))
  })
  await board(page, ({ data, info, best }) => {
    if (data === 'stop') {
      console.log('analysis:stop')
      best('a7a8n')
    }
    if (data === 'go infinite') info('a7a8n', 'mate 3', 15)
    if (data.startsWith('go infinite searchmoves')) {
      console.log('analysis:' + data)
      info('e1d2', 'cp 35', 15)
    }
  })
  await startFen(page, '7k/P7/8/8/8/8/8/4K3 w - - 0 1')
  await page.getByTitle('Settings').click()
  await setting(page, 'Show evaluation bar while playing').check()
  await page.getByText('Save settings').click()
  const bar = page.getByRole('meter')
  await expect(bar).toHaveText('+M3')
  await expect.poll(() => commands[0]).toBe('stop')
  await page.keyboard.press('s')
  await expect(page.locator('.cg-shapes [cgHash*="e1,d2"] line')).toHaveCount(1)
  expect(commands[1]).toContain('a7a8q')
  expect(commands[1]).not.toMatch(/a7a8[rbn]/)
  await expect(bar).toHaveText('+M3')
})

test('review follows live play without pausing', async ({ page }) => {
  const move = await board(page, ['e7e5', 'b8c6'])
  await move('e2e4')
  await expect(page.locator('.row')).toHaveText('1.e4')
  await page.keyboard.press('ArrowLeft')
  await expect(page.getByText('Back to live')).toBeVisible()
  await expect(page.locator('.row')).toHaveText('1.e4e5')
  await expect(page.getByText('Back to live')).toHaveCount(0)
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('ArrowLeft')
  const clock = page.getByLabel('Your time', { exact: true })
  const before = await clock.innerText()
  await move('d2d4')
  await expect(clock).not.toHaveText(before)
  await expect(page.locator('.row')).toHaveText('1.e4e5')
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('[aria-current="step"]')).toHaveText('e4')
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('[aria-current="step"]')).toHaveText('e5')
  await move('g1f3')
  await expect(page.locator('.row')).toHaveText(['1.e4e5', '2.Nf3Nc6'])
  await page.keyboard.press('ArrowUp')
  await expect(page.locator('[aria-current="step"]')).toHaveCount(0)
  await expect(page.getByText('Back to live')).toBeVisible()
  await page.keyboard.press('ArrowDown')
  await expect(page.locator('[aria-current="step"]')).toHaveText('Nc6')
  await expect(page.getByText('Back to live')).toHaveCount(0)
})

test('review lines and independent evaluation bars', async ({ page }) => {
  const move = await board(page)
  await startFen(page, '7k/8/5KQ1/8/8/8/8/8 w - - 0 17', 'Win')
  await expect(page.getByRole('meter')).toHaveCount(0)
  await move('g6g7')
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('ArrowLeft')
  await expect(button(page, 'Lines')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.variation')).toHaveCount(5)
  await expect(page.locator('.variation').first()).toContainText('17. Qg7#')
  await expect(page.getByRole('meter')).toHaveText('+M1')
  await button(page, 'Move history').click()
  await button(page, 'Qg7#').click()
  await button(page, 'Lines').click()
  await expect(
    page.getByText('Game over. Step back to see lines.'),
  ).toBeVisible()
  await expect(page.getByRole('meter')).toHaveText('+M0')
  await page.keyboard.press('ArrowUp')
  await expect(page.locator('.variation')).toHaveCount(5)
  await page.keyboard.press('ArrowDown')
  await expect(page.getByRole('meter')).toHaveText('+M0')
  await page.getByTitle('Settings').click()
  await setting(page, 'Show evaluation bar after drill').uncheck()
  await setting(page, 'Show evaluation bar while playing').check()
  await page.getByText('Save settings').click()
  await expect(page.getByRole('meter')).toHaveCount(0)
  await page.keyboard.press('ArrowLeft')
  await expect(page.locator('.variation')).toHaveCount(5)
  await button(page, 'Restart game').click()
  await expect(page.getByRole('meter')).toBeVisible()
  await expect(page.locator('.variation')).toHaveCount(0)
})
