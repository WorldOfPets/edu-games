// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { createElement } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import GameApp from '../../src/games/vim-quest/GameApp'
import type { VimLevel, VimQuestProgress } from '../../src/games/vim-quest/types'
import {
  getVimQuestLevel,
  vimQuestChapters,
  vimQuestLevels,
} from '../../src/games/vim-quest/levels'
import {
  applyKey,
  applyKeys,
  createEditor,
  evaluateGoals,
  formatKeys,
  goalsDone,
  modeLabel,
  pendingDisplay,
  scoreForSteps,
  starsForSteps,
} from '../../src/games/vim-quest/engine'
import {
  VIM_QUEST_ACHIEVEMENTS,
  VIM_QUEST_STORAGE_KEY,
  createVimQuestProgress,
  getVimQuestChapterCompleted,
  getVimQuestChapterStars,
  getVimQuestCompletedCount,
  getVimQuestLevelProgress,
  getVimQuestNextLevel,
  getVimQuestTotalStars,
  isVimQuestLevelUnlocked,
  loadVimQuestProgress,
  mergeVimQuestProgress,
  parseVimQuestProgress,
  recordVimQuestRun,
  saveVimQuestProgress,
  serializeVimQuestProgress,
} from '../../src/games/vim-quest/progress'

const PASS = { passed: true, stars: 3 as const, score: 100, steps: 4, mistakes: 0 }
const FAIL = { passed: false, stars: 0 as const, score: 0, steps: 99, mistakes: 5 }

afterEach(() => {
  cleanup()
})

function solve(level: VimLevel) {
  return applyKeys(level, createEditor(level), level.solution)
}

function complete(progress: VimQuestProgress, levelId: number): VimQuestProgress {
  return recordVimQuestRun(progress, levelId, PASS)
}

describe('Vim Quest levels', () => {
  it('has 12 levels in 3 chapters of 4 plus a final boss', () => {
    expect(vimQuestLevels).toHaveLength(12)
    expect(vimQuestChapters.map((chapter) => chapter.id)).toEqual([1, 2, 3])
    for (const chapter of [1, 2, 3] as const) {
      expect(vimQuestLevels.filter((level) => level.chapter === chapter)).toHaveLength(4)
    }
    expect(vimQuestLevels.map((level) => level.id)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12,
    ])
    expect(getVimQuestLevel(12)?.boss).toBe(true)
    expect(getVimQuestLevel(12)?.chapter).toBe(3)
  })

  it('keeps briefs short and files concrete', () => {
    for (const level of vimQuestLevels) {
      expect(level.brief.trim().split(/\s+/).length).toBeLessThanOrEqual(60)
      expect(level.file).toMatch(/\.(env|yml|log|conf|txt)$/)
      expect(level.tree).toContain(level.file)
      expect(level.initial).not.toEqual(level.target)
      expect(level.budget).toBeGreaterThan(level.par)
      expect(level.par).toBeGreaterThan(0)
      expect(level.goals.length).toBeGreaterThanOrEqual(2)
    }
  })

  it('unlocks mechanics in the promised chapters', () => {
    for (const level of vimQuestLevels) {
      if (level.chapter === 1) {
        expect(level.features).not.toContain('macros')
        expect(level.features).not.toContain('substitute')
        expect(level.features).not.toContain('visual')
      }
      if (level.chapter === 2) {
        expect(level.features).not.toContain('macros')
        expect(level.features).not.toContain('substitute')
      }
      if (level.chapter === 3) {
        expect(level.features).toContain('macros')
      }
      if (level.id >= 10) {
        expect(level.features).toContain('substitute')
      }
    }
    expect(getVimQuestLevel(5)?.features).toContain('change')
    expect(getVimQuestLevel(6)?.features).toContain('visual')
    expect(getVimQuestLevel(6)?.features).toContain('yank')
    expect(getVimQuestLevel(7)?.features).toContain('registers')
    expect(getVimQuestLevel(8)?.features).toContain('search')
  })

  it('solves every level with its supported solution and earns three stars', () => {
    for (const level of vimQuestLevels) {
      const solved = solve(level)
      const goals = evaluateGoals(level, solved)
      expect(goalsDone(level, solved), `level ${level.id} goals: ${goals.map((goal) => `${goal.id}=${goal.done}`).join(', ')}`).toBe(true)
      expect(solved.lines).toEqual(level.target)
      expect(solved.mode).toBe('normal')
      expect(solved.mistakes, `level ${level.id} mistakes`).toBe(0)
      expect(solved.steps).toBe(level.solution.length)
      expect(solved.steps).toBeLessThanOrEqual(level.budget)
      expect(starsForSteps(level, solved.steps), `level ${level.id} steps ${solved.steps} par ${level.par}`).toBe(3)
    }
  })
})

