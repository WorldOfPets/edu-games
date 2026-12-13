import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { mkdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const STORAGE_KEY = 'skillforge.bridge-gap-arcade.v1'
const EVIDENCE_DIR = 'qa/evidence/bridge-gap-arcade'
const AXE_SOURCE = readFileSync(resolve('node_modules/axe-core/axe.min.js'), 'utf8')

type AxeViolation = {
  id: string
  impact: string | null
  help: string
  nodes: Array<{ target: string[] }>
}

async function axeViolations(page: Page): Promise<AxeViolation[]> {
  await page.addScriptTag({ content: AXE_SOURCE })
  const results = await page.evaluate(async () => {
    const axe = (window as unknown as {
      axe: {
        run: (
          context: Document,
          options: Record<string, unknown>,
        ) => Promise<{ violations: AxeViolation[] }>
      }
    }).axe
    return axe.run(document, {
      runOnly: {
        type: 'tag',
        values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'],
      },
    })
  })
  return results.violations
}

function seededProgress(completed: number): string {
  const levels: Record<string, unknown> = {}
  for (let id = 1; id <= completed; id += 1) {
    levels[String(id)] = {
      stars: 3,
      bestScore: 100 + id,
      attempts: 1,
      completedAt: '2026-12-13T10:00:00.000Z',
    }
  }
  return JSON.stringify({
    schemaVersion: 1,
    app: 'skillforge',
    game: 'bridge-gap-arcade',
    exportedAt: '2026-12-13T10:00:00.000Z',
    levels,
  })
}

async function seed(page: Page, completed: number) {
  await page.goto('/#/arcade/bridge-gap')
  await page.evaluate(
    ([key, value]) => window.localStorage.setItem(key, value),
    [STORAGE_KEY, seededProgress(completed)] as const,
  )
  await page.reload()
  await expect(page.locator('.bridge-map')).toBeVisible()
}

async function expectNoPageOverflow(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  )
  expect(overflow).toBeLessThanOrEqual(1)
}

test.beforeAll(() => {
  mkdirSync(`${EVIDENCE_DIR}/screenshots`, { recursive: true })
})

test('map, run, progress and axe pass at 390, 768 and 1440', async ({ page }) => {
  test.setTimeout(120_000)
  const widths = [
    { width: 390, height: 844, name: '390' },
    { width: 768, height: 1024, name: '768' },
    { width: 1440, height: 900, name: '1440' },
  ]

  for (const viewport of widths) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height })
    await page.goto('/#/arcade/bridge-gap')
    await page.evaluate((key) => window.localStorage.removeItem(key), STORAGE_KEY)
    await page.reload()

    await expect(page.locator('.bridge-map')).toBeVisible()
    await expect(page.locator('.bridge-node')).toHaveCount(12)
    await expect(page.locator('.bridge-node').first()).toBeEnabled()
    await expect(page.locator('.bridge-node').nth(1)).toBeDisabled()
    await expectNoPageOverflow(page)
    expect(await axeViolations(page)).toEqual([])
    await page.screenshot({
      path: `${EVIDENCE_DIR}/screenshots/map-${viewport.name}.png`,
      fullPage: true,
    })

    await page.locator('.bridge-node').first().click()
    await expect(page.locator('.bridge-tile')).toHaveCount(7)
    await expect(page.locator('.bridge-cta')).toBeDisabled()
    await expectNoPageOverflow(page)
    expect(await axeViolations(page)).toEqual([])
    await page.waitForTimeout(700)
    await page.screenshot({
      path: `${EVIDENCE_DIR}/screenshots/run-${viewport.name}.png`,
      fullPage: true,
    })

    await page.locator('.bridge-tile').nth(0).click()
    await page.locator('.bridge-tile').nth(1).click()
    await page.locator('.bridge-tile').nth(3).click()
    await page.locator('.bridge-tile').nth(4).click()
    await expect(page.locator('.bridge-cta')).toBeEnabled()
    await page.locator('.bridge-cta').click()
    await expect(page.locator('.bridge-cta')).toHaveAttribute('aria-label', /^Дальше/, {
      timeout: 15_000,
    })
    await expect(page.locator('[aria-live="polite"]')).toContainText('3 из 3 звёзд')
    expect(await axeViolations(page)).toEqual([])

    const stored = await page.evaluate((key) => {
      const raw = window.localStorage.getItem(key)
      return raw ? (JSON.parse(raw) as { levels: Record<string, { stars: number }> }) : null
    }, STORAGE_KEY)
    expect(stored?.levels['1'].stars).toBe(3)

    await page.waitForTimeout(800)
    await page.screenshot({
      path: `${EVIDENCE_DIR}/screenshots/clear-${viewport.name}.png`,
      fullPage: true,
    })
  }
})

