import { expect, test } from '@playwright/test'

const games = [
  { slug: 'zero-day', title: 'Zero Day: Office' },
  { slug: 'archipelago', title: 'Archipelago' },
  { slug: 'product-pulse', title: 'Product Pulse' },
]

for (const game of games) {
  test(`${game.title} hub and first level render without errors`, async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))

    await page.goto(`/#/games/${game.slug}`)
    await expect(page).toHaveTitle(new RegExp(game.title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
    await expect(page.locator('h1').first()).toBeVisible()

    await page.goto(`/#/games/${game.slug}/play/1`)
    await expect(page.locator('h1').first()).toBeVisible()
    expect(errors).toEqual([])
  })
}

test('signal hub links to every game', async ({ page }) => {
  await page.goto('/#/')
  const links = page.locator('#games a.game-card')
  await expect(links).toHaveCount(4)
  await expect(links.nth(0)).toHaveAttribute('href', '#/prompt-forge')
  await expect(links.nth(1)).toHaveAttribute('href', '#/games/zero-day')
  await expect(links.nth(2)).toHaveAttribute('href', '#/games/archipelago')
  await expect(links.nth(3)).toHaveAttribute('href', '#/games/product-pulse')
})

test('new game hubs have no horizontal overflow on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  for (const game of games) {
    await page.goto(`/#/games/${game.slug}`)
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
      .toBe(390)
  }
})
