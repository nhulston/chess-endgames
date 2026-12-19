import { expect, type Page } from '@playwright/test'

export const button = (page: Page, name: string) =>
  page.getByRole('button', { name })
export const setting = (page: Page, name: string) =>
  page.getByRole('switch', { name })
export const expectStatus = (page: Page, text = 'Your move') =>
  expect(page.getByRole('status')).toHaveText(text)

export async function saveRating(page: Page, rating = 1600) {
  await page
    .getByRole('spinbutton', { name: 'Your blitz rating' })
    .fill(String(rating))
  await page.getByText('Save rating').click()
}

export async function openTrainer(page: Page, url = '/', rating = 1600) {
  await page.goto(url)
  await saveRating(page, rating)
}

type Command = {
  data: string
  position: string
  multiPV: number
  analyses: number
  info: (pv: string, score: string, depth?: number, rank?: number) => void
  best: (move: string) => void
}
type WorkerScript =
  | (string | { move: string; score: string })[]
  | ((command: Command) => void)

// Both this function and the supplied handler run inside the browser worker.
function stockfishWorker(script: WorkerScript) {
  let position = '',
    multiPV = 1,
    analyses = 0
  const info: Command['info'] = (pv, score, depth = 12, rank = 1) =>
    postMessage(`info depth ${depth} multipv ${rank} score ${score} pv ${pv}`)
  const best = (move: string) => postMessage('bestmove ' + move)
  self.onmessage = ({ data }: MessageEvent<string>) => {
    if (data === 'uci') return postMessage('uciok')
    if (data === 'isready') return postMessage('readyok')
    if (data.startsWith('setoption name MultiPV'))
      multiPV = Number(data.split(' ').pop())
    if (data.startsWith('position')) position = data
    if (data === 'go infinite') analyses++
    if (typeof script === 'function')
      return script({ data, position, multiPV, analyses, info, best })
    if (data.startsWith('go') && script.length) {
      const reply = script.shift()!
      const { move, score } =
        typeof reply === 'string' ? { move: reply, score: 'cp -120' } : reply
      info(move, score)
      best(move)
    }
  }
}

function mockStockfish(page: Page, script: WorkerScript) {
  const handler = Array.isArray(script)
    ? JSON.stringify(script)
    : script.toString()
  return page.route(/stockfish.*\.js$/, (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: `(${stockfishWorker.toString()})(${handler})`,
    }),
  )
}

export async function board(page: Page, script?: WorkerScript) {
  if (script) await mockStockfish(page, script)
  await openTrainer(page, '/', 1800)
  await startFen(page)
  return async (lan: string, advanceMs = 0) => {
    for (const key of [lan.slice(0, 2), lan.slice(2)]) {
      await page.mouse.click(...(await square(page, key)))
      await page.waitForTimeout(12)
    }
    if (advanceMs) await page.clock.runFor(advanceMs)
  }
}

export async function square(page: Page, key: string) {
  const box = (await page.locator('cg-board').boundingBox())!
  return [
    box.x + ((key.charCodeAt(0) - 96.5) * box.width) / 8,
    box.y + ((8.5 - Number(key[1])) * box.height) / 8,
  ] as const
}

type Goal = 'Win' | 'Hold draw'
export async function loadFen(page: Page, fen?: string, goal?: Goal) {
  await page.getByText('Load FEN').click()
  if (fen) await page.getByLabel('FEN', { exact: true }).fill(fen)
  if (goal) await page.getByRole('button', { name: goal, exact: true }).click()
  await button(page, 'Load position').click()
}

export async function startFen(page: Page, fen?: string, goal?: Goal) {
  await loadFen(page, fen, goal)
  await expectStatus(page)
}

export async function pausedBoard(page: Page, replies?: string[]) {
  await page.clock.install()
  const move = await board(page, replies)
  await page.clock.pauseAt(
    new Date(await page.evaluate(() => Date.now() + 1000)),
  )
  return move
}
