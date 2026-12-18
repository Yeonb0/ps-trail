import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import * as path from 'node:path'
import type { ProblemRef } from '../core/problemRef'
import type { Problem } from '../judges/types'

export function cacheFile(root: string, ref: ProblemRef): string {
  return path.join(root, '.pstrail', 'cache', `${ref.judge}-${ref.id}.json`)
}

export async function readCachedProblem(root: string, ref: ProblemRef): Promise<Problem | undefined> {
  try {
    return JSON.parse(await readFile(cacheFile(root, ref), 'utf8')) as Problem
  } catch {
    return undefined
  }
}

export async function writeCachedProblem(root: string, problem: Problem): Promise<void> {
  const file = cacheFile(root, problem)
  await mkdir(path.dirname(file), { recursive: true })
  const temp = `${file}.${process.pid}.tmp`
  await writeFile(temp, JSON.stringify(problem, null, 2))
  await rename(temp, file)
}

// fetchedAt만 다른 것은 바뀐 것으로 보지 않음
function sameContent(a: Problem, b: Problem): boolean {
  return JSON.stringify({ ...a, fetchedAt: '' }) === JSON.stringify({ ...b, fetchedAt: '' })
}

export interface LoadOptions {
  root: string
  ref: ProblemRef
  fetchProblem: (id: string) => Promise<Problem>
  // 캐시를 먼저 보여 준 뒤 새로 받은 내용이 다를 때 부름
  onUpdate?: (problem: Problem) => void
  onRefreshError?: (err: unknown) => void
}

export interface LoadResult {
  problem: Problem
  fromCache: boolean
  // 뒤에서 새로 받는 작업 (테스트 · 정리용)
  refresh: Promise<void>
}

export async function loadProblem({ root, ref, fetchProblem, onUpdate, onRefreshError }: LoadOptions): Promise<LoadResult> {
  const cached = await readCachedProblem(root, ref)

  if (!cached) {
    const problem = await fetchProblem(ref.id).catch((err: unknown) => {
      const reason = err instanceof Error ? err.message : String(err)
      throw new Error(`문제를 가져오지 못했고 캐시도 없습니다 : ${reason}`)
    })
    await writeCachedProblem(root, problem)
    return { problem, fromCache: false, refresh: Promise.resolve() }
  }

  const refresh = (async () => {
    try {
      const fresh = await fetchProblem(ref.id)
      if (sameContent(fresh, cached)) return
      await writeCachedProblem(root, fresh)
      onUpdate?.(fresh)
    } catch (err) {
      onRefreshError?.(err)
    }
  })()

  return { problem: cached, fromCache: true, refresh }
}
