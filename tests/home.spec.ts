import {
  setting,
  button,
  expectStatus,
  openTrainer,
  saveRating,
} from './support/board'
import { test, expect } from '@playwright/test'
import {
  validateCategories,
  validateExercise,
  validatePositions,
} from '../scripts/validatePositions'
import categories from '../library/categories.json' with { type: 'json' }
import type { Exercise } from '../src/positions'

test('library entries have unique IDs, playable moves and valid default times', () => {
  const library = validatePositions()
  const listed = new Set(categories.flatMap((group) => group.positions))
  expect(library.filter((p) => !listed.has(p.id))).toEqual([])
  const example: Exercise = {
    id: 'sample',
    title: 'Sample',
    difficulty: 'Medium',
    fen: '3k4/4P3/8/4K3/8/4P3/8/8 b - - 0 1',
    openingMove: 'd8e7',
    goal: 'win',
    seconds: 30,
  }
  validateExercise(example, new Set())
  expect(() => validateExercise(example, new Set([example.id]))).toThrow(
    'Duplicate ID',
  )
  for (const change of [
    { openingMove: 'a1a2' },
    { fen: 'invalid' },
    { difficulty: 'Expert' as Exercise['difficulty'] },
    { seconds: 0 },
    { seconds: 181 },
    { seconds: 1.5 },
  ]) {
    expect(() =>
      validateExercise({ ...example, ...change }, new Set()),
    ).toThrow()
  }
})

