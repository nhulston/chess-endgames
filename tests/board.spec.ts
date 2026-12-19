import { test, expect, type Page, type Locator } from '@playwright/test'
import { Chess } from 'chess.js'

async function analysisGame(link: Locator) {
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

async function board(page: Page, replies?: string[]) {
  if (replies)
    await page.route(/stockfish.*\.js$/, (route) =>
      route.fulfill({
        contentType: 'application/javascript',
        body: `const replies=${JSON.stringify(replies)}
      onmessage=({data})=>{
        if(data==='uci')postMessage('uciok')
        if(data==='isready')postMessage('readyok')
        if(data.startsWith('go') && replies.length){
          const move=replies.shift()
          postMessage('info depth 12 multipv 1 score cp -120 pv '+move)
          postMessage('bestmove '+move)
        }
      }`,
      }),
    )
  await page.goto('/')
  await page.getByRole('spinbutton', { name: 'Your blitz rating' }).fill('1800')
  await page.getByText('Save rating').click()
  await page.getByText('Load FEN').click()
  await page.getByRole('button', { name: 'Load position' }).click()
  await expect(page.getByRole('status')).toHaveText('Your move')
  return async (lan: string) => {
    for (const key of [lan.slice(0, 2), lan.slice(2)]) {
      await page.mouse.click(...(await square(page, key)))
      await page.waitForTimeout(12)
    }
  }
}

async function square(page: Page, key: string): Promise<[number, number]> {
  const box = (await page.locator('cg-board').boundingBox())!
  return [
    box.x + ((key.charCodeAt(0) - 96.5) * box.width) / 8,
    box.y + ((8.5 - Number(key[1])) * box.height) / 8,
  ]
}

for (const action of ['click', 'drag']) {
  test(`keep a pending ${action} across the reply and allow a new capture`, async ({
    page,
  }) => {
    await page.clock.install()
    const move = await board(page, ['d7d5'])
    await page.clock.pauseAt(new Date(Date.now() + 1000))
    await move('e2e4')
    await page.clock.runFor(30)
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

test('clear the selection when the opponent captures the selected piece', async ({
  page,
}) => {
  await page.clock.install()
  const move = await board(page, ['d7d5', 'd5e4'])
  await page.clock.pauseAt(new Date(Date.now() + 1000))
  await move('e2e4')
  await page.clock.runFor(2500)
  await expect(page.getByText('d5', { exact: true })).toBeVisible()
  await page.clock.runFor(40)
  await move('g1f3')
  await page.clock.runFor(30)
  await page.mouse.click(...(await square(page, 'e4')))
  await page.clock.runFor(30)
  await expect(page.locator('square.selected:visible')).toHaveCount(1)
  await page.clock.runFor(2500)
  await expect(page.getByText('dxe4')).toBeVisible()
  await page.clock.runFor(40)
  await expect(page.locator('square.selected:visible')).toHaveCount(0)
})

test('local Stockfish replies, clock runs, restart clears the game', async ({
  page,
}) => {
  const move = await board(page)
  await move('e2e4')
  await expect(page.getByRole('status')).toHaveText('Your move')
  await expect(page.getByLabel('Your time')).not.toHaveText('00:40.0')
  const opponent = page.getByLabel('Opponent time')
  await expect(opponent).not.toHaveText('00:40.0')
  await expect(opponent).toHaveAttribute('data-running', 'false')
  await page.getByText('Restart game').click()
  await expect(page.getByLabel('Your time')).toHaveText('00:40.0')
  await expect(page.getByRole('status')).toHaveText('Your move')
})

test('right-click marks squares and right-drag draws arrows until either side moves', async ({
  page,
}) => {
  await page.clock.install()
  const move = await board(page, ['e7e5'])
  await page.clock.pauseAt(new Date(Date.now() + 1000))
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
  await move('e2e4')
  await page.clock.runFor(40)
  await check(0)
  await draw()
  await check(1)
  await page.clock.runFor(2500)
  await expect(page.getByText('e5', { exact: true })).toBeVisible()
  await check(0)
})

test('an opening premove waits for the intro to land and costs one tenth', async ({
  page,
}) => {
  await page.clock.install()
  const move = await board(page, ['e5d5'])
  await page.clock.pauseAt(
    new Date(await page.evaluate(() => Date.now() + 1000)),
  )
  await page.getByText('Library').click()
  await page.getByText('Two rooks').click()
  await expect(page.getByRole('status')).toHaveText('Opponent’s move')
  await move('a1a6')
  await page.clock.runFor(100)
  await expect(page.locator('.queue')).toHaveText('Premoves (1)')
  await page.keyboard.press('Escape')
  await expect(page.locator('.queue')).toHaveCount(0)
  await move('a1a6')
  await page.clock.runFor(1500)
  await expect(page.locator('piece.anim.black.king')).toHaveCount(1)
  await expect(page.locator('.row')).toHaveCount(0)
  await expect(page.getByLabel('Your time')).toHaveText('00:12.0')
  await page.clock.runFor(150)
  await expect(page.locator('.row')).toHaveText(['1.Kxe5', '2.Ra6'])
  await expect(page.getByLabel('Your time')).toHaveText('00:11.9')
  await expect(page.locator('.queue')).toHaveCount(0)
})

test('the opening capture invalidates a premove and starts the clock normally', async ({
  page,
}) => {
  await page.clock.install()
  const move = await board(page)
  await page.clock.pauseAt(
    new Date(await page.evaluate(() => Date.now() + 1000)),
  )
  await page.getByText('Library').click()
  await page.getByText('The opposition').click()
  await expect(page.getByRole('status')).toHaveText('Opponent’s move')
  await move('e7e8')
  await page.clock.runFor(100)
  await expect(page.locator('.queue')).toHaveText('Premoves (1)')
  await page.clock.runFor(1999)
  await expect(page.locator('.queue')).toHaveCount(0)
  await expect(page.locator('.row')).toHaveText('1.Kxe7')
  await expect(page.getByRole('status')).toHaveText('Your move')
  await expect(page.getByLabel('Your time')).toHaveText('00:29.7')
})

test('two legal premoves take a tenth each', async ({ page }) => {
  await page.clock.install()
  const move = await board(page, ['e7e5', 'b8c6'])
  await page.clock.pauseAt(new Date(Date.now() + 1000))
  await move('e2e4')
  await page.clock.runFor(20)
  await move('g1f3')
  await page.clock.runFor(20)
  await move('f1c4')
  await page.clock.runFor(20)
  await expect(page.locator('.queue')).toHaveText('Premoves (2)')
  const analysis = page.getByRole('link', { name: 'Analyze on Lichess' })
  expect((await analysisGame(analysis)).history()).toEqual(['e4'])
  await page.clock.runFor(2500)
  await expect(page.getByText('Nf3')).toBeVisible()
  await page.clock.runFor(2500)
  await expect(page.getByText('Bc4')).toBeVisible()
  await expect(page.getByLabel('Your time')).toHaveText('00:39.8')
  expect((await analysisGame(analysis)).history()).toEqual([
    'e4',
    'e5',
    'Nf3',
    'Nc6',
    'Bc4',
  ])
})

for (const left of [100, 150]) {
  test(`legal premove with ${left} ms left charges exactly one tenth`, async ({
    page,
  }) => {
    await page.clock.install()
    const move = await board(page, ['e7e5', 'b8c6'])
    await page.clock.pauseAt(new Date(Date.now() + 1000))
    await move('e2e4')
    await page.clock.runFor(30)
    await expect(page.getByRole('status')).toHaveText('Opponent’s move')
    await page.clock.fastForward(2500)
    await expect(page.getByRole('status')).toHaveText('Your move')
    // Chessground delivers the move one millisecond after the click.
    await page.clock.fastForward(40000 - left - 1)
    await move('g1f3')
    await page.clock.runFor(30)
    await move('f1c4')
    await page.clock.runFor(30)
    await expect(page.locator('.queue')).toHaveText('Premoves (1)')
    await page.clock.runFor(2500)
    const game = await analysisGame(
      page.getByRole('link', { name: 'Analyze on Lichess' }),
    )
    if (left === 100) {
      await expect(page.getByRole('status')).toHaveText('Time’s up')
      expect(game.history()).toEqual(['e4', 'e5', 'Nf3', 'Nc6'])
    } else {
      await expect(page.getByRole('status')).toHaveText('Opponent’s move')
      await expect(page.getByLabel('Your time')).toHaveText('00:00.1')
      expect(game.history()).toEqual(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4'])
    }
  })
}

test('invalid premove clears the queue and starts the clock', async ({
  page,
}) => {
  await page.clock.install()
  const move = await board(page, ['e7e5'])
  await page.clock.pauseAt(new Date(Date.now() + 1000))
  for (const lan of ['e2e4', 'e4e5', 'g1f3']) {
    await move(lan)
    await page.clock.runFor(20)
  }
  await expect(page.locator('.queue')).toHaveText('Premoves (2)')
  await page.clock.runFor(2500)
  await expect(page.getByRole('status')).toHaveText('Your move')
  await expect(page.locator('.queue')).toHaveCount(0)
  await expect(page.getByLabel('Your time')).not.toHaveText('00:40.0')
})

test('promotes to a queen', async ({ page }) => {
  const move = await board(page, ['h7h5', 'h5h4', 'h4h3', 'h3g2'])
  for (const lan of ['a2a4', 'a4a5', 'a5a6', 'a6b7']) {
    await move(lan)
    await expect(page.getByRole('status')).toHaveText('Your move')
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
  await expect(page.getByRole('status')).toHaveText('Your move')
  await page.clock.fastForward(41000)
  await expect(page.getByRole('status')).toHaveText('Time’s up')
  await expect(page.getByLabel('Your time')).toHaveText('00:00.0')
})

async function loadFen(page: Page, fen: string, goal?: 'Win' | 'Hold draw') {
  await page.getByText('Load FEN').click()
  await page.getByLabel('FEN', { exact: true }).fill(fen)
  if (goal) await page.getByRole('button', { name: goal, exact: true }).click()
  await page.getByRole('button', { name: 'Load position' }).click()
}

test('a pawn can advance two squares onto the last move highlight with a visible dot', async ({
  page,
}) => {
  const move = await board(page, ['e4f5'])
  await loadFen(page, '8/p7/8/8/4k3/8/P3P3/7K w - - 0 1')
  await expect(page.getByRole('status')).toHaveText('Your move')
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

test('a forced reply takes a short beat and charges the opponent clock', async ({
  page,
}) => {
  await page.clock.install()
  const move = await board(page, ['h8h7'])
  await loadFen(page, '7k/8/5K2/8/8/8/R7/8 w - - 0 1')
  const status = page.getByRole('status')
  await expect(status).toHaveText('Your move')
  await page.clock.pauseAt(
    new Date(await page.evaluate(() => Date.now() + 1000)),
  )
  await move('a2a8')
  await page.clock.runFor(100)
  await expect(status).toHaveText('Opponent’s move')
  await page.clock.runFor(240)
  await expect(status).toHaveText('Your move')
  await expect(page.getByLabel('Opponent time')).not.toHaveText('00:40.0')
})

test('black plays first, promotes, gets a real engine reply and restarts from the FEN', async ({
  page,
}) => {
  const move = await board(page)
  await loadFen(page, '7k/8/8/8/8/8/p7/7K b - - 0 37')
  await expect(page.locator('.orientation-black')).toBeVisible()
  await expect(page.getByRole('status')).toHaveText('Your move')
  await expect(page.getByText('Black', { exact: true })).toBeVisible()
  await move('h7h8')
  await expect(page.locator('.row').first()).toHaveText('37.a1=Q+')
  await expect(page.getByRole('status')).toHaveText('Your move')
  await expect(page.locator('.row')).toHaveCount(2)
  await page.getByText('Restart game').click()
  await expect(page.locator('piece.black.pawn')).toHaveCount(1)
  await expect(page.getByLabel('Your time')).toHaveText('00:40.0')
  await page.getByText('Load FEN').click()
  await page.getByText('Standard position').click()
  await page.getByRole('button', { name: 'Load position' }).click()
  await expect(page.locator('.orientation-white')).toBeVisible()
  await expect(page.locator('cg-board piece')).toHaveCount(32)
})

test('invalid FEN preserves the game, valid FEN honors the halfmove clock', async ({
  page,
}) => {
  const move = await board(page)
  await loadFen(page, 'invalid')
  await expect(page.getByRole('alert')).toContainText('Invalid FEN')
  await page.keyboard.press('Escape')
  await expect(page.locator('cg-board piece')).toHaveCount(32)
  await loadFen(page, '7k/8/8/8/8/8/R7/7K w - - 99 15')
  await expect(page.getByRole('status')).toHaveText('Your move')
  await move('a2a3')
  await expect(page.getByRole('status')).toHaveText('Draw by 50-move rule')
  await loadFen(page, '7k/6Q1/5K2/8/8/8/8/8 b - - 0 15')
  await expect(page.getByRole('status')).toHaveText(
    'Stockfish won by checkmate',
  )
})

test('a queued premove cannot influence Maia or the opponent scores', async ({
  page,
}) => {
  await page.route(/stockfish.*\.js$/, (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: `
      let position
      onmessage=({data})=>{
        if(data==='uci')postMessage('uciok')
        if(data==='isready')postMessage('readyok')
        if(data.startsWith('position '))position=data
        if(!data.startsWith('go '))return
        if(!data.includes('searchmoves')){
          setTimeout(()=>{
            postMessage('info depth 12 multipv 1 score cp 0 pv e7e5 g1f3')
            postMessage('info depth 12 multipv 2 score cp 0 pv c7c5 g1f3')
            postMessage('info depth 12 multipv 3 score cp -25 pv g7g5 g1f3')
            postMessage('bestmove e7e5')
          },200)
          return
        }
        const moves=data.split('searchmoves ')[1].split(' ')
        moves.forEach((m,i)=>{
          const loss=i && position.endsWith('e7e5')?-300:0
          postMessage('info depth 9 multipv '+(i+1)+' score cp '+loss+' pv '+m)
        })
        postMessage('bestmove '+moves[0])
      }
    `,
    }),
  )
  const move = await board(page)
  await page.keyboard.press('Control+d')
  await expect(page.locator('.prediction').first()).toBeVisible({
    timeout: 15000,
  })
  await page.keyboard.press('Control+d')
  await move('e2e4')
  await expect(page.getByRole('status')).toHaveText('Your move')
  await page.keyboard.press('Control+d')
  const rows = page.locator('.defenses tbody tr')
  await expect(rows).toHaveCount(2)
  const baseline = await rows.allTextContents()
  expect(
    parseFloat(await rows.first().locator('td').nth(2).innerText()),
  ).toBeGreaterThan(0)
  await page.getByText('Restart game').click()
  await expect(page.getByRole('status')).toHaveText('Your move')
  await move('e2e4')
  await move('e4d5')
  await expect(page.getByText(/Premoves \(1\)/)).toBeVisible()
  await expect(page.getByRole('status')).toHaveText('Your move')
  await expect(rows).toHaveCount(2)
  expect(await rows.allTextContents()).toEqual(baseline)
})

test('a deeper search confirms a dropped win if the tablebase cannot load', async ({
  page,
}) => {
  await page.route(/syzygy.*wasm/, (route) => route.abort())
  await page.route(/stockfish.*\.js$/, (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: `
    let count, position
    onmessage=({data})=>{
      if(data==='uci')postMessage('uciok')
      if(data==='isready')postMessage('readyok')
      if(data.startsWith('setoption name MultiPV'))count=Number(data.split(' ').pop())
      if(data.startsWith('position'))position=data
      if(!data.startsWith('go'))return
      const review=data==='go movetime 1000'
      if(count!==(review?1:5))throw Error('Wrong MultiPV')
      const cp=review?(position.endsWith('e5e4')?0:-300):-55
      postMessage('info depth 14 multipv 1 score cp '+cp+' pv e7d6')
      postMessage('bestmove e7d6')
    }`,
    }),
  )
  const move = await board(page)
  await loadFen(page, '8/4k3/8/4K3/8/4P3/8/8 w - - 0 1', 'Win')
  await expect(page.getByText('Convert the win')).toBeVisible()
  await expect(page.getByRole('status')).toHaveText('Your move')
  await move('e5e4')
  await expect(page.getByRole('status')).toHaveText(
    'Failed · Winning advantage lost',
  )
  await expect(page.locator('.row')).toHaveText('1.Ke4')
  await page.getByText('Retry').click()
  await expect(page.getByRole('status')).toHaveText('Your move')
  await expect(page.getByText('Convert the win')).toBeVisible()
  await move('e5f5')
  await expect(page.getByRole('status')).toHaveText('Your move')
})

const fortress = 'k7/1p6/1P6/KP6/8/1P5q/P7/8 w - - 2 9'

test('the tablebase stops a dropped win before the bot can reply', async ({
  page,
}) => {
  const move = await board(page, [])
  await loadFen(page, '8/4k3/8/4K3/8/4P3/8/8 w - - 0 1', 'Win')
  await expect(page.getByRole('status')).toHaveText('Your move')
  await move('e5e4')
  await expect(page.getByRole('status')).toHaveText(
    'Failed · Winning advantage lost',
  )
  await expect(page.locator('.row')).toHaveText('1.Ke4')
  await expect(page.getByLabel('Opponent time')).toHaveText('00:40.0')
})

test('12.Qf6+ stays winning even when Stockfish reports a draw', async ({
  page,
}) => {
  await page.route(/stockfish.*\.js$/, (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: `
      onmessage=({data})=>{
        if(data==='uci')postMessage('uciok')
        if(data==='isready')postMessage('readyok')
        if(data.startsWith('go')){
          postMessage('info depth 18 multipv 1 score cp 0 pv f1g2')
          postMessage('bestmove f1g2')
        }
      }`,
    }),
  )
  const move = await board(page)
  await loadFen(page, '1K6/8/8/8/3Q4/8/4p3/5k2 w - - 21 12', 'Win')
  await expect(page.getByRole('status')).toHaveText('Your move')
  await move('d4f6')
  // Both king retreats leave White a winning continuation.
  await expect(page.locator('.row')).toHaveText(/^12\.Qf6\+Kg[12]$/)
  await expect(page.getByRole('status')).toHaveText('Your move')
})

test('an interrupted search cannot let the opponent reply to a losing Ka4', async ({
  page,
}) => {
  await page.route(/stockfish.*\.js$/, (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: `
      onmessage=({data})=>{
        if(data==='uci')postMessage('uciok')
        if(data==='isready')postMessage('readyok')
        if(data==='go movetime 250'){
          postMessage('info depth 12 multipv 1 score cp 800 pv h3c3')
          postMessage('info depth 13 multipv 1 score cp 900 lowerbound pv h3d3')
          postMessage('bestmove h3d3')
        }
        if(data==='go movetime 1000'){
          postMessage('info depth 20 multipv 1 score mate 6 pv h3c3')
          postMessage('bestmove h3c3')
        }
      }`,
    }),
  )
  const move = await board(page)
  await loadFen(page, fortress, 'Hold draw')
  await expect(page.getByRole('status')).toHaveText('Your move')
  await move('a5a4')
  await expect(page.getByRole('status')).toHaveText('Failed · Losing position')
  const game = await analysisGame(page.getByRole('dialog').getByRole('link'))
  expect(game.history()).toEqual(['Ka4'])
})

test('Stockfish catches 9.Ka4 and undo returns to the drawing move 9.a4', async ({
  page,
}) => {
  const move = await board(page)
  await loadFen(page, fortress, 'Hold draw')
  const status = page.getByRole('status')
  await expect(status).toHaveText('Your move')
  await move('a5a4')
  await expect(status).toHaveText('Failed · Losing position')
  await page.getByRole('dialog').getByText('Undo last move').click()
  await expect(status).toHaveText('Your move')
  await expect(page.locator('.row')).toHaveCount(0)
  await move('a2a4')
  await expect(page.locator('.row')).toContainText('a4')
  await expect(status).toHaveText('Your move')
  const game = await analysisGame(
    page.getByRole('link', { name: 'Analyze on Lichess' }),
  )
  expect(game.history()[0]).toBe('a4')
  expect(game.history()).toHaveLength(2)
})

test('The tablebase catches a losing pawn push in the Réti draw', async ({
  page,
}) => {
  const move = await board(page)
  await page.getByText('Library').click()
  await page.getByText('Réti’s study').click()
  await expect(page.getByText('Hold the draw')).toBeVisible()
  await expect(page.getByRole('status')).toHaveText('Your move')
  await move('c6c7')
  await expect(page.getByRole('status')).toHaveText('Failed · Losing position')
  const analysis = page
    .getByRole('dialog')
    .getByRole('link', { name: 'Analyze on Lichess' })
  const replay = await analysisGame(analysis)
  expect(replay.history()).toEqual(['h5', 'c7'])
  expect(replay.fen()).toBe('7K/2P5/k7/7p/8/8/8/8 b - - 0 2')
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Undo last move' }).click()
  await expect(page.getByRole('status')).toHaveText('Your move')
  const restored = await analysisGame(
    page.getByRole('link', { name: 'Analyze on Lichess' }),
  )
  expect(restored.history()).toEqual(['h5'])
  await move('c6c7')
  await expect(page.getByRole('status')).toHaveText('Failed · Losing position')
  await page.getByRole('dialog').getByText('Random position').click()
  await expect(page.getByRole('status')).toHaveText('Your move')
  await expect(page).not.toHaveURL(/#play\/reti-study$/)
})

test('Hold draw passes after 20 moves each, including on the opponent reply', async ({
  page,
}) => {
  const move = await board(page, ['h8g8'])
  await page.evaluate(() => {
    document.cookie = 'mate-r=0; Path=/'
  })
  await page.reload()
  await loadFen(page, '7k/8/8/8/8/8/R7/7K w - - 38 20', 'Hold draw')
  await expect(page.getByRole('status')).toHaveText('Your move')
  await expect(page.locator('.goal')).toContainText('19/20')
  await move('a2a3')
  await expect(page.getByRole('status')).toHaveText('Draw successful')
  await expect(page.locator('.row')).toHaveText('20.Ra3Kg8')
})

test('pawn moves and captures reset the draw target, which only applies to Hold draw', async ({
  page,
}) => {
  const move = await board(page, ['h8g8', 'h8g8', 'h8g8', 'h8g8'])
  await page.evaluate(() => {
    document.cookie = 'mate-r=0; Path=/'
  })
  await page.reload()
  for (const goal of [undefined, 'Win'] as const) {
    await loadFen(page, '7k/8/8/8/8/8/R7/7K w - - 39 20', goal)
    await expect(page.getByRole('status')).toHaveText('Your move')
    await move('a2a3')
    await expect(page.getByRole('status')).toHaveText('Your move')
  }
  for (const fen of [
    '7k/8/8/8/8/8/P7/7K w - - 39 20',
    '7k/1p6/8/8/8/n7/R7/7K w - - 39 20',
  ]) {
    await loadFen(page, fen, 'Hold draw')
    await expect(page.getByRole('status')).toHaveText('Your move')
    await move('a2a3')
    await expect(page.getByRole('status')).toHaveText('Your move')
    await expect(page.locator('.goal')).toContainText('0/20')
  }
})

test('the standard 50-move draw and checkmate still take priority', async ({
  page,
}) => {
  const move = await board(page)
  await loadFen(page, '7k/8/8/8/8/8/R7/7K w - - 99 15', 'Hold draw')
  await expect(page.getByText('Hold the draw')).toBeVisible()
  await expect(page.getByRole('status')).toHaveText('Your move')
  await move('a2a3')
  await expect(page.getByRole('status')).toHaveText('Draw successful')
  await expect(
    page.getByRole('heading', { name: 'Draw successful' }),
  ).toBeVisible()
  await expect(page.locator('.celebrate')).toBeVisible()
  await page.keyboard.press('Escape')
  await loadFen(page, '7k/8/5KQ1/8/8/8/8/8 w - - 0 1', 'Win')
  await expect(page.getByRole('status')).toHaveText('Your move')
  await move('g6g7')
  await expect(page.getByRole('status')).toHaveText(
    'Passed · You won by checkmate',
  )
  const replay = await analysisGame(page.getByRole('dialog').getByRole('link'))
  expect(replay.isCheckmate()).toBe(true)
})

test('in-game settings keep the clock running and save move sounds', async ({
  page,
}) => {
  const move = await board(page, ['e7e5'])
  await move('e2e4')
  await expect(page.getByRole('status')).toHaveText('Your move')
  await page.getByTitle('Settings').click()
  const sound = page.getByRole('switch', { name: 'Move sounds' })
  await expect(sound).toBeChecked()
  await sound.uncheck()
  const clock = page.getByLabel('Your time')
  const before = await clock.innerText()
  await expect(clock).not.toHaveText(before)
  await page.getByText('Save settings').click()
  await expect(page.locator('.row')).toHaveText('1.e4e5')
  await expect(page.getByRole('status')).toHaveText('Your move')
  await page.reload()
  await page.getByTitle('Settings').click()
  await expect(sound).not.toBeChecked()
})

test('the opponent can flag and restart resets both clocks', async ({
  page,
}) => {
  await page.clock.install()
  const move = await board(page, [])
  await loadFen(page, '8/4k3/8/4K3/8/4P3/8/8 w - - 0 1', 'Win')
  await expect(page.getByRole('status')).toHaveText('Your move')
  const bot = page.getByLabel('Opponent time')
  await expect(bot).toHaveText('00:40.0')
  await move('e5f5')
  await expect(bot).toHaveAttribute('data-running', 'true')
  await page.clock.fastForward(41000)
  await expect(page.getByRole('status')).toHaveText('Passed · You won on time')
  await expect(bot).toHaveText('00:00.0')
  await expect(page.getByLabel('Your time')).toHaveText('00:40.0')
  const primary = page.locator('.result button.restart')
  await expect(primary).toHaveText('Random position')
  const retry = page.locator('.result button.restart + button')
  await expect(retry).toHaveText('Retry')
  await retry.click()
  await expect(bot).toHaveText('00:40.0')
})

test('opponent clock can be disabled during play and stays off after reload', async ({
  page,
}) => {
  await page.clock.install()
  const move = await board(page, [])
  await move('e2e4')
  await page.getByTitle('Settings').click()
  const toggle = page.getByRole('switch', { name: 'Opponent clock' })
  await expect(toggle).toBeChecked()
  await toggle.uncheck()
  await page.getByText('Save settings').click()
  await expect(page.getByLabel('Opponent time')).toHaveCount(0)
  await page.clock.fastForward(41000)
  await expect(page.getByRole('status')).toHaveText('Opponent’s move')
  await page.reload()
  await page.getByTitle('Settings').click()
  await expect(toggle).not.toBeChecked()
})

test('a winning promotion must survive an immediate king capture to auto-complete', async ({
  page,
}) => {
  const move = await board(page, ['b7a8'])
  await loadFen(page, '8/Pk5P/8/8/8/8/8/4K3 w - - 0 1', 'Win')
  const status = page.getByRole('status')
  await expect(status).toHaveText('Your move')
  await move('a7a8')
  await expect(page.locator('.row')).toHaveText('1.a8=Q+Kxa8')
  await expect(status).toHaveText('Your move')
  await move('h7h8')
  await expect(status).toHaveText('Passed · Basic checkmate auto-completed')
})

test('The tablebase confirms a promotion before auto-completing either challenge', async ({
  page,
}) => {
  const move = await board(page)
  for (const goal of ['Win', 'Hold draw'] as const) {
    await loadFen(page, '7k/P7/8/8/8/8/8/K7 w - - 0 1', goal)
    await expect(page.getByRole('status')).toHaveText('Your move')
    await move('a7a8')
    await expect(page.getByRole('status')).toHaveText(
      'Passed · Basic checkmate auto-completed',
    )
    await expect(page.locator('.row')).toHaveText('1.a8=Q+')
    await page.keyboard.press('Escape')
  }
})

test('basic mate dialog saves custom times and leaves disabled mates blank', async ({
  page,
}) => {
  const move = await board(page)
  const open = page.getByRole('button', {
    name: 'Auto-complete basic checkmates',
  })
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
  await loadFen(page, '7k/P7/8/8/8/8/8/K7 w - - 0 1', 'Win')
  await expect(page.getByRole('status')).toHaveText('Your move')
  await move('a7a8')
  await expect(page.getByRole('status')).toHaveText('Your move')
})

test('undo after flagging restores both clocks, removes the reply and locks the board for one second', async ({
  page,
}) => {
  await page.clock.install()
  const move = await board(page, ['e7e5'])
  await loadFen(page, new Chess().fen(), 'Win')
  const status = page.getByRole('status')
  await expect(status).toHaveText('Your move')
  await move('e2e4')
  await expect(page.locator('.row')).toHaveText('1.e4e5')
  await expect(status).toHaveText('Your move')
  await page.clock.fastForward(41000)
  const dialog = page.getByRole('dialog')
  await expect(dialog).toHaveText(/Challenge failed/)
  await page.clock.pauseAt(
    new Date(await page.evaluate(() => Date.now() + 1000)),
  )
  await dialog.getByRole('button', { name: 'Undo last move' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(status).toHaveText('')
  const clock = page.getByLabel('Your time')
  await expect(clock).toHaveText('00:40.0')
  await expect(page.getByLabel('Opponent time')).toHaveText('00:40.0')
  await page.clock.runFor(500)
  await move('d2d4')
  await page.clock.runFor(499)
  await expect(page.locator('.row')).toHaveCount(0)
  await expect(clock).toHaveAttribute('data-running', 'false')
  await expect(status).toHaveText('')
  await page.clock.runFor(1)
  await expect(status).toHaveText('Your move')
  await expect(clock).toHaveAttribute('data-running', 'true')
  await page.clock.runFor(200)
  await expect(clock).toHaveText('00:39.8')
  await move('d2d4')
  await page.clock.runFor(2500)
  await expect(page.locator('.row')).toHaveText('1.d4e5')
})

test('H highlights the piece and S shows the same winning move without playing it', async ({
  page,
}) => {
  const move = await board(page)
  await loadFen(page, '7k/8/5KQ1/8/8/8/8/8 w - - 0 1')
  await expect(page.getByRole('status')).toHaveText('Your move')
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
  await expect(page.getByRole('status')).toHaveText('You won by checkmate')
  await expect(hint).toHaveCount(0)
  await expect(arrows).toHaveCount(0)
})

test('a solution works directly for Black and disappears on the move', async ({
  page,
}) => {
  const move = await board(page)
  await loadFen(page, '7K/8/5kq1/8/8/8/8/8 b - - 0 1')
  await expect(page.getByRole('status')).toHaveText('Your move')
  await page.keyboard.press('s')
  await expect(page.locator('.cg-shapes [cgHash*="g6,g7"] line')).toHaveCount(1)
  await page.getByTitle('Flip board').click()
  await expect(page.locator('.cg-shapes [cgHash*="g6,g7"] line')).toHaveCount(1)
  await move('g6g7')
  await expect(page.getByRole('status')).toHaveText('You won by checkmate')
  await expect(page.locator('.cg-shapes line')).toHaveCount(0)
})

test('a live solution follows the changing best move and stops on Escape or play', async ({
  page,
}) => {
  await page.route(/stockfish.*\.js$/, (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: `
      onmessage = ({data}) => {
        if (data === 'uci') postMessage('uciok')
        if (data === 'isready') postMessage('readyok')
        if (!data.startsWith('go infinite')) return
        postMessage('info depth 10 multipv 1 score cp 20 pv e2e4 e7e5')
        setTimeout(() => postMessage('info depth 18 multipv 1 score cp 25 pv d2d4 d7d5'), 700)
      }`,
    }),
  )
  const move = await board(page)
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
  await expect(page.getByRole('status')).toHaveText('Opponent’s move')
  await page.keyboard.press('s')
  await expect(page.locator('.cg-shapes line')).toHaveCount(0)
})

test('passed positions persist and can be unchecked in the trainer or library', async ({
  page,
}) => {
  // Keep the scripted ladder mate independent of tablebase move selection.
  await page.route(/syzygy.*wasm/, (route) => route.abort())
  const move = await board(page, ['e5d5', 'd5c4', 'c4d3', 'd3e2', 'e2f1'])
  async function ladderMate() {
    for (const lan of ['a1a6', 'b1b5', 'a6a4', 'b5b3', 'a4a2', 'b3b1']) {
      await expect(page.getByRole('status')).toHaveText('Your move')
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

test('hints and evaluation share live analysis while the opponent searches separately', async ({
  page,
}) => {
  const workers: string[] = []
  page.on('worker', (worker) => {
    if (worker.url().includes('stockfish')) workers.push(worker.url())
  })
  await page.route(/stockfish.*\.js$/, (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: `
      let count = 0
      onmessage = ({data}) => {
        if(data==='uci')postMessage('uciok')
        if(data==='isready')postMessage('readyok')
        if(data==='go infinite'){
          count++
          postMessage('info depth 10 multipv 1 score cp '+(count===1?23:99)+' pv e2e4')
          setTimeout(()=>postMessage('info depth 15 multipv 1 score cp 52 pv d2d4'),1500)
        }
        if(data==='stop')postMessage('bestmove e2e4')
        if(data==='go movetime 250')postMessage('bestmove e7e5')
      }
    `,
    }),
  )
  const move = await board(page)
  await page.getByTitle('Settings').click()
  await page
    .getByRole('switch', { name: 'Show evaluation bar while playing' })
    .check()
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

test('idle evaluation stops and an auto-queen hint preserves the unrestricted score', async ({
  page,
}) => {
  const commands: string[] = []
  page.on('console', (msg) => {
    if (msg.text().startsWith('analysis:')) commands.push(msg.text().slice(9))
  })
  await page.route(/stockfish.*\.js$/, (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: `
      onmessage=({data})=>{
        if(data==='uci')postMessage('uciok')
        if(data==='isready')postMessage('readyok')
        if(data==='stop'){
          console.log('analysis:stop')
          postMessage('bestmove a7a8n')
        }
        if(data==='go infinite'){
          postMessage('info depth 15 multipv 1 score mate 3 pv a7a8n')
        }
        if(data.startsWith('go infinite searchmoves')){
          console.log('analysis:'+data)
          postMessage('info depth 15 multipv 1 score cp 35 pv e1d2')
        }
      }
    `,
    }),
  )
  await board(page)
  await loadFen(page, '7k/P7/8/8/8/8/8/4K3 w - - 0 1')
  await expect(page.getByRole('status')).toHaveText('Your move')
  await page.getByTitle('Settings').click()
  await page
    .getByRole('switch', { name: 'Show evaluation bar while playing' })
    .check()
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

test('a lone king makes the player find the narrow win even when Stockfish retreats', async ({
  page,
}) => {
  const move = await board(page, ['c5b6'])
  await loadFen(page, '8/8/8/2kPK3/8/8/8/8 w - - 1 8', 'Win')
  await expect(page.getByRole('status')).toHaveText('Your move')
  await move('e5e6')
  await expect(page.locator('.row')).toHaveText('8.Ke6Kd4')
  await expect(page.getByRole('status')).toHaveText('Your move')
})

test('a lone king returns to the pawn instead of drifting to the edge', async ({
  page,
}) => {
  const move = await board(page, ['b6a6'])
  await loadFen(page, '8/8/1k2K3/3P4/8/8/8/8 w - - 3 9', 'Win')
  await expect(page.getByRole('status')).toHaveText('Your move')
  await move('d5d6')
  await expect(page.locator('.row')).toHaveText('9.d6Kc6')
})

test('in a draw the bot protects e3 even if Stockfish only suggests Kc2', async ({
  page,
}) => {
  const move = await board(page, ['c3c2'])
  await loadFen(page, '8/8/8/4k3/8/2K1P3/8/8 b - - 11 6', 'Hold draw')
  await expect(page.getByRole('status')).toHaveText('Your move')
  await page.getByTitle('Flip board').click()
  await move('e5e4')
  await expect(page.locator('.row')).toHaveText(['6.Ke4', '7.Kd2'])
})

test('a knight check offers a pawn to tempt the king away from promotion', async ({
  page,
}) => {
  const move = await board(page, ['f5e5'])
  await loadFen(page, '8/6kP/8/5KN1/8/8/8/8 b - - 5 3', 'Hold draw')
  await expect(page.getByRole('status')).toHaveText('Your move')
  await page.getByTitle('Flip board').click()
  await move('g7h8')
  await expect(page.locator('.row')).toHaveText(['3.Kh8', '4.Nf7+'])
})

test('the defending king sets a stalemate trap on h8', async ({ page }) => {
  const move = await board(page, ['g8f8'])
  await loadFen(page, '6k1/8/6KP/8/6N1/8/8/8 w - - 1 2', 'Win')
  await expect(page.getByRole('status')).toHaveText('Your move')
  await move('g4f6')
  await expect(page.locator('.row')).toHaveText('2.Nf6+Kh8')
  await page.keyboard.press('Control+d')
  await expect(page.locator('.defenses .chosen')).toContainText('7/13')
})

test('the bot avoids promoting into an obvious queen capture', async ({
  page,
}) => {
  const move = await board(page, ['e2e1q'])
  await loadFen(page, '1K6/8/8/8/5Q2/8/4p1k1/8 w - - 7 5', 'Win')
  await expect(page.getByRole('status')).toHaveText('Your move')
  await move('f4e3')
  await expect(page.locator('.row')).toHaveText(/^5\.Qe3K/)
})

test('with no trap available the lone king approaches the pawn in a rook ending', async ({
  page,
}) => {
  const move = await board(page, ['a1a2'])
  await loadFen(page, '8/8/8/7R/5K2/4P3/8/k7 w - - 0 1')
  await expect(page.getByRole('status')).toHaveText('Your move')
  await move('h5h6')
  await expect(page.locator('.row')).toHaveText('1.Rh6Kb2')
})

test('review is read-only, keeps the clock running and follows the opponent back to live', async ({
  page,
}) => {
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

test('post-drill analysis follows the selected position and the two bar settings are independent', async ({
  page,
}) => {
  const move = await board(page)
  await loadFen(page, '7k/8/5KQ1/8/8/8/8/8 w - - 0 17', 'Win')
  await expect(page.getByRole('status')).toHaveText('Your move')
  await expect(page.getByRole('meter')).toHaveCount(0)
  await move('g6g7')
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('ArrowLeft')
  await expect(page.getByRole('button', { name: 'Lines' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(page.locator('.variation')).toHaveCount(5)
  await expect(page.locator('.variation').first()).toContainText('17. Qg7#')
  await expect(page.getByRole('meter')).toHaveText('+M1')
  await page.getByRole('button', { name: 'Move history' }).click()
  await page.getByRole('button', { name: 'Qg7#' }).click()
  await page.getByRole('button', { name: 'Lines' }).click()
  await expect(
    page.getByText('Game over. Step back to see lines.'),
  ).toBeVisible()
  await expect(page.getByRole('meter')).toHaveText('+M0')
  await page.keyboard.press('ArrowUp')
  await expect(page.locator('.variation')).toHaveCount(5)
  await page.keyboard.press('ArrowDown')
  await expect(page.getByRole('meter')).toHaveText('+M0')
  await page.getByTitle('Settings').click()
  await page
    .getByRole('switch', { name: 'Show evaluation bar after drill' })
    .uncheck()
  await page
    .getByRole('switch', { name: 'Show evaluation bar while playing' })
    .check()
  await page.getByText('Save settings').click()
  await expect(page.getByRole('meter')).toHaveCount(0)
  await page.keyboard.press('ArrowLeft')
  await expect(page.locator('.variation')).toHaveCount(5)
  await page.getByRole('button', { name: 'Restart game' }).click()
  await expect(page.getByRole('meter')).toBeVisible()
  await expect(page.locator('.variation')).toHaveCount(0)
})

test('White keeps h6 protected instead of forcing Kh7 and losing the pawn', async ({
  page,
}) => {
  const move = await board(page, ['g6f7'])
  await loadFen(page, '6k1/8/6KP/8/8/8/8/8 b - - 0 2', 'Hold draw')
  await expect(page.getByRole('status')).toHaveText('Your move')
  await page.getByTitle('Flip board').click()
  await move('g8h8')
  await expect(page.locator('.row')).toHaveText(['2.Kh8', /^3\.K[gh]5$/])
  await page.keyboard.press('Control+d')
  const line = page.locator('.defenses tr').filter({ hasText: 'Kf7' })
  await expect(line.locator('td').nth(3)).toHaveText('100%')
  await expect(line.locator('td').last()).toHaveText('0%')
})
