import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import * as path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { appendEvent, isSolved, lastSubmit, loadTrail, openedStages, readSnapshot, saveSnapshot, updateTrail, wrongCount } from '../store'
import type { Submission } from '../types'

const ref = { judge: 'boj' as const, id: '1000' }
let root = ''
beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'pstrail-trail-'))
})
afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

const sub = (id: string, result: Submission['result']): Submission =>
  ({ id, problemId: '1000', result, resultText: result, language: 'C++17', submittedAt: '2026-12-18T05:00:00.000Z' })

describe('trail store', () => {
  it('없으면 빈 기록', async () => {
    expect(await loadTrail(root, ref, 'A+B')).toEqual({ judge: 'boj', id: '1000', title: 'A+B', memo: '', Events: [] })
  })

  it('동시에 여러 사건을 붙여도 잃지 않음', async () => {
    await Promise.all(Array.from({ length: 20 }, (_, i) => appendEvent(root, ref, { type: 'open', at: String(i) }, 'A+B')))
    const trail = await loadTrail(root, ref)
    expect(trail.Events).toHaveLength(20)
    expect(trail.title).toBe('A+B')
  })

  it('메모 저장', async () => {
    await updateTrail(root, ref, (trail) => { trail.memo = '# 풀이\n두 수를 더한다' })
    expect((await loadTrail(root, ref)).memo).toBe('# 풀이\n두 수를 더한다')
  })

  it('스냅숏은 내용 해시로 한 번만', async () => {
    const a = await saveSnapshot(root, ref, 'int main(){}', 'cpp')
    const b = await saveSnapshot(root, ref, 'int main(){}', 'cpp')
    expect(a).toBe(b)
    expect(await readSnapshot(root, ref, a, 'cpp')).toBe('int main(){}')
  })

  it('힌트 단계는 새 제출이 들어오면 처음부터', async () => {
    const hint = (stage: 1 | 2 | 3) => ({ type: 'hint' as const, at: '', hint: { stage, text: '', provider: 'x' } })
    await appendEvent(root, ref, { type: 'verdict', at: '', submission: sub('1', 'wa') })
    await appendEvent(root, ref, hint(1))
    await appendEvent(root, ref, hint(2))
    expect(openedStages(await loadTrail(root, ref))).toBe(2)
    await appendEvent(root, ref, { type: 'submit', at: '', lang: 'cpp', ext: 'cpp', snapshot: 'h' })
    const trail = await loadTrail(root, ref)
    expect(openedStages(trail)).toBe(0)
    expect(lastSubmit(trail)?.snapshot).toBe('h')
  })

  it('틀린 횟수와 AC', async () => {
    await appendEvent(root, ref, { type: 'verdict', at: '', submission: sub('1', 'wa') })
    await appendEvent(root, ref, { type: 'verdict', at: '', submission: sub('2', 'tle') })
    await appendEvent(root, ref, { type: 'verdict', at: '', submission: sub('3', 'ac') })
    await appendEvent(root, ref, { type: 'ac', at: '', submissionId: '3' })
    const trail = await loadTrail(root, ref)
    expect(wrongCount(trail)).toBe(2)
    expect(isSolved(trail)).toBe(true)
  })
})