test('shared links survive setup, reload and history', async ({ page }) => {
  await page.goto('/#play/reti-study')
  await expect(page.getByRole('dialog')).toBeVisible()
  await expect(page.locator('cg-board')).toHaveCount(0)
  await saveRating(page, 1550)
  await expect(page).toHaveURL(/#play\/reti-study$/)
  await expectStatus(page, 'Opponent’s move')
  await page.reload()
  await expect(page.getByText('Hold the draw')).toBeVisible()
  await page.getByText('Library').click()
  const link = page.getByRole('link', { name: /Lucena bridge/ })
  await expect(link).toHaveAttribute('href', '#play/lucena-bridge')
  await link.click()
  await expect(page).toHaveURL(/#play\/lucena-bridge$/)
  await expect(page.getByText('Convert the win')).toBeVisible()
  await page.goBack()
  await expect(page.getByText('Endgame library')).toBeVisible()
  await page.goForward()
  await expect(page).toHaveURL(/#play\/lucena-bridge$/)
  await expect(page.getByText('Convert the win')).toBeVisible()
  await page.goto('/#play/nonexistent')
  await expect(page.getByText('Endgame library')).toBeVisible()
})

test('rating is required, editable and persistent', async ({ page }) => {
  await page.goto('/')
  const rating = page.getByRole('spinbutton', { name: 'Your blitz rating' })
  const modal = page.getByRole('dialog')
  await expect(modal).toBeVisible()
  const info = button(page, 'How Endrush uses your rating')
  const tooltip = page.getByRole('tooltip')
  await info.hover()
  await expect(tooltip).toContainText('more realistic moves')
  await rating.hover()
  await expect(tooltip).toBeHidden()
  await page.keyboard.press('Escape')
  await page.getByText('Save rating').click()
  await expect(rating).toBeFocused()
  await rating.fill('1337')
  await page.getByText('Save rating').click()
  await page.reload()
  await expect(rating).toHaveCount(0)
  await page.getByTitle('Settings').click()
  await info.focus()
  await expect(tooltip).toBeVisible()
  await expect(rating).toHaveValue('1337')
  await page.getByLabel('Lichess', { exact: true }).check()
  await rating.fill('1800')
  await page.keyboard.press('Escape')
  await expect(modal).toHaveCount(0)
  await page.getByTitle('Settings').click()
  await expect(rating).toHaveValue('1337')
  await expect(page.getByLabel('Chess.com', { exact: true })).toBeChecked()
  await page.getByLabel('Lichess', { exact: true }).check()
  await rating.fill('1623')
  await page.getByText('Save settings').click()
  expect(
    (await page.context().cookies()).find((c) => c.name === 'maiaRating')
      ?.value,
  ).toBe('lichess-1623')
  await page.getByText('Bishop and knight').click()
  await expect(page.getByLabel('Your time')).toHaveText('01:15.0')
  await page.getByRole('slider').fill('45')
  await page.getByText('Restart game').click()
  await expect(page.getByLabel('Your time')).toHaveText('00:45.0')
  await page.goBack()
  await page.getByText('Réti’s study').click()
  await expect(page.getByText('Hold the draw')).toBeVisible()
  await page.keyboard.press('Control+d')
  await expect(page.getByLabel('Blitz rating', { exact: true })).toHaveValue(
    '1423',
  )
  await page.goBack()
  await page.getByText('Random position').click()
  const first = page.url()
  await page.getByTitle('Random position').click()
  await expect(page).not.toHaveURL(first)
  const second = page.url()
  await page.goBack()
  await expect(page).toHaveURL(first)
  await expect(page.locator('cg-board')).toBeVisible()
  await page.goForward()
  await expect(page).toHaveURL(second)
  await expectStatus(page)
  await page.getByText('Library').click()
  await expect(page.getByText('Endgame library')).toBeVisible()
})

test('the intro precedes the clock on every attempt', async ({ page }) => {
  await page.clock.install()
  await openTrainer(page, '/', 1500)
  await page.clock.pauseAt(new Date(Date.now() + 1000))
  await page.getByText('The opposition').click()
  const clock = page.getByLabel('Your time')
  await expectStatus(page, 'Opponent’s move')
  await page.clock.runFor(1499)
  await expect(clock).toHaveText('00:30.0')
  await expect(page.locator('.last-move')).toHaveCount(0)
  await page.clock.runFor(100)
  await expect(page.locator('piece.anim.black.king')).toHaveCount(1)
  await expect(clock).toHaveText('00:30.0')
  await page.clock.runFor(500)
  await expectStatus(page)
  await expect(page.locator('.row')).toHaveText('1.Kxe7')
  await expect(clock).toHaveText('00:29.7')
  await expect(page.getByLabel('Opponent time')).toHaveText('00:30.0')
  await page.getByText('Restart game').click()
  await expectStatus(page, 'Opponent’s move')
  await expect(clock).toHaveText('00:30.0')
  await page.clock.runFor(1499)
  await expect(page.locator('.last-move')).toHaveCount(0)
  await page.clock.runFor(1000)
  await expectStatus(page)
  await page.clock.fastForward(31000)
  await expect(page.getByText('Challenge failed')).toBeVisible()
  await page.getByText('Retry').click()
  await expectStatus(page, 'Opponent’s move')
})

test('skip an active drill without marking it complete', async ({ page }) => {
  await openTrainer(page, '/#play/cut-off-the-king')
  await expectStatus(page)
  const next = button(page, 'Next position')
  await next.click()
  await expect(page).toHaveURL(/#play\/two-bishops$/)
  await expect(next).toHaveCount(0)
  await page.goBack()
  await expect(
    page.getByLabel('Rook completed', { exact: true }),
  ).not.toBeChecked()
})

test('Next crosses pages and stops at category end', async ({ page }) => {
  await page.clock.install()
  await openTrainer(page, '/#play/fund-two-steps-ahead')
  const dialog = page.getByRole('dialog')
  const next = dialog.getByRole('button', { name: 'Next position' })
  await expectStatus(page)
  await page.clock.fastForward(21000)
  await expect(dialog.locator('button.restart')).toHaveText('Next position')
  await expect(dialog.locator('button.restart + button')).toHaveText(
    'Random position',
  )
  await next.click()
  await expect(page).toHaveURL(/#play\/fund-a-decoy-on-the-wing$/)
  await expect(dialog).toHaveCount(0)
  await page.goBack()
  await expect(page).toHaveURL(/#play\/fund-two-steps-ahead$/)

  await page.goto('/#play/fund-counterplay-in-a-queen-ending')
  await expectStatus(page)
  await page.clock.fastForward(71000)
  await expect(dialog).toBeVisible()
  await expect(next).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Close' }).click()
  await expect(button(page, 'Next position')).toHaveCount(0)
  await expect(page.getByText('Restart game')).toBeVisible()
})

test('return to the same library page after playing', async ({ page }) => {
  await openTrainer(page)
  const pawns = page
    .locator('section')
    .filter({ has: page.getByRole('heading', { name: 'Pawn endgames' }) })
  await expect(pawns.getByRole('link')).toHaveCount(6)
  await pawns.getByRole('button', { name: 'Next Pawn endgames' }).click()
  const first = pawns.getByRole('link').first()
  const url = await first.getAttribute('href')
  expect(url).toMatch(/^#play\/cet-/)
  await first.click()
  await expectStatus(page)
  await page.getByText('Library').click()
  await expect(first).toHaveAttribute('href', url!)
  await pawns.getByRole('button', { name: 'Previous Pawn endgames' }).click()
  await expect(pawns.getByText('Réti’s study')).toBeVisible()
})

test('save objective and evaluation independently', async ({ page }) => {
  await page.goto('/')
  const objective = setting(page, 'Show win/draw objective')
  const evaluation = setting(page, 'Show evaluation bar while playing')
  await expect(objective).toBeChecked()
  await expect(evaluation).not.toBeChecked()
  await saveRating(page, 1650)
  await expect(page.locator('.badge').first()).toBeVisible()
  await page.getByText('Réti’s study').click()
  await expect(page.locator('.goal')).toBeVisible()
  await expect(page.getByRole('meter')).toHaveCount(0)
  await page.getByText('Library').click()
  await page.getByTitle('Settings').click()
  await objective.uncheck()
  await evaluation.check()
  await page.getByText('Cancel').click()
  await page.getByTitle('Settings').click()
  await expect(objective).toBeChecked()
  await expect(evaluation).not.toBeChecked()
  await objective.uncheck()
  await evaluation.check()
  await page.getByText('Save settings').click()
  await expect(page.locator('.badge')).toHaveCount(0)
  await page.reload()
  await expect(page.getByText('Endgame library')).toBeVisible()
  await expect(page.locator('.badge')).toHaveCount(0)
  await page.getByText('Réti’s study').click()
  await expectStatus(page)
  await expect(page.locator('.goal')).toHaveCount(0)
  await expect(page.locator('nav .difficulty')).toHaveText('Extreme')
  await expect(page.getByRole('meter')).toHaveText(/[0-9]/)
  await expect(
    page.getByRole('link', { name: 'Analyze on Lichess' }),
  ).toBeVisible()
  await page.getByText('Load FEN').click()
  await expect(page.getByText('Free play')).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await page.keyboard.press('Escape')
  await page.getByText('Library').click()
  await page.getByText('Queen', { exact: true }).click()
  const bar = page.getByRole('meter')
  await expectStatus(page)
  await expect(bar).toHaveText(/^\+/)
  await expect(bar).toHaveAttribute('data-white', 'false')
  await page.getByTitle('Flip board').click()
  await expect(bar).toHaveAttribute('data-flipped', 'true')
  await expect(bar).toHaveText(/^\+/)
})

test('time changes preserve library difficulty', async ({ page }) => {
  await openTrainer(page)
  const card = page.getByRole('link', { name: /The opposition/ })
  await expect(card.locator('.difficulty')).toHaveText('Easy')
  await card.click()
  const badge = page.locator('nav .difficulty')
  await expect(badge).toHaveText('Easy')
  await page.getByRole('slider').fill('20')
  await page.getByText('Restart game').click()
  await expect(badge).toHaveText('Easy')
  await page.reload()
  await expect(badge).toHaveText('Easy')
  await page.getByTitle('Random position').click()
  await expect(badge).toHaveText(/^(Easy|Medium|Hard)$/)
})

test('Beginner drills and Beginner-only shuffle', async ({ page }) => {
  await page.goto('/')
  const beginner = page.getByRole('checkbox', { name: 'Beginner' })
  await expect(beginner).not.toBeChecked()
  await beginner.check()
  for (const name of ['Easy', 'Medium', 'Hard'])
    await page.getByRole('checkbox', { name, exact: true }).uncheck()
  await saveRating(page)
  const groups = page.locator('.library section')
  await expect(groups.first().getByRole('heading')).toHaveText(
    'Basic Checkmates',
  )
  await expect(groups.nth(1).getByRole('heading')).toHaveText('Fundamentals')
  const card = groups.nth(1).getByRole('link').first()
  await expect(card).toContainText('Distant opposition')
  await expect(card.locator('.difficulty')).toHaveText('Beginner')
  await card.click()
  await expectStatus(page)
  await expect(page.locator('nav .difficulty')).toHaveText('Beginner')
  await page.reload()
  await page.getByTitle('Random position').click()
  await expect(page).not.toHaveURL(/fund-distant-opposition$/)
  await expect(page.locator('nav .difficulty')).toHaveText('Beginner')
})

test('shuffle filters leave the library intact', async ({ page }) => {
  await page.goto('/')
  const level = (name: string) =>
    page.getByRole('checkbox', { name, exact: true })
  for (const name of ['Easy', 'Medium', 'Hard'])
    await expect(level(name)).toBeChecked()
  await expect(level('Extreme')).not.toBeChecked()
  await saveRating(page)
  await page.getByTitle('Settings').click()
  await level('Extreme').check()
  for (const name of ['Easy', 'Medium', 'Hard']) await level(name).uncheck()
  await expect(level('Extreme')).toBeDisabled()
  await page.getByText('Save settings').click()
  await page.reload()
  await expect(page.getByRole('link', { name: /The opposition/ })).toBeVisible()
  await page.getByText('Random position').click()
  const badge = page.locator('nav .difficulty')
  await expect(badge).toHaveText('Extreme')
  const first = page.url()
  await page.getByTitle('Random position').click()
  await expect(page).not.toHaveURL(first)
  await expect(badge).toHaveText('Extreme')
  await page.getByTitle('Settings').click()
  await level('Easy').check()
  await level('Extreme').uncheck()
  await page.getByText('Save settings').click()
  await page.getByTitle('Random position').click()
  await expect(badge).toHaveText('Easy')
})

test('reset confirms and clears only progress', async ({ page }) => {
  await openTrainer(page)
  await page.evaluate(() => localStorage.setItem('unrelated', 'keep'))
  for (const title of ['The opposition', 'Réti’s study', 'Two rooks'])
    await page.getByRole('checkbox', { name: title + ' completed' }).check()
  await page.reload()
  const checked = page.locator('.completed input:checked')
  await expect(checked).toHaveCount(3)
  await page
    .getByRole('checkbox', { name: 'The opposition completed' })
    .uncheck()
  await page.reload()
  await expect(checked).toHaveCount(2)
  await page.getByTitle('Settings').click()
  const reset = page.getByText('Reset all progress')
  page.once('dialog', (dialog) => dialog.dismiss())
  await reset.click()
  await expect(checked).toHaveCount(2)
  page.once('dialog', (dialog) => dialog.accept())
  await reset.click()
  await expect(reset).toBeDisabled()
  await page.reload()
  await expect(page.getByText('Endgame library')).toBeVisible()
  await expect(checked).toHaveCount(0)
  expect(await page.evaluate(() => localStorage.getItem('unrelated'))).toBe(
    'keep',
  )
  await page.getByTitle('Settings').click()
  await expect(page.getByRole('spinbutton')).toHaveValue('1600')
})

test('categories may overlap or omit positions but cannot repeat or invent IDs', () => {
  const ids = new Set(['shared', 'unlisted'])
  const group = { id: 'first', name: 'First', positions: ['shared'] }
  validateCategories([group, { ...group, id: 'second', name: 'Second' }], ids)
  expect(() => validateCategories([group, group], ids)).toThrow(/category ID/)
  for (const positions of [['shared', 'shared'], ['unknown']]) {
    expect(() => validateCategories([{ ...group, positions }], ids)).toThrow()
  }
})

test('shared progress and category-specific Next', async ({ page }) => {
  await page.clock.install()
  await openTrainer(page, '/#play/fund-the-double-chase')
  await page.evaluate(() =>
    localStorage.setItem(
      'endrush.completed',
      JSON.stringify(['fund-the-double-chase']),
    ),
  )
  await page.reload()
  const completed = page.getByRole('checkbox', {
    name: 'Réti’s study completed',
  })
  await expect(completed).toBeChecked()
  const advance = async () => {
    await expectStatus(page)
    await page.clock.fastForward(41000)
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Close' })
      .click()
    await expect(button(page, 'Restart game')).toBeVisible()
    await button(page, 'Next position').click()
  }
  await advance()
  await expect(page).toHaveURL(/#play\/fund-a-pawn-standoff$/)
  await page.getByText('Library').click()
  await expect(completed).toBeChecked()
  await completed.uncheck()
  await page.getByText('Réti’s study').click()
  await page.reload()
  await expect(completed).not.toBeChecked()
  await advance()
  await expect(page).toHaveURL(/#play\/pawn-avalanche$/)
})

test('slider changes persist for the next attempt', async ({ page }) => {
  await page.clock.install()
  await openTrainer(page, '/#play/the-opposition')
  await expectStatus(page)
  await page.clock.pauseAt(
    new Date(await page.evaluate(() => Date.now() + 1000)),
  )
  const slider = page.getByRole('slider', { name: 'On restart' })
  const clock = page.getByLabel('Your time')
  const opponent = page.getByLabel('Opponent time')
  const before = await clock.textContent()
  await expect(slider).toHaveValue('30')
  await slider.fill('73')
  await expect(clock).toHaveText(before!)
  await expect(opponent).toHaveText('00:30.0')
  await expect(page.locator('.row')).toHaveText('1.Kxe7')
  await page.getByText('Restart game').click()
  await expect(clock).toHaveText('01:13.0')
  await expect(opponent).toHaveText('00:30.0')
  await expectStatus(page, 'Opponent’s move')
  await slider.fill('1')
  await page.clock.runFor(2200)
  await expectStatus(page)
  await slider.fill('180')
  await page.clock.fastForward(74000)
  await page.getByText('Retry').click()
  await expect(clock).toHaveText('03:00.0')
  await expect(opponent).toHaveText('00:30.0')
  await page.getByText('Library').click()
  const card = page.getByRole('link', { name: /The opposition/ })
  await expect(card).toContainText('180s')
  await page.getByText('Réti’s study').click()
  await expect(slider).toHaveValue('40')
  await page.goBack()
  await card.click()
  await page.reload()
  await expect(slider).toHaveValue('180')
  await expect(clock).toHaveText('03:00.0')
  await expect(opponent).toHaveText('00:30.0')
  await page.getByRole('button', { name: 'Reset', exact: true }).click()
  await expect(slider).toHaveValue('30')
  await page.reload()
  await expect(slider).toHaveValue('30')
})
