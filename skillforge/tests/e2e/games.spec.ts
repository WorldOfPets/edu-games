import { expect, test } from '@playwright/test'

const games = [
  { slug: 'zero-day', title: 'Zero Day: Office' },
  { slug: 'archipelago', title: 'Archipelago' },
  { slug: 'product-pulse', title: 'Product Pulse' },
  { slug: 'ml-flow', title: 'ML Flow' },
  { slug: 'legacy-maze', title: 'Legacy Maze' },
  { slug: 'flow-factory', title: 'Flow Factory' },
  { slug: 'data-detective', title: 'Data Detective' },
  { slug: 'bridge-the-gap', title: 'Bridge the Gap' },
  { slug: 'crisis-bridge', title: 'Crisis Bridge' },
  { slug: 'comms-relay', title: 'Comms Relay' },
  { slug: 'tiny-machine', title: 'Tiny Machine' },
  { slug: 'logic-gate-lab', title: 'Logic Gate Lab' },
  { slug: 'civic-stack', title: 'Civic Stack' },
  { slug: 'vim-quest', title: 'Vim Quest' },
  { slug: 'compliance-quest', title: 'Compliance Quest' },
  { slug: 'domain-detective', title: 'Domain Detective' },
  { slug: 'learning-loop', title: 'Learning Loop' },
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
  await expect(links).toHaveCount(18)
  await expect(links.nth(0)).toHaveAttribute('href', '#/prompt-forge')
  await expect(links.nth(1)).toHaveAttribute('href', '#/games/zero-day')
  await expect(links.nth(2)).toHaveAttribute('href', '#/games/archipelago')
  await expect(links.nth(3)).toHaveAttribute('href', '#/games/product-pulse')
  await expect(links.nth(4)).toHaveAttribute('href', '#/games/ml-flow')
  await expect(links.nth(5)).toHaveAttribute('href', '#/games/legacy-maze')
  await expect(links.nth(6)).toHaveAttribute('href', '#/games/flow-factory')
  await expect(links.nth(7)).toHaveAttribute('href', '#/games/data-detective')
  await expect(links.nth(8)).toHaveAttribute('href', '#/games/bridge-the-gap')
  await expect(links.nth(9)).toHaveAttribute('href', '#/games/crisis-bridge')
  await expect(links.nth(10)).toHaveAttribute('href', '#/games/comms-relay')
  await expect(links.nth(11)).toHaveAttribute('href', '#/games/tiny-machine')
  await expect(links.nth(12)).toHaveAttribute('href', '#/games/logic-gate-lab')
  await expect(links.nth(13)).toHaveAttribute('href', '#/games/civic-stack')
  await expect(links.nth(14)).toHaveAttribute('href', '#/games/vim-quest')
  await expect(links.nth(15)).toHaveAttribute('href', '#/games/compliance-quest')
  await expect(links.nth(16)).toHaveAttribute('href', '#/games/domain-detective')
  await expect(links.nth(17)).toHaveAttribute('href', '#/games/learning-loop')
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
