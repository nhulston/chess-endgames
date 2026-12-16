import { test, expect } from '@playwright/test'
import { Chess } from 'chess.js'
import { encode, moveIndex, decode } from '../src/engine/maia/model'

test('Black mirrors ranks and colors, including promotion logits', () => {
  const white = new Chess('7k/P7/8/8/8/8/8/7K w - - 0 1')
  const black = new Chess('7k/8/8/8/8/8/p7/7K b - - 0 1')
  const tokens = [white, black].map((board) => {
    const t = new Float32Array(768)
    encode(board, t, 0)
    return t
  })
  expect(tokens[0]).toEqual(tokens[1])
  expect(tokens[0][48 * 12]).toBe(1)
  const logits = new Float32Array(4352)
  logits[4096] = 1000
  for (const board of [white, black]) {
    const moves = board.moves({ verbose: true }).filter((m) => m.promotion)
    for (const move of moves)
      expect(moveIndex(move)).toBe(4096 + 'qrbn'.indexOf(move.promotion!))
    const scores = decode(board, logits)
    expect(scores[0].san).toContain('=Q')
    expect(scores[0].probability).toBe(1)
  }
})

test('Maia runs locally on demand and both developer shortcuts toggle the panel', async ({
  page,
}) => {
  const models: string[] = []
  page.on('request', (r) => {
    if (r.url().endsWith('.onnx')) models.push(r.url())
  })
  await page.goto('/')
  await page.getByRole('spinbutton', { name: 'Your blitz rating' }).fill('1800')
  await page.getByText('Save rating').click()
  await page.getByText('Load FEN').click()
  await page.getByRole('button', { name: 'Load position' }).click()
  await expect(page.getByRole('status')).toHaveText('Make a move to start')
  expect(models).toHaveLength(0)
  await page.keyboard.press('Meta+d')
  const top = page.locator('.prediction').first()
  await expect(top).toContainText('e4', { timeout: 15000 })
  expect(models[0]).toMatch(/^http:\/\/localhost:4198\//)
  await page.getByLabel('Blitz rating').selectOption('2000')
  await page.getByText('Load FEN').click()
  await page
    .getByLabel('FEN', { exact: true })
    .fill('7k/8/8/8/8/8/p7/7K b - - 0 37')
  await page.keyboard.press('Enter')
  await expect(top).toContainText('a1=Q')
  await page.getByLabel('Maia backend').selectOption('wasm')
  await expect(top).toContainText('a1=Q', { timeout: 15000 })
  await page.keyboard.press('Control+d')
  await expect(page.getByText('No moves yet')).toBeVisible()
  await expect(page.locator('.maia')).toHaveCount(0)
  await expect(page.getByLabel('Your time')).toHaveText('00:40.0')
})
