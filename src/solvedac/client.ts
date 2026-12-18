// solved.ac 공식 API v4 클라이언트 (backstage.solved.ac/developer/docs, 12-18 확인)
// - 모든 요청에 앱의 x-client-id · x-client-secret 헤더가 필요하다
// - 문제 정보 · 검색 · 태그는 public이라 로그인 (사용자 토큰) 없이 된다
// - 사용자 토큰이 있으면 Authorization: Bearer 를 같이 보낸다 (앱 자격 증명과 함께)
// - 막히면 (자격 증명 없음 · 봇 확인) 화면은 대체 방법 (직접 고르기 · 브라우저 검색) 으로 간다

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

// 봇 확인이나 자격 증명 없음처럼 "대체 방법으로 가라"는 실패
export class SolvedAcBlockedError extends Error {
  constructor(public readonly status: number, message?: string) {
    super(message ?? `solved.ac가 프로그램 요청을 막고 있습니다 (HTTP ${status}, 봇 확인 페이지). 직접 고르거나 브라우저에서 검색하세요.`)
    this.name = 'SolvedAcBlockedError'
  }
}

export const ApiOrigin = 'https://solved.ac'
export const AppUserAgent = 'PS-Trail/0.1.0 (VS Code extension; +https://github.com/Yeonb0/ps-trail)'
const TimeoutMs = 6000

export interface ClientCredentials {
  clientId: string
  clientSecret: string
}

let Credentials: ClientCredentials | undefined
let UserToken: string | undefined

export function setSolvedAcCredentials(credentials: ClientCredentials | undefined): void {
  Credentials = credentials && credentials.clientId && credentials.clientSecret ? credentials : undefined
  TagNames = undefined
}

export function setSolvedAcUserToken(token: string | undefined): void {
  UserToken = token || undefined
}

export function hasSolvedAcCredentials(): boolean {
  return Credentials !== undefined
}

export function clientHeaders(): Record<string, string> {
  if (!Credentials) return {}
  return { 'x-client-id': Credentials.clientId, 'x-client-secret': Credentials.clientSecret }
}

async function getJson<T>(path: string, fetchImpl: typeof fetch): Promise<T> {
  if (!Credentials) {
    throw new SolvedAcBlockedError(0, 'solved.ac 앱 Client ID · Secret이 없습니다. PS Trail : solved.ac 앱 설정 을 실행하세요')
  }
  const response = await fetchImpl(`${ApiOrigin}${path}`, {
    signal: AbortSignal.timeout(TimeoutMs),
    headers: {
      Accept: 'application/json',
      'User-Agent': AppUserAgent,
      ...clientHeaders(),
      ...(UserToken ? { Authorization: `Bearer ${UserToken}` } : {}),
    },
  })
  const type = response.headers.get('content-type') ?? ''
  if (!type.includes('json') && (response.status === 403 || response.status === 503 || response.status === 429 || type.includes('html'))) {
    throw new SolvedAcBlockedError(response.status)
  }
  if (!response.ok) {
    const detail = await response.text().catch(() => '')
    const hint = response.status === 401 ? ' (Client ID · Secret이 맞는지 확인하세요)' : response.status === 429 ? ' (요청 한도를 넘었습니다. 잠시 뒤 다시)' : ''
    throw new Error(`solved.ac 요청 실패 : HTTP ${response.status}${hint} ${detail.replace(/\s+/g, ' ').slice(0, 200)}`.trim())
  }
  return response.json() as Promise<T>
}

interface RawTitle {
  language?: string
  title?: string
  isOriginal?: boolean
}

export interface RawProblem {
  problemId: number
  level: number
  titles?: RawTitle[]
  solvedUserCount?: number
  tags?: { key: string, isMeta?: boolean }[]
}

interface RawTag {
  key: string
  names?: Record<string, string>
}

// 태그 이름표 (자주 바뀌지 않으므로 한 번 받아 둔다)
let TagNames: Map<string, string> | undefined

async function tagNames(fetchImpl: typeof fetch): Promise<Map<string, string>> {
  if (TagNames) return TagNames
  const body = await getJson<{ tags: RawTag[] }>('/api/v4/tags', fetchImpl)
  TagNames = new Map(body.tags.map((tag) => [tag.key, tag.names?.ko ?? tag.names?.en ?? tag.key]))
  return TagNames
}

export function toProblem(raw: RawProblem, Names: ReadonlyMap<string, string> = new Map()): SolvedProblem {
  const Titles = raw.titles ?? []
  const title = Titles.find((t) => t.language === 'ko')?.title ?? Titles.find((t) => t.isOriginal)?.title ?? Titles[0]?.title ?? ''
  return {
    id: String(raw.problemId),
    title,
    level: raw.level,
    acceptedUserCount: raw.solvedUserCount,
    tags: (raw.tags ?? []).filter((t) => !t.isMeta).map((t) => ({ key: t.key, name: Names.get(t.key) ?? t.key })),
  }
}

async function namesOrEmpty(fetchImpl: typeof fetch): Promise<ReadonlyMap<string, string>> {
  try {
    return await tagNames(fetchImpl)
  } catch {
    return new Map()
  }
}

export async function fetchSolvedProblem(id: string, fetchImpl: typeof fetch = fetch): Promise<SolvedProblem> {
  const raw = await getJson<RawProblem>(`/api/v4/problems/${encodeURIComponent(id)}`, fetchImpl)
  return toProblem(raw, await namesOrEmpty(fetchImpl))
}

// 페이지당 50개. 로그인 없는 검색은 100자 · 8단어까지
export async function searchSolvedProblems(query: string, page = 1, fetchImpl: typeof fetch = fetch): Promise<SearchResult> {
  const params = new URLSearchParams({ q: query, page: String(page), sort: 'solved', direction: 'desc' })
  const body = await getJson<{ problems: RawProblem[], count?: number, total?: number }>(`/api/v4/problems?${params}`, fetchImpl)
  const Names = await namesOrEmpty(fetchImpl)
  const Items = body.problems.map((raw) => toProblem(raw, Names))
  return { count: body.count ?? body.total ?? Items.length, Items }
}

// 대체 : 브라우저에서 같은 검색을 연다
export function solvedSearchUrl(query: string): string {
  return `https://solved.ac/search?${new URLSearchParams({ query })}`
}

export interface ConnectionCheck {
  ok: boolean
  url: string
  usedKey: boolean
  headerName?: string
  message: string
}

// 연결 확인 : 1000번을 받아 보고 결과를 그대로 알려 준다 (자격 증명 값은 보여 주지 않음)
export async function checkSolvedConnection(fetchImpl: typeof fetch = fetch): Promise<ConnectionCheck> {
  const url = `${ApiOrigin}/api/v4/problems/1000`
  const base = { url, usedKey: Credentials !== undefined, headerName: Credentials ? 'x-client-id · x-client-secret' : undefined }
  try {
    const problem = await fetchSolvedProblem('1000', fetchImpl)
    const tier = tierOf(problem.level)
    return { ...base, ok: true, message: `성공 : ${problem.title} (${tier?.label ?? 'Unrated'}), 태그 ${problem.tags.length}개` }
  } catch (err) {
    return { ...base, ok: false, message: err instanceof Error ? err.message : String(err) }
  }
}
