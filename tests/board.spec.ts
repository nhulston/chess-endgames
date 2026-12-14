import { test, expect, type Page } from '@playwright/test'

async function board(page: Page, replies?: string[]) {
  if (replies)
    await page.route(/stockfish.*\.js$/, (route) =>
      route.fulfill({
        contentType: 'application/javascript',
        body: `const replies=${JSON.stringify(replies)}
      onmessage=({data})=>{
        if(data==='uci')postMessage('uciok')
        if(data==='isready')postMessage('readyok')
        if(data.startsWith('go') && replies.length)postMessage('bestmove '+replies.shift())
      }`,
      }),
    )
  await page.goto('/')
  await expect(page.getByRole('status')).toHaveText('Make a move to start')
  const box = (await page.locator('cg-board').boundingBox())!
  return async (lan: string) => {
    for (const i of [0, 2]) {
      await page.mouse.click(
        box.x + ((lan.charCodeAt(i) - 96.5) * box.width) / 8,
        box.y + ((8.5 - Number(lan[i + 1])) * box.height) / 8,
      )
      await page.waitForTimeout(12)
    }
  }
}

test('local Stockfish replies, clock runs, restart clears the game', async ({
  page,
}) => {
  const move = await board(page)
  await move('e2e4')
  await expect(page.getByRole('status')).toHaveText('Your move')
  await expect(page.locator('time')).not.toHaveText('00:40.0')
  await page.getByText('Restart game').click()
  await expect(page.locator('time')).toHaveText('00:40.0')
  await expect(page.getByRole('status')).toHaveText('Make a move to start')
})

test('two legal premoves take a tenth each', async ({ page }) => {
  const move = await board(page, ['e7e5', 'b8c6'])
  await move('e2e4')
  await move('g1f3')
  await move('f1c4')
  await expect(page.getByText('Bc4')).toBeVisible()
  await expect(page.locator('time')).toHaveText('00:39.8')
})

test('invalid premove clears the queue and starts the clock', async ({
  page,
}) => {
  const move = await board(page, ['e7e5'])
  await move('e2e4')
  await move('e4e5')
  await move('g1f3')
  await expect(page.locator('.queue')).toBeVisible()
  await expect(page.getByRole('status')).toHaveText('Your move')
  await expect(page.locator('.queue')).toHaveCount(0)
  await expect(page.locator('time')).not.toHaveText('00:40.0')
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
  await expect(page.getByRole('status')).toHaveText('Your move')
  await page.clock.fastForward(41000)
  await expect(page.getByRole('status')).toHaveText('Time’s up')
  await expect(page.locator('time')).toHaveText('00:00.0')
})
