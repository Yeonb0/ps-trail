import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { buildAuthorizeUrl, createPkce, DefaultOAuth, exchangeCode, needsRefresh, refreshToken, waitForCallback, type OAuthConfig } from '../oauth'

const config: OAuthConfig = { clientId: 'cid', clientSecret: 'sec', ...DefaultOAuth, redirectUri: 'http://127.0.0.1:54399/callback' }

describe('PKCE · 인가 URL', () => {
  it('challenge = base64url(sha256(verifier))', () => {
    const { verifier, challenge } = createPkce()
    expect(verifier).toMatch(/^[A-Za-z0-9_-]{43,128}$/)
    expect(challenge).toBe(createHash('sha256').update(verifier).digest('base64url'))
  })

  it('인가 URL', () => {
    const url = new URL(buildAuthorizeUrl({ ...config, scope: 'read' }, 's1', 'ch'))
    expect(url.origin + url.pathname).toBe('https://solved.ac/oauth/authorize')
    expect(Object.fromEntries(url.searchParams)).toEqual({
      response_type: 'code', client_id: 'cid', redirect_uri: 'http://127.0.0.1:54399/callback',
      state: 's1', code_challenge: 'ch', code_challenge_method: 'S256', scope: 'read',
    })
  })
})

describe('토큰', () => {
  it('인가 코드 → 토큰 (form + PKCE, 앱은 x-client-id · x-client-secret 헤더로)', async () => {
    let sent: URLSearchParams | undefined
    let headers: Headers | undefined
    const fetchImpl = (async (url: string, init: RequestInit) => {
      expect(url).toBe('https://solved.ac/api/v4/oauth/token')
      sent = init.body as URLSearchParams
      headers = new Headers(init.headers)
      return new Response(JSON.stringify({ access_token: 'a', refresh_token: 'r', expires_in: 3600, token_type: 'Bearer' }))
    }) as unknown as typeof fetch
    const token = await exchangeCode(config, 'code1', 'ver', fetchImpl, 1000)
    expect(Object.fromEntries(sent!)).toEqual({
      grant_type: 'authorization_code', code: 'code1', redirect_uri: 'http://127.0.0.1:54399/callback', code_verifier: 'ver',
    })
    expect(headers!.get('x-client-id')).toBe('cid')
    expect(headers!.get('x-client-secret')).toBe('sec')
    expect(token).toEqual({ accessToken: 'a', refreshToken: 'r', expiresAt: 3_601_000, tokenType: 'Bearer' })
  })

  it('오류 응답은 이유와 함께', async () => {
    const fetchImpl = (async () => new Response(JSON.stringify({ error: 'invalid_client', error_description: 'bad secret' }), { status: 401 })) as unknown as typeof fetch
    await expect(exchangeCode(config, 'c', 'v', fetchImpl)).rejects.toThrow(/401 invalid_client \(bad secret\)/)
  })

  it('봇 확인 페이지면 그렇다고 알려 줌', async () => {
    const page = "<!DOCTYPE html><title>Just a moment...</title><script>window._cf_chl_opt={cRay: 'a6bb1234',}</script>"
    const fetchImpl = (async () => new Response(page, { status: 403 })) as unknown as typeof fetch
    await expect(exchangeCode(config, 'c', 'v', fetchImpl)).rejects.toThrow(/Cloudflare 봇 확인.*a6bb1234/)
  })

  it('갱신 : 새 갱신 토큰이 없으면 예전 것을 유지', async () => {
    const fetchImpl = (async () => new Response(JSON.stringify({ access_token: 'a2', expires_in: 60 }))) as unknown as typeof fetch
    const next = await refreshToken(config, { accessToken: 'a', refreshToken: 'r', tokenType: 'Bearer' }, fetchImpl, 0)
    expect(next).toMatchObject({ accessToken: 'a2', refreshToken: 'r', expiresAt: 60_000 })
    expect(needsRefresh(next, 10_000)).toBe(true)
    expect(needsRefresh({ accessToken: 'x', tokenType: 'Bearer' })).toBe(false)
  })
})

describe('리디렉션 받기', () => {
  it('state가 맞는 요청에서 코드를 받고 닫음', async () => {
    const { result } = waitForCallback(config.redirectUri, 'st', 5000)
    await new Promise((r) => setTimeout(r, 50))
    const wrong = await fetch('http://127.0.0.1:54399/callback?code=x&state=bad')
    expect(await wrong.text()).toContain('state')
    const ok = await fetch('http://127.0.0.1:54399/callback?code=good&state=st')
    expect(await ok.text()).toContain('로그인 완료')
    expect(await result).toEqual({ code: 'good' })
  })

  it('거절되면 오류', async () => {
    const { result } = waitForCallback('http://127.0.0.1:54398/callback', 'st', 5000)
    const assertion = expect(result).rejects.toThrow(/access_denied/)
    await new Promise((r) => setTimeout(r, 50))
    await fetch('http://127.0.0.1:54398/callback?error=access_denied&state=st')
    await assertion
  })
})
