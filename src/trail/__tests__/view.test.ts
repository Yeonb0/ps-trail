import { describe, expect, it } from 'vitest'
import type { Submission, Trail, TrailEvent } from '../types'
import { trailView } from '../view'

const sub = (id: string, result: Submission['result']): Submission =>
  ({ id, problemId: '1000', result, resultText: result, language: 'C++17', submittedAt: '' })
const trail = (Events: TrailEvent[]): Trail => ({ judge: 'boj', id: '1000', title: 'A+B', memo: 'm', Events })
const hint = (stage: 1 | 2 | 3): TrailEvent => ({ type: 'hint', at: '', hint: { stage, text: String(stage), provider: 'p' } })
const submit: TrailEvent = { type: 'submit', at: '', lang: 'cpp', ext: 'cpp', snapshot: 'h' }

describe('trailView', () => {
  it('처음에는 힌트 없음', () => {
    expect(trailView(trail([]))).toMatchObject({ nextStage: null, pending: false, solved: false, Hints: [] })
  })

  it('제출 후 판정 전에는 기다리는 중', () => {
    expect(trailView(trail([submit]))).toMatchObject({ pending: true, nextStage: null })
  })

  it('틀리면 ①부터 한 단계씩, ③ 다음은 없음', () => {
    const base: TrailEvent[] = [submit, { type: 'verdict', at: '', submission: sub('1', 'wa') }]
    expect(trailView(trail(base)).nextStage).toBe(1)
    expect(trailView(trail([...base, hint(1)])).nextStage).toBe(2)
    expect(trailView(trail([...base, hint(1), hint(2), hint(3)]))).toMatchObject({ nextStage: null, Hints: [{ stage: 1 }, { stage: 2 }, { stage: 3 }] })
  })

  it('새 제출이 들어오면 힌트를 비우고 다시 ①', () => {
    const view = trailView(trail([submit, { type: 'verdict', at: '', submission: sub('1', 'wa') }, hint(1), hint(2), submit, { type: 'verdict', at: '', submission: sub('2', 'tle') }]))
    expect(view).toMatchObject({ nextStage: 1, Hints: [], lastVerdict: { id: '2' } })
    expect(view.Verdicts.map((v) => v.id)).toEqual(['1', '2'])
  })

  it('맞히면 힌트 없음 + solved', () => {
    const view = trailView(trail([submit, { type: 'verdict', at: '', submission: sub('1', 'ac') }, { type: 'ac', at: '', submissionId: '1' }]))
    expect(view).toMatchObject({ nextStage: null, solved: true })
  })
})
