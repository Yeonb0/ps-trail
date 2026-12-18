import type { Problem } from '../judges/types'
import type { Trail } from '../trail/types'
import { slugsForTags } from './tagMap'

export const SiteRepo = { owner: 'Yeonb0', repo: 'yeonbora-site', base: 'main' }
export const PostsDir = 'apps/site/src/content/posts/site'

// 사이트 PostSchema의 tier : 지금은 Bronze ~ Platinum, Diamond · Ruby는 사이트 PR로 추가
export const SiteTiers = ['Bronze', 'Silver', 'Gold', 'Platinum', 'Diamond', 'Ruby'] as const
export type SiteTier = (typeof SiteTiers)[number]

const LangTag: Record<string, string> = {
  c: 'C', cpp: 'C++', py: 'Python', pypy: 'Python', java: 'Java', kotlin: 'Kotlin', rust: 'Rust',
  go: 'Go', js: 'JavaScript', ts: 'TypeScript', cs: 'C#', swift: 'Swift', ruby: 'Ruby',
}

const Fence: Record<string, string> = {
  c: 'c', cpp: 'cpp', py: 'python', pypy: 'python', java: 'java', kotlin: 'kotlin', rust: 'rust',
  go: 'go', js: 'javascript', ts: 'typescript', cs: 'csharp', swift: 'swift', ruby: 'ruby',
}

const ResultLabel: Record<string, string> = {
  ac: '맞았습니다', pac: '맞았습니다 (부분 점수)', wa: '틀렸습니다', pe: '출력 형식이 잘못되었습니다',
  tle: '시간 초과', mle: '메모리 초과', ole: '출력 초과', re: '런타임 에러', ce: '컴파일 에러', other: '기타',
}

export interface DraftInput {
  problem: Problem
  trail: Trail
  // 맞힌 코드와 언어
  code: string
  langId: string
  langName: string
  tier?: SiteTier
  // solved.ac 태그 (key는 algos 대응에, name은 분류 · tags에)
  Tags: { key: string, name: string }[]
  // 따로 고른 사이트 slug (태그 대응에 더함)
  ExtraAlgos?: string[]
  // 스냅숏 해시 → 코드 (시행착오의 diff 요약용)
  Snapshots: Record<string, string>
  date: Date
}

export interface Draft {
  path: string
  markdown: string
  title: string
}

// 한국 시간 기준 날짜
export function kstDate(date: Date): string {
  const kst = new Date(date.getTime() + 9 * 3600_000)
  return kst.toISOString().slice(0, 10)
}

function yamlString(text: string): string {
  return JSON.stringify(text)
}

// 줄 단위 diff 요약 : 더한 줄 · 지운 줄 수와 바뀐 위치 (새 코드 기준 줄 번호)
export function diffSummary(before: string, after: string): { added: number, removed: number, ranges: [number, number][] } {
  const A = before.replace(/\r\n?/g, '\n').split('\n')
  const B = after.replace(/\r\n?/g, '\n').split('\n')
  const n = A.length
  const m = B.length
  const Lcs: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0))
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      Lcs[i][j] = A[i] === B[j] ? Lcs[i + 1][j + 1] + 1 : Math.max(Lcs[i + 1][j], Lcs[i][j + 1])
    }
  }
  let i = 0
  let j = 0
  let added = 0
  let removed = 0
  const Changed: number[] = []
  while (i < n || j < m) {
    if (i < n && j < m && A[i] === B[j]) {
      i++
      j++
    } else if (j < m && (i >= n || Lcs[i][j + 1] >= Lcs[i + 1][j])) {
      added++
      Changed.push(j + 1)
      j++
    } else {
      removed++
      Changed.push(Math.max(1, j))
      i++
    }
  }
  const ranges: [number, number][] = []
  for (const line of [...new Set(Changed)].sort((a, b) => a - b)) {
    const last = ranges[ranges.length - 1]
    if (last && line <= last[1] + 1) last[1] = Math.max(last[1], line)
    else ranges.push([line, line])
  }
  return { added, removed, ranges }
}

function formatRanges(ranges: [number, number][]): string {
  return ranges.slice(0, 4).map(([a, b]) => (a === b ? `${a}` : `${a} ~ ${b}`)).join(', ') + (ranges.length > 4 ? ' 외' : '')
}

