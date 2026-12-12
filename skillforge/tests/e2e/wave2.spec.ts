import { expect, test } from '@playwright/test'

test('ml flow builds a clean pipeline for level 1', async ({ page }) => {
  await page.goto('/#/games/ml-flow/play/1')
  await page.getByRole('button', { name: /Дедуп \+ медиана/ }).click()
  await page.getByRole('button', { name: /Отношения долга/ }).click()
  await page.getByRole('button', { name: /Логистическая регрессия/ }).click()
  await page.getByRole('button', { name: /Recall@10%/ }).click()
  await page.getByRole('button', { name: /Запустить 3 теста/ }).click()

  const main = page.locator('main')
  await expect(main).toContainText(/все тесты зелёные/i)
  await expect(main).toContainText('Сборка прошла проверки')
  await expect(main).toContainText('3 из 3')
})

test('legacy maze audits the contour and passes level 1', async ({ page }) => {
  await page.goto('/#/games/legacy-maze/play/1')
  await page.getByRole('button', { name: /Орион.*Склад-84.*Компас/ }).click()

  await page.locator('button:visible').filter({ hasText: /^\s*Дальше\s*$/ }).click()
  await page.getByRole('button', { name: /Интервью \+ конфигурации/ }).click()

  await page.locator('button:visible').filter({ hasText: /^\s*Дальше\s*$/ }).click()
  await page.getByRole('button', { name: /Внести в реестр/ }).click()

  await page.locator('button:visible').filter({ hasText: 'Проверить план' }).click()

  const main = page.locator('main')
  await expect(main).toContainText('Карта принята')
  await expect(main).toContainText('98')
  await expect(main).toContainText('3 из 3')
})

test('flow factory survives the supplier event and passes level 1', async ({ page }) => {
  await page.goto('/#/games/flow-factory/play/1')
  await page.getByRole('button', { name: /Второй пресс/ }).click()
  await page.getByRole('button', { name: /Рабочий буфер/ }).click()
  await page.getByRole('button', { name: /Полная смена/ }).click()
  await page.getByRole('button', { name: /Запустить смену/ }).click()

  await page.getByRole('button', { name: /Срочная догрузка/ }).click()

  const main = page.locator('main')
  await expect(main).toContainText('Что показала смена')
  await expect(main).toContainText('97/100')
  await expect(main).toContainText('3★')
})
