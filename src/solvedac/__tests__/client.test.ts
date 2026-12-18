import { describe, expect, it } from 'vitest'
import { checkSolvedConnection, setSolvedAcApiBase, fetchSolvedProblem, parseAuthHeader, setSolvedAcAuth, searchSolvedProblems, SolvedAcBlockedError, solvedSearchUrl, tierOf, tierShort } from '../client'

const json = (body: unknown) => (async () => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })) as unknown as typeof fetch
// 12-18에 받은 봇 확인 응답과 같은 모양
const challenge = (async () => new Response('<!DOCTYPE html><title>Just a moment...</title>', { status: 403, headers: { 'content-type': 'text/html' } })) as unknown as typeof fetch

describe('tierOf', () => {
  it('레벨 → 티어', () => {
    expect(tierOf(1)).toMatchObject({ family: 'Bronze', rank: 5, label: 'Bronze V' })
    expect(tierOf(11)).toMatchObject({ family: 'Gold', rank: 5 })
    expect(tierOf(15)).toMatchObject({ family: 'Gold', rank: 1, label: 'Gold I' })
    expect(tierOf(30)).toMatchObject({ family: 'Ruby', rank: 1 })
    expect(tierOf(0)).toBeUndefined()
    expect(tierShort(9)).toBe('s2')
  })
})

const raw = {
  problemId: 1260, titleKo: 'DFS와 BFS', level: 9, acceptedUserCount: 80000,
  tags: [{ key: 'graphs', displayNames: [{ language: 'en', name: 'graph theory' }, { language: 'ko', name: '그래프 이론' }] }],
}

describe('client', () => {
  it('문제 정보', async () => {
    expect(await fetchSolvedProblem('1260', json(raw))).toEqual({
      id: '1260', title: 'DFS와 BFS', level: 9, acceptedUserCount: 80000, tags: [{ key: 'graphs', name: '그래프 이론' }],
    })
  })

  it('검색', async () => {
    const result = await searchSolvedProblems('#dp', 1, json({ count: 1, items: [raw] }))
    expect(result.count).toBe(1)
    expect(result.Items[0].id).toBe('1260')
  })

  it('봇 확인에 막히면 SolvedAcBlockedError', async () => {
    await expect(fetchSolvedProblem('1260', challenge)).rejects.toBeInstanceOf(SolvedAcBlockedError)
  })

  it('브라우저 검색 URL', () => {
    expect(solvedSearchUrl('tier:g5..g1 #dp')).toBe('https://solved.ac/search?query=tier%3Ag5..g1+%23dp')
  })
})

describe('API 키', () => {
  it('헤더 형식에 키를 넣음', () => {
    expect(parseAuthHeader('Authorization: Bearer {key}', 'abc')).toEqual({ name: 'Authorization', value: 'Bearer abc' })
    expect(parseAuthHeader('x-api-key: {key}', 'abc')).toEqual({ name: 'x-api-key', value: 'abc' })
    expect(parseAuthHeader('잘못된 형식', 'abc')).toBeUndefined()
    expect(parseAuthHeader('Authorization: Bearer {key}', '')).toBeUndefined()
  })

  it('설정하면 요청에 붙음', async () => {
    let seen = ''
    const fetchImpl = (async (_url: string, init: RequestInit) => {
      seen = new Headers(init.headers).get('authorization') ?? ''
      return new Response(JSON.stringify(raw), { status: 200, headers: { 'content-type': 'application/json' } })
    }) as unknown as typeof fetch
    setSolvedAcAuth({ name: 'Authorization', value: 'Bearer k' })
    await fetchSolvedProblem('1260', fetchImpl)
    setSolvedAcAuth(undefined)
    expect(seen).toBe('Bearer k')
  })
})

describe('연결 확인', () => {
  it('성공하면 제목과 티어', async () => {
    const result = await checkSolvedConnection(json({ ...raw, problemId: 1000, titleKo: 'A+B', level: 1 }))
    expect(result).toMatchObject({ ok: true, usedKey: false, message: '성공 : A+B (Bronze V), 태그 1개' })
  })

  it('실패하면 이유 (봇 확인 · 401 · 그 밖)', async () => {
    expect((await checkSolvedConnection(challenge)).message).toMatch(/HTTP 403, 봇 확인/)
    const unauthorized = (async () => new Response('{"error":"bad"}', { status: 401, headers: { 'content-type': 'application/json' } })) as unknown as typeof fetch
    expect((await checkSolvedConnection(unauthorized)).message).toMatch(/401/)
    const notFound = (async () => new Response('{"message":"no route"}', { status: 404, headers: { 'content-type': 'application/json' } })) as unknown as typeof fetch
    expect((await checkSolvedConnection(notFound)).message).toMatch(/HTTP 404 .*no route/)
  })

  it('API 주소를 바꿀 수 있음', async () => {
    let seen = ''
    const fetchImpl = (async (url: string) => {
      seen = url
      return new Response(JSON.stringify(raw), { status: 200, headers: { 'content-type': 'application/json' } })
    }) as unknown as typeof fetch
    setSolvedAcApiBase('https://api.example.com/v3/')
    await checkSolvedConnection(fetchImpl)
    setSolvedAcApiBase(undefined)
    expect(seen).toBe('https://api.example.com/v3/problem/show?problemId=1000')
  })
})
