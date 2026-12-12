import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => window.localStorage.clear())
  await page.reload()
})

test('completes level 1, unlocks level 2, and survives reload', async ({ page }) => {
  await page.getByRole('button', { name: 'Начать дело' }).click()
  await page.getByRole('button', { name: 'Начать анализ' }).click()
  await page.getByRole('button', { name: 'Сравнить число заказов' }).click()
  await page.getByRole('button', { name: 'Посчитать средний чек' }).click()
  await page.getByRole('button', { name: 'Поставить диагноз' }).click()
  await page
    .getByRole('button', {
      name: 'Выручка выросла из-за среднего чека, но заказов стало меньше',
    })
    .click()
  await page.getByRole('button', { name: 'Подтвердить диагноз' }).click()

  await expect(page.locator('.result-panel')).toContainText('Сигнал найден')
  await expect(page.locator('.result-panel')).toContainText('90')

  await page.getByRole('button', { name: 'Следующий уровень' }).click()
  await expect(page.locator('.game-hero h1')).toHaveText('Воронка')

  await page.reload()
  await expect(page.locator('.game-hero h1')).toHaveText('Воронка')

  await page.locator('.back-link').click()
  await expect(page.locator('.hero-stats')).toContainText('1/12')
})

test('exports and re-imports progress', async ({ page }) => {
  await page.getByRole('button', { name: 'Начать дело' }).click()
  await page.getByRole('button', { name: 'Начать анализ' }).click()
  await page.getByRole('button', { name: 'Сравнить число заказов' }).click()
  await page.getByRole('button', { name: 'Посчитать средний чек' }).click()
  await page.getByRole('button', { name: 'Поставить диагноз' }).click()
  await page
    .getByRole('button', {
      name: 'Выручка выросла из-за среднего чека, но заказов стало меньше',
    })
    .click()
  await page.getByRole('button', { name: 'Подтвердить диагноз' }).click()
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
  await page.getByRole('button', { name: 'Слить', exact: true }).click()
  await expect(page.locator('.hero-stats')).toContainText('1/12')
})

test('has no horizontal overflow on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/#/play/1')
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBe(390)
  await page.getByRole('button', { name: 'Начать анализ' }).click()
  await page.getByRole('button', { name: 'Сравнить число заказов' }).click()
  await page.getByRole('button', { name: 'Посчитать средний чек' }).click()
  await page.getByRole('button', { name: 'Поставить диагноз' }).click()
  await page
    .getByRole('button', {
      name: 'Выручка выросла из-за среднего чека, но заказов стало меньше',
    })
    .click()
  await page.getByRole('button', { name: 'Подтвердить диагноз' }).click()
  await expect(page.locator('.result-stars .star-filled')).toHaveCount(3)
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBe(390)
})
