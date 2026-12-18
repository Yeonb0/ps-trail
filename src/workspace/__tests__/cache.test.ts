import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import * as path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Problem } from '../../judges/types'
import { loadProblem, readCachedProblem, writeCachedProblem } from '../cache'

const ref = { judge: 'boj' as const, id: '1000' }

function problem(title: string): Problem {
  return {
    judge: 'boj', id: '1000', title, timeLimitMs: 2000, memoryLimitMb: 128, isSpecialJudge: false,
    Sections: [], Samples: [{ input: '1 2', output: '3' }], url: 'u', fetchedAt: new Date().toISOString(),
  }
}

let root = ''
beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'pstrail-cache-'))
})
afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('loadProblem', () => {
  it('캐시가 없으면 받아서 저장', async () => {
    const result = await loadProblem({ root, ref, fetchProblem: async () => problem('A+B') })
    expect(result.fromCache).toBe(false)
    expect((await readCachedProblem(root, ref))?.title).toBe('A+B')
  })

  it('캐시가 있으면 먼저 보여 주고 바뀌었을 때만 갱신', async () => {
    await writeCachedProblem(root, problem('옛 제목'))
    const onUpdate = vi.fn()
    const result = await loadProblem({ root, ref, fetchProblem: async () => problem('새 제목'), onUpdate })
    expect(result.fromCache).toBe(true)
    expect(result.problem.title).toBe('옛 제목')
    await result.refresh
    expect(onUpdate).toHaveBeenCalledWith(expect.objectContaining({ title: '새 제목' }))
    expect((await readCachedProblem(root, ref))?.title).toBe('새 제목')
  })

  it('받은 시각만 다르면 갱신하지 않음', async () => {
    await writeCachedProblem(root, problem('A+B'))
    const onUpdate = vi.fn()
    const result = await loadProblem({ root, ref, fetchProblem: async () => problem('A+B'), onUpdate })
    await result.refresh
    expect(onUpdate).not.toHaveBeenCalled()
  })

  it('네트워크 실패 + 캐시 있음 → 캐시로 동작하고 오류는 콜백으로', async () => {
    await writeCachedProblem(root, problem('A+B'))
    const onRefreshError = vi.fn()
    const result = await loadProblem({
      root, ref, onRefreshError, fetchProblem: async () => { throw new Error('offline') },
    })
    await result.refresh
    expect(result.problem.title).toBe('A+B')
    expect(onRefreshError).toHaveBeenCalled()
  })

  it('네트워크 실패 + 캐시 없음 → 오류', async () => {
    await expect(loadProblem({ root, ref, fetchProblem: async () => { throw new Error('offline') } }))
      .rejects.toThrow(/캐시도 없습니다.*offline/)
  })
})