test('boss uses two concerns, five roles and returns to a 36-star map', async ({ page }) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 390, height: 844 })
  await seed(page, 11)
  await expect(page.locator('.bridge-stat')).toHaveAttribute('aria-label', /33\/36/)
  await expect(page.locator('.bridge-node').nth(11)).toBeEnabled()
  await expect(page.locator('.bridge-node').nth(11)).toHaveAttribute('aria-current', 'step')

  await page.locator('.bridge-node').nth(11).click()
  await expect(page.locator('.bridge-tile')).toHaveCount(8)
  await expect(page.locator('.bridge-goal-kicker')).toContainText('Ирина + Виктор')
  await expect(page.locator('.bridge-cta')).toBeDisabled()
  await page.waitForTimeout(700)
  await page.screenshot({
    path: `${EVIDENCE_DIR}/screenshots/boss-run-390.png`,
    fullPage: true,
  })
  expect(await axeViolations(page)).toEqual([])

  for (const index of [0, 1, 3, 4, 5]) {
    await page.locator('.bridge-tile').nth(index).click()
  }
  await page.locator('.bridge-cta').click()
  await expect(page.locator('.bridge-cta')).toHaveAttribute('aria-label', /^К карте/, {
    timeout: 15_000,
  })
  await expect(page.locator('[aria-live="polite"]')).toContainText('3 из 3 звёзд')
  await page.waitForTimeout(800)
  await page.screenshot({
    path: `${EVIDENCE_DIR}/screenshots/boss-clear-390.png`,
    fullPage: true,
  })

  const stored = await page.evaluate((key) => {
    const raw = window.localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as { levels: Record<string, { stars: number }> }) : null
  }, STORAGE_KEY)
  expect(stored?.levels['12'].stars).toBe(3)

  await page.locator('.bridge-cta').click()
  await expect(page.locator('.bridge-map')).toBeVisible()
  await expect(page.locator('.bridge-stat')).toHaveAttribute('aria-label', /36\/36/)
  await expect(page.locator('.bridge-node').nth(11)).toHaveAccessibleName(/3 из 3 звёзд/)
})

test('export carries a BOM and import accepts merge without a downgrade', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await seed(page, 2)

  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Экспорт прогресса' }).click()
  const download = await downloadPromise
  expect(download.suggestedFilename()).toBe('skillforge-bridge-gap-arcade-progress.json')
  const stream = await download.createReadStream()
  const chunks: Buffer[] = []
  for await (const chunk of stream) chunks.push(chunk as Buffer)
  const exported = Buffer.concat(chunks)
  expect(exported[0]).toBe(0xef)
  expect(exported[1]).toBe(0xbb)
  expect(exported[2]).toBe(0xbf)

  const imported = JSON.parse(exported.toString('utf8').replace(/^\uFEFF/, ''))
  imported.levels['1'].stars = 1
  imported.levels['1'].bestScore = 1
  imported.levels['3'] = {
    stars: 3,
    bestScore: 120,
    attempts: 1,
    completedAt: '2026-12-13T10:00:00.000Z',
  }
  const file = {
    name: 'bridge-progress.json',
    mimeType: 'application/json',
    buffer: Buffer.from(`\uFEFF${JSON.stringify(imported, null, 2)}`, 'utf8'),
  }
  await page.locator('input[type="file"]').first().setInputFiles(file)
  await expect(page.getByRole('status')).toContainText('Импорт готов.')
  await expect(page.locator('.bridge-node').nth(0)).toHaveAccessibleName(/3 из 3 звёзд/)
  await expect(page.locator('.bridge-node').nth(2)).toHaveAccessibleName(/3 из 3 звёзд/)
})

test('reduced motion keeps the loop playable', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize({ width: 390, height: 844 })
  await seed(page, 0)
  await page.locator('.bridge-node').first().click()
  await page.locator('.bridge-tile').nth(0).click()
  await page.locator('.bridge-tile').nth(1).click()
  await page.locator('.bridge-tile').nth(3).click()
  await page.locator('.bridge-cta').click()
  await expect(page.locator('.bridge-cta')).toHaveAttribute('aria-label', /^Дальше/, {
    timeout: 5000,
  })
  await expect(page.locator('[aria-live="polite"]')).toContainText('3 из 3 звёзд')
})

test('keyboard-only picks tiles, explains and returns to the map', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await seed(page, 0)
  await page.locator('.bridge-node').first().click()
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  for (const key of ['1', '2', '4']) {
    await page.keyboard.press(key)
  }
  await expect(page.locator('.bridge-tile').nth(3)).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('Space')
  await expect(page.locator('.bridge-cta')).toHaveAttribute('aria-label', /^Дальше/, {
    timeout: 5000,
  })
  await page.keyboard.press('m')
  await expect(page.locator('.bridge-map')).toBeVisible()
  await expect(page.locator('.bridge-node').first()).toHaveAccessibleName(/3 из 3 звёзд/)
})

test('a failed retelling names the cause and passes axe', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await seed(page, 0)
  await page.locator('.bridge-node').first().click()
  for (const index of [0, 1, 5]) {
    await page.locator('.bridge-tile').nth(index).click()
  }
  await page.locator('.bridge-cta').click()
  await expect(page.locator('.bridge-reason')).toContainText('Жаргон', {
    timeout: 5000,
  })
  await expect(page.locator('[aria-live="polite"]')).toContainText('Жаргон')
  expect(await axeViolations(page)).toEqual([])
})
