import { describe, expect, it, vi } from 'vitest'
import type { Problem } from '../../judges/types'
import type { Submission, Trail } from '../../trail/types'
import { buildDraft, checkDraft, diffSummary, kstDate } from '../draft'
import { createFilePr, draftBranch } from '../github'
import { SiteAlgoSlugs, slugsForTags, SolvedTagToSlug } from '../tagMap'

const problem: Problem = {
  judge: 'boj', id: '1260', title: 'DFS와 BFS', timeLimitMs: 2000, memoryLimitMb: 128, isSpecialJudge: false,
  Sections: [], Samples: [], url: 'https://www.acmicpc.net/problem/1260', fetchedAt: '',
}
const sub = (id: string, result: Submission['result'], progress?: number): Submission =>
  ({ id, problemId: '1260', result, resultText: result, progress, language: 'C++17', submittedAt: '' })

const v1 = 'int main() {\n  int n;\n  dfs(1);\n}'
const v2 = 'int main() {\n  int n;\n  sort(all);\n  dfs(1);\n}'
const trail: Trail = {
  judge: 'boj', id: '1260', title: 'DFS와 BFS',
  memo: '# 생각\n방문 순서가 작은 번호부터라서 **정렬**이 필요하다',
  Events: [
    { type: 'submit', at: '', lang: 'cpp', ext: 'cpp', snapshot: 'h1' },
    { type: 'verdict', at: '', snapshot: 'h1', submission: sub('1', 'wa', 12) },
    { type: 'hint', at: '', hint: { stage: 1, text: '방문 순서 조건을 다시 읽어 보세요.', provider: 'p' } },
    { type: 'hint', at: '', hint: { stage: 2, text: '인접 리스트가 정렬되지 않았습니다.', lines: [3, 3], provider: 'p' } },
    { type: 'submit', at: '', lang: 'cpp', ext: 'cpp', snapshot: 'h2' },
    { type: 'verdict', at: '', snapshot: 'h2', submission: sub('2', 'ac') },
    { type: 'ac', at: '', snapshot: 'h2', submissionId: '2' },
  ],
}

const input = {
  problem, trail, code: v2, langId: 'cpp', langName: 'C++17', tier: 'Silver' as const,
  Tags: [{ key: 'graphs', name: '그래프 이론' }, { key: 'bfs', name: '너비 우선 탐색' }, { key: 'dfs', name: '깊이 우선 탐색' }],
  Snapshots: { h1: v1, h2: v2 },
  date: new Date('2026-12-18T16:30:00Z'),
}

describe('tagMap', () => {
  it('대응표의 slug는 모두 사이트에 있음', () => {
    const Missing = Object.entries(SolvedTagToSlug).filter(([, slug]) => !SiteAlgoSlugs.has(slug))
    expect(Missing).toEqual([])
  })

  it('모르는 태그는 버리고 중복은 한 번', () => {
    expect(slugsForTags(['dfs', 'nope', 'dfs', 'graphs'])).toEqual(['depth-first-search', 'trees-and-graphs-intro'])
  })
})

describe('diffSummary', () => {
  it('더한 줄과 위치', () => {
    expect(diffSummary(v1, v2)).toEqual({ added: 1, removed: 0, ranges: [[3, 3]] })
    expect(diffSummary('a\nb\nc', 'a\nX\nc')).toEqual({ added: 1, removed: 1, ranges: [[2, 2]] })
  })
})

