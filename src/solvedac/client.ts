// solved.ac API 클라이언트. Cloudflare 봇 확인에 막히면 SolvedAcBlockedError를 던지고, 화면은 대체 방법 (직접 고르기 · 브라우저 검색) 으로 간다
// 응답 형식은 비공식 문서 기준이고 실제 응답으로 확인하지 못했다 (12-18 API가 봇 확인으로 막혀 있었음)

export const TierFamilies = ['Bronze', 'Silver', 'Gold', 'Platinum', 'Diamond', 'Ruby'] as const
export type TierFamily = (typeof TierFamilies)[number]

export interface Tier {
  level: number
  family: TierFamily
  // 5 (가장 낮음) ~ 1
  rank: number
  label: string
}

const Roman = ['', 'I', 'II', 'III', 'IV', 'V']

// 1 ~ 30. 0 (Unrated) 이나 범위 밖은 undefined
export function tierOf(level: number): Tier | undefined {
  if (!Number.isInteger(level) || level < 1 || level > 30) return undefined
  const family = TierFamilies[Math.floor((level - 1) / 5)]
  const rank = 5 - ((level - 1) % 5)
  return { level, family, rank, label: `${family} ${Roman[rank]}` }
}

// "g5", "p1" 같은 짧은 표기
export function tierShort(level: number): string {
  const tier = tierOf(level)
  return tier ? `${tier.family[0].toLowerCase()}${tier.rank}` : 'unrated'
}

export interface SolvedTag {
  key: string
  name: string
}

export interface SolvedProblem {
  id: string
  title: string
  level: number
  tags: SolvedTag[]
  acceptedUserCount?: number
}

export interface SearchResult {
  count: number
  Items: SolvedProblem[]
}

export class SolvedAcBlockedError extends Error {
  constructor(public readonly status: number) {
    super(`solved.ac가 프로그램 요청을 막고 있습니다 (HTTP ${status}, 봇 확인 페이지). 직접 고르거나 브라우저에서 검색하세요.`)
    this.name = 'SolvedAcBlockedError'
  }
}

export const DefaultApiBase = 'https://solved.ac/api/v3'
let ApiBase = DefaultApiBase

export function setSolvedAcApiBase(base: string | undefined): void {
  ApiBase = (base || DefaultApiBase).replace(/\/+$/, '')
}

// 공식 API 키 (backstage.solved.ac 에서 앱 등록). 헤더 형식은 psTrail.solvedAcAuthHeader 로 정한다
let AuthHeader: { name: string, value: string } | undefined

// "Authorization: Bearer {key}" 같은 형식에 키를 넣어 헤더 하나로
export function parseAuthHeader(template: string, key: string): { name: string, value: string } | undefined {
  const index = template.indexOf(':')
  if (index <= 0 || !key) return undefined
  const name = template.slice(0, index).trim()
  const value = template.slice(index + 1).trim().replace('{key}', key)
  return name && value ? { name, value } : undefined
}

export function setSolvedAcAuth(header: { name: string, value: string } | undefined): void {
  AuthHeader = header
}

interface RawProblem {
  problemId: number
  titleKo?: string
  titles?: { language: string, title: string }[]
  level: number
  acceptedUserCount?: number
  tags?: { key: string, displayNames?: { language: string, name: string }[] }[]
}

export function toProblem(raw: RawProblem): SolvedProblem {
  return {
    id: String(raw.problemId),
    title: raw.titleKo ?? raw.titles?.[0]?.title ?? '',
    level: raw.level,
    acceptedUserCount: raw.acceptedUserCount,
    tags: (raw.tags ?? []).map((tag) => ({
      key: tag.key,
      name: tag.displayNames?.find((d) => d.language === 'ko')?.name ?? tag.displayNames?.[0]?.name ?? tag.key,
    })),
  }
}

// solved.ac가 늦게 응답해도 문제 열기가 멈추지 않게
const TimeoutMs = 6000

async function getJson<T>(path: string, fetchImpl: typeof fetch): Promise<T> {
  const response = await fetchImpl(`${ApiBase}${path}`, {
    signal: AbortSignal.timeout(TimeoutMs),
    headers: {
      Accept: 'application/json',
      'User-Agent': 'PS-Trail/0.1.0 (VS Code extension; +https://github.com/Yeonb0/ps-trail)',
      'x-solvedac-language': 'ko',
      ...(AuthHeader ? { [AuthHeader.name]: AuthHeader.value } : {}),
    },
  })
  const type = response.headers.get('content-type') ?? ''
  // 봇 확인 페이지는 403 · 503 + HTML ("Just a moment...")
  if (!type.includes('json')) {
    if (response.status === 403 || response.status === 503 || response.status === 429 || type.includes('html')) throw new SolvedAcBlockedError(response.status)
  }
  if (response.status === 401) throw new Error('solved.ac API 키가 맞지 않습니다 (HTTP 401). 키와 psTrail.solvedAcAuthHeader 형식을 확인하세요')
  if (!response.ok) {
    const detail = await response.text().catch(() => '')
    throw new Error(`solved.ac 요청 실패 : HTTP ${response.status} ${detail.replace(/\s+/g, ' ').slice(0, 200)}`)
  }
  return response.json() as Promise<T>
}

export async function fetchSolvedProblem(id: string, fetchImpl: typeof fetch = fetch): Promise<SolvedProblem> {
  return toProblem(await getJson<RawProblem>(`/problem/show?problemId=${encodeURIComponent(id)}`, fetchImpl))
}

export async function searchSolvedProblems(query: string, page = 1, fetchImpl: typeof fetch = fetch): Promise<SearchResult> {
  const params = new URLSearchParams({ query, page: String(page), sort: 'solved', direction: 'desc' })
  const body = await getJson<{ count: number, items: RawProblem[] }>(`/search/problem?${params}`, fetchImpl)
  return { count: body.count, Items: body.items.map(toProblem) }
}

// 대체 : 브라우저에서 같은 검색을 연다
export function solvedSearchUrl(query: string): string {
  return `https://solved.ac/search?${new URLSearchParams({ query })}`
}

export function solvedProblemUrl(id: string): string {
  return `https://solved.ac/search?${new URLSearchParams({ query: id })}`
}

export interface ConnectionCheck {
  ok: boolean
  url: string
  usedKey: boolean
  headerName?: string
  message: string
}

// 연결 확인 : 1000번을 받아 보고 결과를 그대로 알려 준다 (키 값은 보여 주지 않음)
export async function checkSolvedConnection(fetchImpl: typeof fetch = fetch): Promise<ConnectionCheck> {
  const url = `${ApiBase}/problem/show?problemId=1000`
  const base = { url, usedKey: AuthHeader !== undefined, headerName: AuthHeader?.name }
  try {
    const problem = await fetchSolvedProblem('1000', fetchImpl)
    const tier = tierOf(problem.level)
    return { ...base, ok: true, message: `성공 : ${problem.title} (${tier?.label ?? 'Unrated'}), 태그 ${problem.tags.length}개` }
  } catch (err) {
    return { ...base, ok: false, message: err instanceof Error ? err.message : String(err) }
  }
}
