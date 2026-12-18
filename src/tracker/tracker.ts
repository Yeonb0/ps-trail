import { isFinal, type Submission } from '../trail/types'

export interface TrackOptions {
  // 이 시각 이후의 제출만 본다 (제출하기를 누른 시각, 시계 차이를 고려해 조금 앞당김)
  since: Date
  fetch: () => Promise<Submission[]>
  intervalMs?: number
  timeoutMs?: number
  // 이미 기록한 제출 번호 (다시 짝짓지 않음)
  ignoreIds?: ReadonlySet<string>
  onProgress?: (submission: Submission) => void
  onError?: (err: unknown) => void
  signal?: AbortSignal
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>
  now?: () => number
}

export type TrackResult =
  | { kind: 'final', submission: Submission }
  | { kind: 'timeout', last?: Submission }
  | { kind: 'cancelled' }

const ClockSkewMs = 60_000

function defaultSleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms)
    signal?.addEventListener('abort', () => {
      clearTimeout(timer)
      resolve()
    }, { once: true })
  })
}

// 제출 시각 이후 가장 오래된 새 제출을 고른다 (스냅숏과 시각 순서로 짝짓기)
export function pickSubmission(Submissions: Submission[], since: Date, ignoreIds: ReadonlySet<string> = new Set()): Submission | undefined {
  const threshold = since.getTime() - ClockSkewMs
  return Submissions
    .filter((s) => !ignoreIds.has(s.id) && new Date(s.submittedAt).getTime() >= threshold)
    .sort((a, b) => Number(a.id) - Number(b.id) || a.submittedAt.localeCompare(b.submittedAt))[0]
}

// 3초마다 확인, 최대 5분, 판정이 끝나면 멈춘다
export async function trackSubmission(options: TrackOptions): Promise<TrackResult> {
  const {
    since, fetch, intervalMs = 3000, timeoutMs = 300_000, ignoreIds,
    onProgress, onError, signal, sleep = defaultSleep, now = Date.now,
  } = options
  const deadline = now() + timeoutMs
  let picked: Submission | undefined

  while (!signal?.aborted) {
    try {
      const Submissions = await fetch()
      const current = picked
        ? Submissions.find((s) => s.id === picked!.id)
        : pickSubmission(Submissions, since, ignoreIds)
      if (current) {
        picked = current
        onProgress?.(current)
        if (isFinal(current.result)) return { kind: 'final', submission: current }
      }
    } catch (err) {
      onError?.(err)
    }
    if (now() + intervalMs >= deadline) return { kind: 'timeout', last: picked }
    await sleep(intervalMs, signal)
  }
  return { kind: 'cancelled' }
}
