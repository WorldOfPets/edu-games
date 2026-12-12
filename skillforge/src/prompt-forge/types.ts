export type PromptModule = {
  id: string
  label: string
  detail: string
}

export type PromptCase = {
  id: string
  user: string
  goal: string
  needs: string[]
  forbidden?: string[]
}

export type PromptLevel = {
  id: number
  chapter: 1 | 2 | 3
  title: string
  objective: string
  brief: string
  slots: number
  modules: PromptModule[]
  cases: PromptCase[]
  hint: string
  debrief: string
}

export type PromptCaseResult = {
  caseId: string
  passed: boolean
  reason: string
}

export type PromptRun = {
  passed: boolean
  results: PromptCaseResult[]
  quality: number
  safety: number
  cost: number
  failedCount: number
}

export type PromptLevelProgress = {
  status: 'locked' | 'unlocked' | 'completed'
  stars: 0 | 1 | 2 | 3
  bestScore: number
  attempts: number
  completedAt: string | null
}

export type PromptGameProgress = {
  version: string
  levels: Record<string, PromptLevelProgress>
  achievements: string[]
}

export type PromptProgress = {
  schemaVersion: 1
  app: 'skillforge'
  exportedAt: string
  player: {
    alias: string
    createdAt: string
  }
  games: {
    'prompt-forge': PromptGameProgress
  }
}