describe('Vim engine', () => {
  it('starts in NORMAL with a cursor and a clean step counter', () => {
    const level = getVimQuestLevel(1)!
    const state = createEditor(level)
    expect(state.mode).toBe('normal')
    expect(modeLabel(state)).toBe('NORMAL')
    expect(state.cursor).toEqual({ line: 0, col: 0 })
    expect(state.steps).toBe(0)
    expect(pendingDisplay(state)).toBe('—')
  })

  it('moves with hjkl and counts', () => {
    const level = getVimQuestLevel(1)!
    let state = createEditor(level)
    state = applyKey(level, state, 'j')
    expect(state.cursor).toEqual({ line: 1, col: 0 })
    state = applyKey(level, state, '9')
    expect(pendingDisplay(state)).toBe('9')
    state = applyKey(level, state, 'l')
    expect(state.cursor).toEqual({ line: 1, col: 9 })
    state = applyKey(level, state, 'k')
    expect(state.cursor.line).toBe(0)
    expect(state.steps).toBe(4)
  })

  it('moves by words and to line boundaries', () => {
    const level = getVimQuestLevel(5)!
    let state = createEditor(level)
    state = applyKey(level, state, 'w')
    state = applyKey(level, state, 'w')
    expect(state.cursor).toEqual({ line: 0, col: 5 })
    state = applyKey(level, state, 'e')
    expect(state.cursor).toEqual({ line: 0, col: 7 })
    state = applyKey(level, state, 'b')
    expect(state.cursor).toEqual({ line: 0, col: 5 })
    state = applyKey(level, state, '0')
    expect(state.cursor.col).toBe(0)
    state = applyKey(level, state, '$')
    expect(state.cursor.col).toBe(7)
  })

  it('inserts after the cursor, tracks goals live and returns to NORMAL with Esc', () => {
    const level = getVimQuestLevel(2)!
    let state = createEditor(level)
    state = applyKey(level, state, '$')
    state = applyKey(level, state, 'a')
    expect(state.mode).toBe('insert')
    state = applyKey(level, state, '0')
    expect(state.lines[0]).toBe('PORT=3000')
    const beforeEscape = evaluateGoals(level, state)
    expect(beforeEscape.find((goal) => goal.id === 'port')?.done).toBe(true)
    expect(beforeEscape.find((goal) => goal.id === 'target')?.done).toBe(true)
    expect(beforeEscape.find((goal) => goal.id === 'normal')?.done).toBe(false)
    expect(goalsDone(level, state)).toBe(false)
    state = applyKey(level, state, 'Escape')
    expect(state.mode).toBe('normal')
    expect(goalsDone(level, state)).toBe(true)
  })

  it('opens new lines and supports undo', () => {
    const level = getVimQuestLevel(3)!
    let state = createEditor(level)
    state = applyKey(level, state, 'o')
    expect(state.mode).toBe('insert')
    state = applyKey(level, state, 'X')
    state = applyKey(level, state, 'Escape')
    expect(state.lines).toContain('X')
    state = applyKey(level, state, 'u')
    expect(state.lines).toEqual(level.initial)
  })

  it('deletes lines, fills the unnamed register and restores with undo', () => {
    const level = getVimQuestLevel(3)!
    let state = createEditor(level)
    state = applyKey(level, state, 'j')
    state = applyKey(level, state, 'd')
    expect(state.pending).toBe('operator')
    state = applyKey(level, state, 'd')
    expect(state.lines).toEqual(['boot ok', 'listen :8080'])
    expect(state.registers['']?.text).toBe('debug: cache=off')
    expect(state.registers['']?.linewise).toBe(true)
    state = applyKey(level, state, 'u')
    expect(state.lines).toEqual(level.initial)
  })

  it('changes an inner word with ciw', () => {
    const level = getVimQuestLevel(5)!
    let state = createEditor(level)
    state = applyKeys(level, state, ['w', 'w', 'c', 'i', 'w'])
    expect(state.mode).toBe('insert')
    expect(state.lines[0]).toBe('mode=')
    state = applyKeys(level, state, ['p', 'r', 'o', 'd', 'Escape'])
    expect(state.lines[0]).toBe('mode=prod')
    expect(goalsDone(level, state)).toBe(true)
  })

  it('yanks and pastes a visual line block', () => {
    const level = getVimQuestLevel(6)!
    let state = createEditor(level)
    state = applyKeys(level, state, ['V', 'j'])
    expect(state.mode).toBe('visual-line')
    state = applyKey(level, state, 'y')
    expect(state.mode).toBe('normal')
    expect(state.registers['0']?.linewise).toBe(true)
    expect(state.registers['0']?.text).toBe('db: postgres\ncache: redis')
    state = applyKeys(level, state, ['G', 'p'])
    expect(state.lines).toEqual(level.target)
    expect(goalsDone(level, state)).toBe(true)
  })

  it('deletes a characterwise visual selection', () => {
    const level = getVimQuestLevel(6)!
    let state = createEditor(level)
    state = applyKeys(level, state, ['v', 'l', 'd'])
    expect(state.lines[0]).toBe(': postgres')
    expect(state.mode).toBe('normal')
  })

  it('moves a line through named register a', () => {
    const level = getVimQuestLevel(7)!
    let state = createEditor(level)
    state = applyKeys(level, state, ['"', 'a', 'd', 'd'])
    expect(state.registers.a?.text).toBe('move: this')
    expect(state.registers.a?.linewise).toBe(true)
    state = applyKeys(level, state, ['G', 'p'])
    expect(state.lines).toEqual(level.target)
    expect(goalsDone(level, state)).toBe(true)
  })

  it('searches with / and repeats with n and N', () => {
    const level = getVimQuestLevel(8)!
    let state = createEditor(level)
    state = applyKeys(level, state, ['/', 'e', 'r', 'r', 'o', 'r', 'Enter'])
    expect(state.mode).toBe('normal')
    expect(state.lastSearch).toBe('error')
    expect(state.searched).toBe(true)
    expect(state.cursor).toEqual({ line: 1, col: 6 })
    state = applyKey(level, state, 'n')
    expect(state.cursor).toEqual({ line: 3, col: 6 })
    state = applyKey(level, state, 'N')
    expect(state.cursor).toEqual({ line: 1, col: 6 })
  })

  it('runs whole-file substitutions', () => {
    const level = getVimQuestLevel(10)!
    let state = createEditor(level)
    state = applyKeys(level, state, level.solution.slice(0, -1))
    expect(state.mode).toBe('command')
    expect(state.command).toBe('%s/localhost/127.0.0.1/g')
    state = applyKey(level, state, 'Enter')
    expect(state.mode).toBe('normal')
    expect(state.lines).toEqual(level.target)
    expect(state.notice).toContain('Заменено')
  })

  it('records and replays a macro without charging inner steps twice', () => {
    const level = getVimQuestLevel(9)!
    let state = createEditor(level)
    state = applyKeys(level, state, ['q', 'a'])
    expect(state.recording).toBe('a')
    state = applyKeys(level, state, ['A', ':', ' ', 'o', 'k', 'Escape', 'j', 'q'])
    expect(state.recording).toBeNull()
    expect(state.macros.a).toHaveLength(7)
    const beforeReplay = state.steps
    state = applyKeys(level, state, ['3', '@', 'a'])
    expect(state.steps).toBe(beforeReplay + 3)
    expect(state.lines.every((line) => line.includes(': ok'))).toBe(true)
    expect(goalsDone(level, state)).toBe(true)
  })

  it('locks advanced features until their levels', () => {
    const level = getVimQuestLevel(1)!
    for (const key of ['c', 'v', 'y', 'q', '@', ':', '/', 'n']) {
      const state = applyKey(level, createEditor(level), key)
      expect(state.mistakes, `key ${key}`).toBe(1)
      expect(state.lines).toEqual(level.initial)
      expect(state.invalidTick).toBe(1)
    }
    const chapterTwo = getVimQuestLevel(6)!
    const named = applyKey(chapterTwo, createEditor(chapterTwo), '"')
    expect(named.mistakes).toBe(1)
    expect(named.notice).toContain('уровне 7')
  })

  it('cleans pending operators, visual mode and command mode with Esc', () => {
    const level = getVimQuestLevel(10)!
    let state = createEditor(level)
    state = applyKey(level, state, 'd')
    expect(pendingDisplay(state)).toBe('d…')
    state = applyKey(level, state, 'Escape')
    expect(state.pending).toBe('none')
    state = applyKey(level, state, 'v')
    expect(state.mode).toBe('visual')
    state = applyKey(level, state, 'Escape')
    expect(state.mode).toBe('normal')
    state = applyKey(level, state, ':')
    expect(state.mode).toBe('command')
    state = applyKey(level, state, 'Escape')
    expect(state.mode).toBe('normal')
  })

  it('counts digits inside operators and repeats linewise operations', () => {
    const level = getVimQuestLevel(4)!
    let state = createEditor(level)
    state = applyKeys(level, state, ['2', 'd', 'd'])
    expect(state.lines).toEqual(['replicas=1'])
    expect(state.steps).toBe(3)
  })

  it('scores stars from par, budget and failure', () => {
    const level = getVimQuestLevel(4)!
    expect(starsForSteps(level, 1)).toBe(3)
    expect(starsForSteps(level, level.par)).toBe(3)
    expect(starsForSteps(level, Math.round((level.par + level.budget) / 2))).toBe(2)
    expect(starsForSteps(level, level.budget)).toBe(1)
    expect(starsForSteps(level, level.budget + 1)).toBe(0)
    expect(scoreForSteps(level, level.par)).toEqual({ stars: 3, score: 100 })
    expect(scoreForSteps(level, level.budget + 1)).toEqual({ stars: 0, score: 0 })
  })

  it('formats solutions for the hint panel', () => {
    expect(formatKeys(['j', '9', 'l', 'x'])).toBe('j 9 l x')
    expect(formatKeys(['Escape', 'Enter', ' '])).toBe('Esc Enter ␣')
  })
})

