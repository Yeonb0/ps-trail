import { describe, expect, it, vi } from 'vitest'
import type { Submission } from '../../trail/types'
import { pickSubmission, trackSubmission } from '../tracker'

const since = new Date('2026-12-18T05:00:00Z')
const sub = (id: string, result: Submission['result'], at = '2026-12-18T05:00:10Z', progress?: number): Submission =>
  ({ id, problemId: '1000', result, resultText: result, progress, language: 'C++17', submittedAt: at })

// 가짜 시계 : sleep이 시간을 앞으로 민다
function clock() {
  let t = 0
  return { now: () => t, sleep: async (ms: number) => { t += ms } }
}

describe('pickSubmission', () => {
  it('제출 시각 이전 것과 이미 본 것은 빼고 가장 오래된 새 제출', () => {
    const List = [sub('30', 'wa'), sub('20', 'ac', '2026-12-18T04:00:00Z'), sub('29', 'judging'), sub('28', 'wa')]
    expect(pickSubmission(List, since, new Set(['28']))?.id).toBe('29')
  })

  it('시계 차이 1분까지는 봐줌', () => {
    expect(pickSubmission([sub('1', 'wa', '2026-12-18T04:59:30Z')], since)?.id).toBe('1')
  })
})

describe('trackSubmission', () => {
  it('채점 중 → 진행률을 알리고 판정이 나면 멈춤', async () => {
    const Responses = [[], [sub('5', 'waiting')], [sub('5', 'judging', undefined, 40)], [sub('5', 'wa')]]
    const fetch = vi.fn(async () => Responses.shift() ?? [])
    const onProgress = vi.fn()
    const result = await trackSubmission({ since, fetch, onProgress, ...clock() })
    expect(result).toEqual({ kind: 'final', submission: expect.objectContaining({ id: '5', result: 'wa' }) })
    expect(fetch).toHaveBeenCalledTimes(4)
    expect(onProgress.mock.calls.map((c) => c[0].result)).toEqual(['waiting', 'judging', 'wa'])
  })

  it('처음 고른 제출을 끝까지 따라감 (더 새 제출이 생겨도)', async () => {
    const Responses = [[sub('5', 'judging')], [sub('6', 'judging'), sub('5', 'ac')]]
    const result = await trackSubmission({ since, fetch: async () => Responses.shift() ?? [], ...clock() })
    expect(result.kind === 'final' && result.submission.id).toBe('5')
  })

  it('5분 동안 판정이 없으면 시간 초과, 요청은 3초 간격', async () => {
    const fetch = vi.fn(async () => [sub('5', 'judging')])
    const result = await trackSubmission({ since, fetch, ...clock() })
    expect(result).toMatchObject({ kind: 'timeout', last: { id: '5' } })
    expect(fetch).toHaveBeenCalledTimes(100)
  })

  it('요청 실패는 알리고 계속 시도', async () => {
    let n = 0
    const onError = vi.fn()
    const result = await trackSubmission({
      since, onError, ...clock(),
      fetch: async () => {
        n++
        if (n === 1) throw new Error('offline')
        return [sub('7', 'ac')]
      },
    })
    expect(onError).toHaveBeenCalledOnce()
    expect(result.kind).toBe('final')
  })

  it('취소', async () => {
    const controller = new AbortController()
    controller.abort()
    expect(await trackSubmission({ since, fetch: async () => [], signal: controller.signal, ...clock() })).toEqual({ kind: 'cancelled' })
  })
})