// 시행착오 목록 : 사이트 글과 문제 폴더 README.md가 같이 쓴다
export function trialLog(trail: Trail, Snapshots: Record<string, string>): string {
  const Lines: string[] = []
  let previousSnapshot: string | undefined
  let attempt = 0
  for (const event of trail.Events) {
    if (event.type === 'verdict') {
      attempt++
      const { submission } = event
      const label = ResultLabel[submission.result] ?? submission.resultText
      const progress = submission.progress !== undefined && submission.result !== 'ac' ? ` (${submission.progress}%)` : ''
      let change = ''
      if (event.snapshot && previousSnapshot && event.snapshot !== previousSnapshot) {
        const before = Snapshots[previousSnapshot]
        const after = Snapshots[event.snapshot]
        if (before !== undefined && after !== undefined) {
          const diff = diffSummary(before, after)
          change = ` · 고친 곳 : ${formatRanges(diff.ranges)}번 줄 (+${diff.added} −${diff.removed})`
        }
      }
      Lines.push(`${attempt}. ${label}${progress} · ${submission.language}${change}`)
      if (event.snapshot) previousSnapshot = event.snapshot
    }
    if (event.type === 'hint') {
      const { hint } = event
      const where = hint.lines ? ` (${hint.lines[0]} ~ ${hint.lines[1]}번 줄)` : ''
      const counter = hint.input !== undefined ? `\n     - 반례 입력 : \`${hint.input.replace(/\n/g, ' / ')}\`${hint.expected !== undefined ? ` → 기대 출력 \`${hint.expected.replace(/\n/g, ' / ')}\`` : ''}` : ''
      Lines.push(`   - 힌트 ${'①②③'[hint.stage - 1]}${where} : ${hint.text.replace(/\n+/g, ' ')}${counter}`)
    }
  }
  return Lines.length === 0 ? (trail.Events.some((e) => e.type === 'ac') ? '한 번에 맞혔다.' : '아직 제출하지 않았습니다.') : Lines.join('\n')
}

export function buildDraft(input: DraftInput): Draft {
  const { problem, trail } = input
  const date = kstDate(input.date)
  const title = `[${input.tier ?? 'Unrated'} / ${problem.id}] ${problem.title}`
  const algos = [...new Set([...slugsForTags(input.Tags.map((t) => t.key)), ...(input.ExtraAlgos ?? [])])]
  const Tags = [...new Set([LangTag[input.langId] ?? input.langName, ...input.Tags.map((t) => t.name), 'BOJ'])]

  const Front = [
    '---',
    `title: ${yamlString(title)}`,
    'field: computer',
    'context: self',
    'topic: boj',
    'source: site',
    `originalUrl: ${problem.url}`,
    `date: ${date}`,
    'tags:',
    ...Tags.map((tag) => `  - ${yamlString(tag)}`),
    ...(input.tier ? [`tier: ${input.tier}`] : []),
    ...(algos.length > 0 ? ['algos:', ...algos.map((slug) => `  - ${slug}`)] : ['algos: []']),
    'draft: true',
    '---',
  ]

  const memo = trail.memo.trim()
  const Body = [
    `[문제 링크](${problem.url})`,
    '',
    '---',
    '',
    '## 🔷 분류',
    input.Tags.length > 0 ? input.Tags.map((t) => t.name).join(', ') : '(분류 없음)',
    '',
    '## 💭 풀이 과정',
    memo === '' ? '(메모 없음)' : memo,
    '',
    '## 🧗 시행착오',
    trialLog(trail, input.Snapshots),
    '',
    `## ✅ 정답 코드 (${input.langName})`,
    '',
    '```' + (Fence[input.langId] ?? ''),
    input.code.replace(/\s+$/, ''),
    '```',
    '',
  ]

  return {
    path: `${PostsDir}/boj/${date}-boj-${problem.id}.md`,
    markdown: `${Front.join('\n')}\n\n${Body.join('\n')}`,
    title,
  }
}

export interface DraftCheck {
  ok: boolean
  Problems: string[]
}

// 사이트 PostSchema (12-18) 와 같은 규칙. siteTiers 에 Diamond · Ruby가 아직 없으면 그 글은 사이트 PR을 먼저 머지해야 한다
export function checkDraft(markdown: string, AlgoSlugs: ReadonlySet<string>, siteTiers: readonly string[] = SiteTiers): DraftCheck {
  const Problems: string[] = []
  const match = /^---\n([\s\S]*?)\n---\n/.exec(markdown)
  if (!match) return { ok: false, Problems: ['머리말 (---) 이 없습니다'] }
  const front = match[1]
  const value = (key: string) => new RegExp(`^${key}: (.*)$`, 'm').exec(front)?.[1]
  const list = (key: string) => {
    const block = new RegExp(`^${key}:\\n((?:  - .*\\n?)*)`, 'm').exec(front)?.[1] ?? ''
    return block.split('\n').filter(Boolean).map((line) => line.replace(/^  - /, '').replace(/^"(.*)"$/, '$1'))
  }
  for (const key of ['title', 'field', 'context', 'source', 'date']) if (!value(key)) Problems.push(`${key} 가 없습니다`)
  if (value('field') && value('field') !== 'computer') Problems.push('field 가 computer 가 아닙니다')
  if (value('source') && value('source') !== 'site') Problems.push('source 가 site 가 아닙니다')
  if (value('draft') !== 'true') Problems.push('draft: true 가 아닙니다')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value('date') ?? '')) Problems.push('date 형식이 YYYY-MM-DD 가 아닙니다')
  const url = value('originalUrl')
  if (url && !/^https?:\/\/\S+$/.test(url)) Problems.push('originalUrl 이 URL이 아닙니다')
  const tier = value('tier')
  if (tier && !siteTiers.includes(tier)) Problems.push(`tier ${tier} 는 사이트 스키마에 없습니다 (사이트 PR 필요)`)
  for (const slug of list('algos')) if (!AlgoSlugs.has(slug)) Problems.push(`algos ${slug} 는 사이트에 없는 slug입니다`)
  if (!/^\[[^\]/]*\/\s*\d+\s*\]/.test(JSON.parse(value('title') ?? '""'))) Problems.push('title 이 "[티어 / 번호] 이름" 형식이 아닙니다')
  return { ok: Problems.length === 0, Problems }
}
