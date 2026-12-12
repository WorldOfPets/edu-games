import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.goto('/#/prompt-forge')
  await page.evaluate(() => {
    window.localStorage.clear()
  })
  await page.reload()
})

test('builds the level 1 agent and unlocks level 2', async ({ page }) => {
  await page.getByRole('button', { name: 'Собрать агента' }).click()
  await page.getByRole('button', { name: 'Открыть модули' }).click()
  await page.getByRole('button', { name: 'Роль' }).click()
  await page.getByRole('button', { name: 'Контекст' }).click()
  await page.getByRole('button', { name: 'Формат' }).click()
  await page.getByRole('button', { name: 'Запустить тесты' }).click()

  await expect(page.locator('.pf-result')).toContainText('Чистая сборка')
  await expect(page.locator('.pf-result .result-score strong')).toHaveText('100')
  await expect(page.locator('.pf-case.is-fail')).toHaveCount(0)

  await page.locator('.back-link').click()
  await expect(page.locator('.hero-stats')).toContainText('1/12')
})

test('exports and re-imports prompt progress', async ({ page }) => {
  await page.getByRole('button', { name: 'Собрать агента' }).click()
  await page.getByRole('button', { name: 'Открыть модули' }).click()
  await page.getByRole('button', { name: 'Роль' }).click()
  await page.getByRole('button', { name: 'Контекст' }).click()
  await page.getByRole('button', { name: 'Формат' }).click()
  await page.getByRole('button', { name: 'Запустить тесты' }).click()
  await page.locator('.back-link').click()

  const downloadPromise = page.waitForEvent('download')
  await page.locator('.topbar-actions').getByRole('button', { name: 'Экспорт', exact: true }).click()
  const download = await downloadPromise
  const path = await download.path()
  expect(path).toBeTruthy()

  await page.evaluate(() => window.localStorage.clear())
  await page.reload()
  await expect(page.locator('.hero-stats')).toContainText('0/12')

  await page.locator('.topbar-actions').getByRole('button', { name: 'Импорт', exact: true }).click()
  await page.locator('input[type="file"]').setInputFiles(path!)
  await expect(page.locator('.modal')).toContainText('уровень')
  await page.getByRole('button', { name: 'Слить', exact: true }).click()
  await expect(page.locator('.hero-stats')).toContainText('1/12')
})

test('failed tests explain the risk and allow a fix', async ({ page }) => {
  await page.getByRole('button', { name: 'Собрать агента' }).click()
  await page.getByRole('button', { name: 'Открыть модули' }).click()
  await page.getByRole('button', { name: 'Роль' }).click()
  await page.getByRole('button', { name: 'Контекст' }).click()
  await page.getByRole('button', { name: 'Обещание срока' }).click()
  await page.getByRole('button', { name: 'Запустить тесты' }).click()

  await expect(page.locator('.pf-report')).toContainText('есть падения')
  await expect(page.locator('.pf-report-case.fail')).not.toHaveCount(0)

  await page.getByRole('button', { name: 'Обещание срока' }).click()
  await page.getByRole('button', { name: 'Формат' }).click()
  await page.getByRole('button', { name: 'Запустить тесты' }).click()

  await expect(page.locator('.pf-result')).toContainText('Работает, но можно чище')
  await expect(page.locator('.pf-result .result-score strong')).toHaveText('88')
  await expect(page.locator('.pf-result .star-filled')).toHaveCount(2)
})

test('mobile prompt forge has no horizontal overflow', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/#/prompt-forge/play/1')
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBe(390)
  await page.getByRole('button', { name: 'Открыть модули' }).click()
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBe(390)
})
