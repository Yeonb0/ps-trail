import { mkdir, mkdtemp, rm, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import * as path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { listRecentProblems } from '../recent'

let root = ''
beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'pstrail-recent-'))
})
afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

async function put(name: string, body: string, mtime: number) {
  const dir = path.join(root, '.pstrail', 'cache')
  await mkdir(dir, { recursive: true })
  const file = path.join(dir, name)
  await writeFile(file, body)
  await utimes(file, mtime, mtime)
}

describe('listRecentProblems', () => {
  it('캐시가 없으면 빈 목록', async () => {
    expect(await listRecentProblems(root)).toEqual([])
  })

  it('최근 순, 깨진 파일과 다른 파일은 무시, 개수 제한', async () => {
    await put('boj-1000.json', JSON.stringify({ judge: 'boj', id: '1000', title: 'A+B' }), 1000)
    await put('boj-1260.json', JSON.stringify({ judge: 'boj', id: '1260', title: 'DFS와 BFS' }), 3000)
    await put('boj-1008.json', JSON.stringify({ judge: 'boj', id: '1008', title: 'A/B' }), 2000)
    await put('boj-9999.json', '{broken', 4000)
    await put('notes.txt', 'x', 5000)
    const Items = await listRecentProblems(root, 2)
    expect(Items.map((item) => item.id)).toEqual(['1260', '1008'])
    expect(Items[0].title).toBe('DFS와 BFS')
  })
})