describe('Vim Quest progress', () => {
  afterEach(() => {
    localStorage.clear()
  })

  it('starts empty, unlocks level 1 and points to the next level', () => {
    const progress = createVimQuestProgress()
    expect(getVimQuestCompletedCount(progress)).toBe(0)
    expect(getVimQuestTotalStars(progress)).toBe(0)
    expect(isVimQuestLevelUnlocked(progress, 1)).toBe(true)
    expect(isVimQuestLevelUnlocked(progress, 2)).toBe(false)
    expect(isVimQuestLevelUnlocked(progress, 99)).toBe(false)
    expect(getVimQuestNextLevel(progress)).toBe(1)
    expect(getVimQuestLevelProgress(progress, 1).status).toBe('unlocked')
  })

  it('records wins, unlocks the next level and adds achievements', () => {
    let progress = createVimQuestProgress()
    progress = recordVimQuestRun(progress, 1, PASS)
    expect(getVimQuestLevelProgress(progress, 1)).toMatchObject({
      status: 'completed',
      stars: 3,
      bestScore: 100,
      attempts: 1,
    })
    expect(isVimQuestLevelUnlocked(progress, 2)).toBe(true)
    expect(getVimQuestNextLevel(progress)).toBe(2)
    expect(progress.games['vim-quest'].achievements).toContain('first-command')
  })

  it('counts failed attempts without wiping best results', () => {
    let progress = createVimQuestProgress()
    progress = recordVimQuestRun(progress, 1, PASS)
    progress = recordVimQuestRun(progress, 1, FAIL)
    expect(getVimQuestLevelProgress(progress, 1)).toMatchObject({
      status: 'completed',
      stars: 3,
      bestScore: 100,
      attempts: 2,
    })
    progress = recordVimQuestRun(progress, 2, FAIL)
    expect(getVimQuestLevelProgress(progress, 2).status).toBe('unlocked')
    expect(getVimQuestLevelProgress(progress, 2).attempts).toBe(1)
    expect(getVimQuestCompletedCount(progress)).toBe(1)
  })

  it('tracks chapter counts and achievement milestones', () => {
    let progress = createVimQuestProgress()
    for (let id = 1; id <= 4; id += 1) progress = complete(progress, id)
    expect(getVimQuestChapterCompleted(progress, 1)).toBe(4)
    expect(getVimQuestChapterStars(progress, 1)).toBe(12)
    expect(getVimQuestTotalStars(progress)).toBe(12)
    expect(progress.games['vim-quest'].achievements).toContain('motion-master')
    for (let id = 5; id <= 8; id += 1) progress = complete(progress, id)
    expect(progress.games['vim-quest'].achievements).toContain('text-surgeon')
    expect(progress.games['vim-quest'].achievements).toContain('register-keeper')
    expect(progress.games['vim-quest'].achievements).toContain('search-hunter')
  })

  it('unlocks all achievements after a perfect run', () => {
    let progress = createVimQuestProgress()
    for (let id = 1; id <= 12; id += 1) progress = complete(progress, id)
    expect(getVimQuestCompletedCount(progress)).toBe(12)
    expect(getVimQuestTotalStars(progress)).toBe(36)
    expect(getVimQuestChapterCompleted(progress, 3)).toBe(4)
    expect(getVimQuestNextLevel(progress)).toBe(12)
    expect(progress.games['vim-quest'].achievements.sort()).toEqual(
      Object.keys(VIM_QUEST_ACHIEVEMENTS).sort(),
    )
  })

  it('exports with BOM and round-trips through validation', () => {
    let progress = createVimQuestProgress()
    progress = recordVimQuestRun(progress, 1, PASS)
    const text = serializeVimQuestProgress(progress)
    expect(text.charCodeAt(0)).toBe(0xfeff)
    expect(text.slice(1).trimStart().startsWith('{')).toBe(true)
    const parsed = parseVimQuestProgress(text)
    expect(parsed.games['vim-quest'].levels['1']).toMatchObject({
      status: 'completed',
      stars: 3,
      bestScore: 100,
      attempts: 1,
    })
    expect(parsed.games['vim-quest'].achievements).toContain('first-command')
    expect(parseVimQuestProgress(JSON.stringify(progress))).toEqual(
      expect.objectContaining({ app: 'skillforge', schemaVersion: 1 }),
    )
  })

  it('rejects broken JSON and invalid schemas', () => {
    expect(() => parseVimQuestProgress('{oops')).toThrow('JSON')
    const base = createVimQuestProgress()
    expect(() => parseVimQuestProgress(JSON.stringify({ ...base, schemaVersion: 2 }))).toThrow(
      'схемы',
    )
    expect(() => parseVimQuestProgress(JSON.stringify({ ...base, app: 'other' }))).toThrow(
      'SkillForge',
    )
    expect(() => parseVimQuestProgress(JSON.stringify({ ...base, games: {} }))).toThrow(
      'Vim Quest',
    )

    const badLevel = JSON.parse(JSON.stringify(base)) as Record<string, unknown>
    ;(badLevel.games as Record<string, unknown>)['vim-quest'] = {
      version: '1.0.0',
      levels: { 13: { status: 'completed', stars: 3, bestScore: 100, attempts: 1 } },
      achievements: [],
    }
    expect(() => parseVimQuestProgress(JSON.stringify(badLevel))).toThrow('Неизвестный уровень')

    const badStars = JSON.parse(JSON.stringify(base)) as Record<string, unknown>
    ;(badStars.games as Record<string, unknown>)['vim-quest'] = {
      version: '1.0.0',
      levels: { 1: { status: 'completed', stars: 4, bestScore: 100, attempts: 1 } },
      achievements: [],
    }
    expect(() => parseVimQuestProgress(JSON.stringify(badStars))).toThrow('звёзды')

    const badScore = JSON.parse(JSON.stringify(base)) as Record<string, unknown>
    ;(badScore.games as Record<string, unknown>)['vim-quest'] = {
      version: '1.0.0',
      levels: { 1: { status: 'completed', stars: 3, bestScore: 101, attempts: 1 } },
      achievements: [],
    }
    expect(() => parseVimQuestProgress(JSON.stringify(badScore))).toThrow('score')
  })

  it('merges best stars, scores, attempts and achievements', () => {
    let current = createVimQuestProgress()
    current = recordVimQuestRun(current, 1, { ...PASS, stars: 2, score: 85, steps: 8 })
    let incoming = createVimQuestProgress()
    incoming = recordVimQuestRun(incoming, 1, { ...PASS, stars: 3, score: 92, steps: 5 })
    incoming = recordVimQuestRun(incoming, 2, PASS)
    current.games['vim-quest'].achievements = []
    incoming.games['vim-quest'].achievements = []
    const merged = mergeVimQuestProgress(current, incoming)
    expect(getVimQuestLevelProgress(merged, 1)).toMatchObject({
      status: 'completed',
      stars: 3,
      bestScore: 92,
      attempts: 1,
    })
    expect(getVimQuestLevelProgress(merged, 2).status).toBe('completed')
    expect(getVimQuestLevelProgress(merged, 2).stars).toBe(3)
    expect(merged.games['vim-quest'].achievements).toContain('first-command')
    expect(getVimQuestCompletedCount(merged)).toBe(2)
  })

  it('saves and loads through localStorage, including BOM', () => {
    let progress = createVimQuestProgress()
    progress = recordVimQuestRun(progress, 1, PASS)
    saveVimQuestProgress(progress)
    const raw = localStorage.getItem(VIM_QUEST_STORAGE_KEY)
    expect(raw?.charCodeAt(0)).toBe(0xfeff)
    const loaded = loadVimQuestProgress()
    expect(getVimQuestLevelProgress(loaded, 1).stars).toBe(3)
    expect(getVimQuestCompletedCount(loaded)).toBe(1)
    localStorage.setItem(VIM_QUEST_STORAGE_KEY, '{broken')
    expect(getVimQuestCompletedCount(loadVimQuestProgress())).toBe(0)
  })
})

