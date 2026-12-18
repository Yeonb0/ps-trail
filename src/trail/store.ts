import { existsSync } from 'node:fs'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import * as path from 'node:path'
import type { ProblemRef } from '../core/problemRef'
import { hashSource } from '../core/hash'
import type { Trail, TrailEvent } from './types'

export function trailFile(root: string, ref: ProblemRef): string {
  return path.join(root, '.pstrail', 'trail', `${ref.judge}-${ref.id}.json`)
}

export function snapshotDir(root: string, ref: ProblemRef): string {
  return path.join(root, '.pstrail', 'trail', `${ref.judge}-${ref.id}`)
}

export async function loadTrail(root: string, ref: ProblemRef, title = ''): Promise<Trail> {
  try {
    const trail = JSON.parse(await readFile(trailFile(root, ref), 'utf8')) as Trail
    return { ...trail, memo: trail.memo ?? '', Events: trail.Events ?? [] }
  } catch {
    return { judge: ref.judge, id: ref.id, title, memo: '', Events: [] }
  }
}

export async function saveTrail(root: string, trail: Trail): Promise<void> {
  const file = trailFile(root, trail)
  await mkdir(path.dirname(file), { recursive: true })
  const temp = `${file}.${process.pid}.tmp`
  await writeFile(temp, JSON.stringify(trail, null, 2))
  await rename(temp, file)
}

// 같은 파일에 동시에 쓰지 않도록 문제마다 순서를 맞춘다
const Queues = new Map<string, Promise<unknown>>()

export function updateTrail(root: string, ref: ProblemRef, change: (trail: Trail) => void | Promise<void>, title = ''): Promise<Trail> {
  const key = trailFile(root, ref)
  const previous = Queues.get(key) ?? Promise.resolve()
  const next = previous.catch(() => {}).then(async () => {
    const trail = await loadTrail(root, ref, title)
    if (title && !trail.title) trail.title = title
    await change(trail)
    await saveTrail(root, trail)
    return trail
  })
  Queues.set(key, next)
  return next
}

export function appendEvent(root: string, ref: ProblemRef, event: TrailEvent, title = ''): Promise<Trail> {
  return updateTrail(root, ref, (trail) => {
    trail.Events.push(event)
  }, title)
}

// 코드 스냅숏 : 내용 해시로 저장해 같은 코드는 한 번만
export async function saveSnapshot(root: string, ref: ProblemRef, source: string, ext: string): Promise<string> {
  const hash = hashSource(source, 'snapshot')
  const file = path.join(snapshotDir(root, ref), `${hash}.${ext}`)
  if (!existsSync(file)) {
    await mkdir(path.dirname(file), { recursive: true })
    await writeFile(file, source)
  }
  return hash
}

export async function readSnapshot(root: string, ref: ProblemRef, hash: string, ext: string): Promise<string | undefined> {
  try {
    return await readFile(path.join(snapshotDir(root, ref), `${hash}.${ext}`), 'utf8')
  } catch {
    return undefined
  }
}

export function lastSubmit(trail: Trail): Extract<TrailEvent, { type: 'submit' }> | undefined {
  for (let i = trail.Events.length - 1; i >= 0; i--) {
    const event = trail.Events[i]
    if (event.type === 'submit') return event
  }
  return undefined
}

export function isSolved(trail: Trail): boolean {
  return trail.Events.some((event) => event.type === 'ac')
}

// 마지막 판정 이후에 연 힌트 단계 (새 제출이 들어오면 ①부터 다시)
export function openedStages(trail: Trail): number {
  let stage = 0
  for (const event of trail.Events) {
    if (event.type === 'verdict' || event.type === 'submit') stage = 0
    if (event.type === 'hint') stage = Math.max(stage, event.hint.stage)
  }
  return stage
}

export function wrongCount(trail: Trail): number {
  return trail.Events.filter((event) => event.type === 'verdict' && event.submission.result !== 'ac' && event.submission.result !== 'pac').length
}
