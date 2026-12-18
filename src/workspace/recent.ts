import { readdir, readFile, stat } from 'node:fs/promises'
import * as path from 'node:path'
import type { JudgeId } from '../core/problemRef'

export interface RecentProblem {
  judge: JudgeId
  id: string
  title: string
  openedAt: number
}

// .pstrail/cache/<judge>-<id>.json 을 최근 순으로
export async function listRecentProblems(root: string, limit = 20): Promise<RecentProblem[]> {
  const dir = path.join(root, '.pstrail', 'cache')
  let Names: string[]
  try {
    Names = (await readdir(dir)).filter((name) => /^[a-z]+-\d+\.json$/.test(name))
  } catch {
    return []
  }
  const Items = await Promise.all(Names.map(async (name): Promise<RecentProblem | undefined> => {
    try {
      const file = path.join(dir, name)
      const [info, text] = await Promise.all([stat(file), readFile(file, 'utf8')])
      const data = JSON.parse(text) as { judge: JudgeId, id: string, title: string }
      return { judge: data.judge, id: data.id, title: data.title, openedAt: info.mtimeMs }
    } catch {
      return undefined
    }
  }))
  return Items
    .filter((item): item is RecentProblem => item !== undefined)
    .sort((a, b) => b.openedAt - a.openedAt)
    .slice(0, limit)
}
