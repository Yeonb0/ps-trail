import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  checkSolvedConnection, fetchSolvedProblem, searchSolvedProblems, setSolvedAcCredentials, setSolvedAcUserToken,
  SolvedAcBlockedError, solvedSearchUrl, tierOf, tierShort,
} from '../client'

// 문서 (backstage.solved.ac/developer/docs, 12-18) 의 응답 모양
const raw1260 = {
  id: 1260, problemId: 1260, level: 9, solvedUserCount: 80000,
  titles: [{ ojId: 'boj', language: 'ko', title: 'DFS와 BFS', isOriginal: true }],
  tags: [{ id: 1, key: 'graphs', isMeta: false }, { id: 2, key: 'bfs', isMeta: false }, { id: 3, key: 'meta-x', isMeta: true }],
}
const tags = { tags: [{ key: 'graphs', names: { ko: '그래프 이론', en: 'graph theory' } }, { key: 'bfs', names: { en: 'breadth-first search' } }] }

type Call = { url: string, headers: Headers }
function api(routes: Record<string, unknown>, Calls: Call[] = []) {
  return (async (url: string, init: RequestInit) => {
    Calls.push({ url, headers: new Headers(init.headers) })
    const path = url.replace('https://solved.ac', '').replace(/\?.*$/, '')
    if (!(path in routes)) return new Response('{"message":"no route"}', { status: 404, headers: { 'content-type': 'application/json' } })
    return new Response(JSON.stringify(routes[path]), { status: 200, headers: { 'content-type': 'application/json' } })
  }) as unknown as typeof fetch
}
const challenge = (async () => new Response('<!DOCTYPE html><title>Just a moment...</title>', { status: 403, headers: { 'content-type': 'text/html' } })) as unknown as typeof fetch

beforeEach(() => setSolvedAcCredentials({ clientId: 'cid', clientSecret: 'sec' }))
afterEach(() => {
  setSolvedAcCredentials(undefined)
  setSolvedAcUserToken(undefined)
})

describe('tierOf', () => {
  it('레벨 → 티어', () => {
    expect(tierOf(1)).toMatchObject({ family: 'Bronze', rank: 5, label: 'Bronze V' })
    expect(tierOf(15)).toMatchObject({ family: 'Gold', rank: 1, label: 'Gold I' })
    expect(tierOf(30)).toMatchObject({ family: 'Ruby', rank: 1 })
    expect(tierOf(0)).toBeUndefined()
    expect(tierShort(9)).toBe('s2')
  })
})

describe('문제 정보 (GET /api/v4/problems/{id})', () => {
  it('제목 · 레벨 · 태그 이름 (메타 태그는 뺌), 앱 자격 증명 헤더', async () => {
    const Calls: Call[] = []
    const problem = await fetchSolvedProblem('1260', api({ '/api/v4/problems/1260': raw1260, '/api/v4/tags': tags }, Calls))
    expect(problem).toEqual({
      id: '1260', title: 'DFS와 BFS', level: 9, acceptedUserCount: 80000,
      tags: [{ key: 'graphs', name: '그래프 이론' }, { key: 'bfs', name: 'breadth-first search' }],
    })
    expect(Calls[0].headers.get('x-client-id')).toBe('cid')
    expect(Calls[0].headers.get('x-client-secret')).toBe('sec')
    expect(Calls[0].headers.get('authorization')).toBeNull()
  })

  it('태그 이름표를 못 받아도 문제 정보는 받음', async () => {
    const problem = await fetchSolvedProblem('1260', api({ '/api/v4/problems/1260': raw1260 }))
    expect(problem.tags.map((t) => t.name)).toEqual(['graphs', 'bfs'])
  })

  it('사용자 토큰이 있으면 Bearer도 같이', async () => {
    const Calls: Call[] = []
    setSolvedAcUserToken('tok')
    await fetchSolvedProblem('1260', api({ '/api/v4/problems/1260': raw1260, '/api/v4/tags': tags }, Calls))
    expect(Calls[0].headers.get('authorization')).toBe('Bearer tok')
    expect(Calls[0].headers.get('x-client-id')).toBe('cid')
  })

  it('자격 증명이 없으면 요청하지 않고 대체 방법으로', async () => {
    setSolvedAcCredentials(undefined)
    await expect(fetchSolvedProblem('1260', api({}))).rejects.toBeInstanceOf(SolvedAcBlockedError)
  })

  it('봇 확인에 막히면 SolvedAcBlockedError', async () => {
    await expect(fetchSolvedProblem('1260', challenge)).rejects.toBeInstanceOf(SolvedAcBlockedError)
  })
})

describe('검색 (GET /api/v4/problems?q=)', () => {
  it('q · page · 정렬, 목록', async () => {
    const Calls: Call[] = []
    const result = await searchSolvedProblems('tier:g5..g1 #dp', 2, api({ '/api/v4/problems': { problems: [raw1260], count: 120 }, '/api/v4/tags': tags }, Calls))
    const url = new URL(Calls[0].url)
    expect(url.pathname).toBe('/api/v4/problems')
    expect(Object.fromEntries(url.searchParams)).toEqual({ q: 'tier:g5..g1 #dp', page: '2', sort: 'solved', direction: 'desc' })
    expect(result).toMatchObject({ count: 120, Items: [{ id: '1260', title: 'DFS와 BFS' }] })
  })

  it('브라우저 검색 URL', () => {
    expect(solvedSearchUrl('tier:g5..g1 #dp')).toBe('https://solved.ac/search?query=tier%3Ag5..g1+%23dp')
  })
})

describe('연결 확인', () => {
  it('성공하면 제목과 티어', async () => {
    const result = await checkSolvedConnection(api({ '/api/v4/problems/1000': { ...raw1260, problemId: 1000, level: 1, titles: [{ language: 'ko', title: 'A+B' }], tags: [] }, '/api/v4/tags': tags }))
    expect(result).toMatchObject({ ok: true, usedKey: true, message: '성공 : A+B (Bronze V), 태그 0개' })
  })

  it('실패 이유 : 봇 확인 · 401 · 자격 증명 없음', async () => {
    expect((await checkSolvedConnection(challenge)).message).toMatch(/HTTP 403, 봇 확인/)
    const unauthorized = (async () => new Response('{"code":"invalid_client"}', { status: 401, headers: { 'content-type': 'application/json' } })) as unknown as typeof fetch
    expect((await checkSolvedConnection(unauthorized)).message).toMatch(/401 \(Client ID · Secret/)
    setSolvedAcCredentials(undefined)
    expect((await checkSolvedConnection(api({}))).message).toMatch(/앱 설정/)
  })
})