describe('buildDraft', () => {
  const draft = buildDraft(input)

  it('한국 시간 날짜로 경로', () => {
    expect(kstDate(input.date)).toBe('2026-12-19')
    expect(draft.path).toBe('apps/site/src/content/posts/site/boj/2026-12-19-boj-1260.md')
  })

  it('머리말 : 기존 BOJ 글 형식 + source site + draft true', () => {
    expect(draft.markdown).toMatch(/^---\ntitle: "\[Silver \/ 1260\] DFS와 BFS"\nfield: computer\ncontext: self\ntopic: boj\nsource: site\n/)
    expect(draft.markdown).toContain('originalUrl: https://www.acmicpc.net/problem/1260')
    expect(draft.markdown).toContain('tags:\n  - "C++"\n  - "그래프 이론"')
    expect(draft.markdown).toContain('  - "BOJ"\ntier: Silver\nalgos:\n  - trees-and-graphs-intro\n  - breadth-first-search\n  - depth-first-search\ndraft: true\n---')
  })

  it('메모는 그대로, 문제 본문은 옮기지 않음', () => {
    expect(draft.markdown).toContain('## 💭 풀이 과정\n# 생각\n방문 순서가 작은 번호부터라서 **정렬**이 필요하다')
    expect(draft.markdown).not.toContain('문제 설명')
  })

  it('시행착오 : 판정 순서 · 힌트 · 고친 곳', () => {
    expect(draft.markdown).toContain('1. 틀렸습니다 (12%) · C++17')
    expect(draft.markdown).toContain('   - 힌트 ② (3 ~ 3번 줄) : 인접 리스트가 정렬되지 않았습니다.')
    expect(draft.markdown).toContain('2. 맞았습니다 · C++17 · 고친 곳 : 3번 줄 (+1 −0)')
  })

  it('정답 코드', () => {
    expect(draft.markdown).toContain('## ✅ 정답 코드 (C++17)\n\n```cpp\nint main() {')
  })

  it('사이트 규칙 통과', () => {
    expect(checkDraft(draft.markdown, SiteAlgoSlugs)).toEqual({ ok: true, Problems: [] })
  })

  it('티어를 모르면 Unrated 제목, tier 없음', () => {
    const d = buildDraft({ ...input, tier: undefined, Tags: [] })
    expect(d.title).toBe('[Unrated / 1260] DFS와 BFS')
    expect(d.markdown).not.toContain('tier:')
    expect(d.markdown).toContain('algos: []')
    expect(checkDraft(d.markdown, SiteAlgoSlugs).ok).toBe(true)
  })
})

describe('checkDraft', () => {
  it('지금 사이트 스키마에 Diamond가 없으면 알려 줌', () => {
    const d = buildDraft({ ...input, tier: 'Diamond' })
    expect(checkDraft(d.markdown, SiteAlgoSlugs, ['Bronze', 'Silver', 'Gold', 'Platinum']).Problems[0]).toMatch(/사이트 PR/)
  })

  it('draft false · 없는 slug', () => {
    const d = buildDraft({ ...input, ExtraAlgos: ['not-a-slug'] }).markdown.replace('draft: true', 'draft: false')
    const { Problems } = checkDraft(d, SiteAlgoSlugs)
    expect(Problems.join(' ')).toMatch(/draft/)
    expect(Problems.join(' ')).toMatch(/not-a-slug/)
  })
})

describe('createFilePr', () => {
  it('ref 조회 → 브랜치 → 파일 → PR 순서', async () => {
    const Calls: string[] = []
    const fetchImpl = vi.fn(async (url: string, init: RequestInit) => {
      Calls.push(`${init.method} ${url.replace('https://api.github.com/repos/Yeonb0/yeonbora-site', '')}`)
      if (init.method === 'PUT') expect(Buffer.from(JSON.parse(String(init.body)).content, 'base64').toString('utf8')).toBe('본문')
      const body = init.method === 'GET' ? { object: { sha: 'abc' } } : { html_url: 'https://github.com/pr/7', number: 7 }
      return new Response(JSON.stringify(body), { status: 200 })
    })
    const result = await createFilePr({
      token: 't', owner: 'Yeonb0', repo: 'yeonbora-site', base: 'main', branch: 'ps-trail/boj-1260-1',
      path: 'apps/site/src/content/posts/site/boj/2026-12-19-boj-1260.md', content: '본문', message: 'm', title: 't', body: 'b',
    }, fetchImpl as unknown as typeof fetch)
    expect(Calls).toEqual([
      'GET /git/ref/heads/main',
      'POST /git/refs',
      'PUT /contents/apps/site/src/content/posts/site/boj/2026-12-19-boj-1260.md',
      'POST /pulls',
    ])
    expect(result).toEqual({ url: 'https://github.com/pr/7', number: 7 })
  })

  it('실패하면 어느 단계인지', async () => {
    const fetchImpl = (async () => new Response('nope', { status: 403 })) as unknown as typeof fetch
    await expect(createFilePr({ token: 't', owner: 'o', repo: 'r', base: 'main', branch: 'b', path: 'p', content: 'c', message: 'm', title: 't', body: 'b' }, fetchImpl))
      .rejects.toThrow(/GET .*403/)
  })

  it('브랜치 이름', () => {
    expect(draftBranch('1260', new Date('2026-12-18T05:06:07Z'))).toBe('ps-trail/boj-1260-20261218050607')
  })
})
