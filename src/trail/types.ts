import type { JudgeId } from '../core/problemRef'

// 제출 판정 : BOJ 결과 색 이름을 따른다
export type SubmissionResult =
  | 'waiting' | 'judging'
  | 'ac' | 'pac' | 'wa' | 'pe' | 'tle' | 'mle' | 'ole' | 're' | 'ce' | 'other'

export interface Submission {
  id: string
  problemId: string
  result: SubmissionResult
  // 화면에 보이는 원문 (예 : "틀렸습니다", "채점 중 (45%)")
  resultText: string
  progress?: number
  language: string
  submittedAt: string
  timeMs?: number
  memoryKb?: number
}

export const FinalResults: ReadonlySet<SubmissionResult> = new Set(['ac', 'pac', 'wa', 'pe', 'tle', 'mle', 'ole', 're', 'ce', 'other'])

export function isFinal(result: SubmissionResult): boolean {
  return FinalResults.has(result)
}

export type HintStage = 1 | 2 | 3

export interface Hint {
  stage: HintStage
  text: string
  // ② 의심 줄 범위 (1부터)
  lines?: [number, number]
  // ③ 반례
  input?: string
  expected?: string
  provider: string
  // 코드 블록을 지우고 보여 줬는지
  stripped?: boolean
}

export type TrailEvent =
  | { type: 'open', at: string }
  | { type: 'memo', at: string, length: number }
  | { type: 'run', at: string, lang: string, snapshot: string, summary: string }
  | { type: 'submit', at: string, lang: string, ext: string, snapshot: string }
  | { type: 'verdict', at: string, snapshot?: string, submission: Submission }
  | { type: 'hint', at: string, snapshot?: string, hint: Hint }
  | { type: 'ac', at: string, snapshot?: string, submissionId: string }

export interface Trail {
  judge: JudgeId
  id: string
  title: string
  memo: string
  Events: TrailEvent[]
}
