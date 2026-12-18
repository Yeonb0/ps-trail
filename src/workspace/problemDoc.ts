import type { Problem } from '../judges/types'

// 문제 폴더의 README.md : 문제 본문 (개인 폴더용, 사이트 글에는 넣지 않음) + 풀이 메모 + 자동 시행착오
// 메모와 시행착오는 표시 주석 사이만 읽고 고친다. 나머지는 관리자님이 자유롭게 고쳐도 된다

export const MemoStart = '<!-- ps-trail:memo -->'
export const MemoEnd = '<!-- /ps-trail:memo -->'
export const LogStart = '<!-- ps-trail:log (자동으로 채워집니다. 직접 고친 내용은 다음 제출 때 덮어씁니다) -->'
export const LogEnd = '<!-- /ps-trail:log -->'
const LogStartPattern = /<!-- ps-trail:log[^>]*-->/

export interface DocMeta {
  tierLabel?: string
  Tags?: string[]
}

function formatSeconds(ms: number): string {
  const seconds = ms / 1000
  return `${Number.isInteger(seconds) ? seconds : seconds.toFixed(2).replace(/0+$/, '')}초`
}

function fence(text: string): string {
  // 예제에 ``` 가 들어 있어도 깨지지 않게 더 긴 울타리
  const longest = Math.max(2, ...[...text.matchAll(/`+/g)].map((m) => m[0].length))
  const bar = '`'.repeat(longest + 1)
  return `${bar}\n${text}\n${bar}`
}

export function buildProblemDoc(problem: Problem, meta: DocMeta = {}, memo = ''): string {
  const Info = [
    `- 문제 : ${problem.url}`,
    `- 제한 : ${formatSeconds(problem.timeLimitMs)} · ${problem.memoryLimitMb} MB${problem.isSpecialJudge ? ' · 스페셜 저지' : ''}`,
    ...(meta.Tags && meta.Tags.length > 0 ? [`- 분류 : ${meta.Tags.join(', ')}`] : []),
  ]
  // 본문 섹션은 HTML 그대로 (마크다운 미리보기가 HTML을 그려 줌)
  const Sections = problem.Sections.map((s) => `### ${s.title}\n\n${s.html}`)
  const Samples = problem.Samples.map((s, i) => [
    `### 예제 입력 ${i + 1}`, '', fence(s.input), '',
    `### 예제 출력 ${i + 1}`, '', fence(s.output),
    ...(s.explainHtml ? ['', s.explainHtml] : []),
  ].join('\n'))

  return [
    `# [${meta.tierLabel ?? 'Unrated'} / ${problem.id}] ${problem.title}`,
    '',
    ...Info,
    '',
    '## 문제',
    '',
    Sections.join('\n\n'),
    '',
    Samples.join('\n\n'),
    '',
    '## 💭 풀이',
    '',
    MemoStart,
    memo,
    MemoEnd,
    '',
    '## 🧗 시행착오',
    '',
    LogStart,
    '아직 제출하지 않았습니다.',
    LogEnd,
    '',
  ].join('\n')
}

function between(doc: string, start: RegExp | string, end: string): { from: number, to: number } | undefined {
  const startMatch = typeof start === 'string' ? { index: doc.indexOf(start), length: start.length } : (() => {
    const m = start.exec(doc)
    return m ? { index: m.index, length: m[0].length } : { index: -1, length: 0 }
  })()
  if (startMatch.index < 0) return undefined
  const from = startMatch.index + startMatch.length
  const to = doc.indexOf(end, from)
  if (to < 0) return undefined
  return { from, to }
}

export function extractMemo(doc: string): string | undefined {
  const range = between(doc.replace(/\r\n/g, '\n'), MemoStart, MemoEnd)
  if (!range) return undefined
  return doc.replace(/\r\n/g, '\n').slice(range.from, range.to).replace(/^\n/, '').replace(/\n$/, '')
}

function replaceBetween(doc: string, start: RegExp | string, end: string, body: string, fallbackHeading: string, startText: string): string {
  const text = doc.replace(/\r\n/g, '\n')
  const range = between(text, start, end)
  if (range) return `${text.slice(0, range.from)}\n${body}\n${text.slice(range.to)}`
  // 표시가 지워졌으면 끝에 다시 붙인다
  return `${text.replace(/\n*$/, '\n')}\n${fallbackHeading}\n\n${startText}\n${body}\n${end}\n`
}

export function replaceMemo(doc: string, memo: string): string {
  return replaceBetween(doc, MemoStart, MemoEnd, memo, '## 💭 풀이', MemoStart)
}

export function replaceLog(doc: string, log: string): string {
  return replaceBetween(doc, LogStartPattern, LogEnd, log, '## 🧗 시행착오', LogStart)
}
