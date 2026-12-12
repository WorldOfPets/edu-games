import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.goto('/#/prompt-forge')
  await page.evaluate(() => window.localStorage.clear())
  await page.reload()
})

test('assembles the level 1 agent and unlocks level 2', async ({ page }) => {
  await page.getByRole('button', { name: /Начать испытание/ }).click()
  for (const name of ['Роль', 'Контекст', 'Формат']) {
    await page.locator('.pfa-module').filter({ hasText: name }).first().click()
  }
  await page.getByRole('button', { name: /Запустить агента/ }).click()

  await expect(page.locator('.pfa-result')).toContainText('Чисто!', { timeout: 12_000 })
  await expect(page.locator('.pfa-result-score strong')).toHaveText('100')
  await expect(page.locator('.pfa-gate.is-pass')).toHaveCount(3)

  await page.locator('.pfa-back').click()
  await expect(page.locator('.pfa-hero-stats')).toContainText('1/12')
})

test('a failed gate explains the risk and allows a fix', async ({ page }) => {
  await page.getByRole('button', { name: /Начать испытание/ }).click()
  for (const name of ['Роль', 'Контекст', 'Обещание срока']) {
    await page.locator('.pfa-module').filter({ hasText: name }).first().click()
  }
  await page.getByRole('button', { name: /Запустить агента/ }).click()

  await expect(page.locator('.pfa-result')).toContainText('Агент застрял', { timeout: 12_000 })
  await expect(page.locator('.pfa-result')).toContainText('Ворота 1 не открылись')
  await expect(page.locator('.pfa-result-hint')).toContainText('Подсказка')

  await page.locator('.pfa-module').filter({ hasText: 'Обещание срока' }).first().click()
  await page.locator('.pfa-module').filter({ hasText: 'Формат' }).first().click()
  await page.getByRole('button', { name: /Запустить агента/ }).click()

  await expect(page.locator('.pfa-result')).toContainText('Чисто!', { timeout: 12_000 })
  await expect(page.locator('.pfa-result-score strong')).toHaveText('88')
  await expect(page.locator('.pfa-result .pfa-star.is-filled')).toHaveCount(2)
})

test('exports and re-imports progress', async ({ page }) => {
  await page.getByRole('button', { name: /Начать испытание/ }).click()
  for (const name of ['Роль', 'Контекст', 'Формат']) {
    await page.locator('.pfa-module').filter({ hasText: name }).first().click()
  }
  await page.getByRole('button', { name: /Запустить агента/ }).click()
  await expect(page.locator('.pfa-result')).toContainText('Чисто!', { timeout: 12_000 })
  await page.locator('.pfa-back').click()

  const downloadPromise = page.waitForEvent('download')
  await page.locator('.pfa-topbar-actions').getByRole('button', { name: 'Экспорт' }).click()
  const download = await downloadPromise
  const path = await download.path()
  expect(path).toBeTruthy()

  await page.evaluate(() => window.localStorage.clear())
  await page.reload()
  await expect(page.locator('.pfa-hero-stats')).toContainText('0/12')

  await page.locator('input[type="file"]').setInputFiles(path!)
  await expect(page.locator('.pfa-modal')).toContainText('Найден прогресс')
  await page.getByRole('button', { name: 'Слить' }).click()
  await expect(page.locator('.pfa-hero-stats')).toContainText('1/12')
})

test('mobile arena has no horizontal overflow', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/#/prompt-forge/play/1')
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBe(390)
  await page.locator('.pfa-module').filter({ hasText: 'Роль' }).first().click()
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBe(390)
})
