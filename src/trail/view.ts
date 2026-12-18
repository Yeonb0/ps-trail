import { isSolved, openedStages } from './store'
import type { Hint, HintStage, Submission, Trail } from './types'

export interface TrailView {
  memo: string
  solved: boolean
  lastVerdict?: Submission
  // 마지막 판정 이후 연 힌트
  Hints: Hint[]
  // 다음에 열 수 있는 힌트 단계 (없으면 null)
  nextStage: HintStage | null
  Verdicts: Submission[]
  // 마지막 제출이 아직 판정 전인지
  pending: boolean
}

export function trailView(trail: Trail): TrailView {
  const Verdicts: Submission[] = []
  let Hints: Hint[] = []
  let lastVerdict: Submission | undefined
  let pending = false
  for (const event of trail.Events) {
    if (event.type === 'submit') {
      pending = true
      Hints = []
    }
    if (event.type === 'verdict') {
      Verdicts.push(event.submission)
      lastVerdict = event.submission
      pending = false
      Hints = []
    }
    if (event.type === 'hint') Hints.push(event.hint)
  }
  const opened = openedStages(trail)
  const wrong = lastVerdict !== undefined && lastVerdict.result !== 'ac' && lastVerdict.result !== 'pac'
  const nextStage = !pending && wrong && opened < 3 ? ((opened + 1) as HintStage) : null
  return { memo: trail.memo, solved: isSolved(trail), lastVerdict, Hints, nextStage, Verdicts, pending }
}