describe('Vim Quest app shell', () => {
  it('renders the twelve-level quest map with the next level unlocked', () => {
    localStorage.clear()
    window.location.hash = '#/games/vim-quest'
    render(createElement(GameApp))

    expect(screen.getByRole('heading', { level: 1, name: /Мышь — не язык/ })).toBeTruthy()
    const nodes = screen.getAllByRole('button', { name: /Уровень \d+/ })
    expect(nodes).toHaveLength(12)
    expect((nodes[0] as HTMLButtonElement).disabled).toBe(false)
    expect((nodes[1] as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByText('Курсор')).toBeTruthy()
  })

  it('plays level 1 with real keystrokes and records the win', () => {
    localStorage.clear()
    window.location.hash = '#/games/vim-quest/play/1'
    render(createElement(GameApp))

    expect(screen.getByRole('heading', { level: 1, name: 'Лишняя буква' })).toBeTruthy()
    expect(screen.getByLabelText(/Шагов 0 из 14/)).toBeTruthy()

    for (const key of ['j', '9', 'l', 'x']) {
      fireEvent.keyDown(window, { key })
    }

    expect(screen.getByRole('heading', { name: 'Буфер чист.' })).toBeTruthy()
    const stored = parseVimQuestProgress(localStorage.getItem(VIM_QUEST_STORAGE_KEY) ?? '')
    expect(stored.games['vim-quest'].levels['1']).toMatchObject({
      status: 'completed',
      stars: 3,
      bestScore: 100,
      attempts: 1,
    })
  })
})
