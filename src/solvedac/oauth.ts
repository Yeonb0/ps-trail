import { createHash, randomBytes } from 'node:crypto'
import { createServer, type Server } from 'node:http'

// solved.ac 공식 API는 OAuth 2.0 (인가 코드). 확장은 PKCE를 쓰고, Client Secret이 있으면 같이 보낸다
// 주소 · scope · 리디렉션은 문서를 확인하지 못해 설정으로 바꿀 수 있게 둔다

// 공식 API를 쓰는 앱임을 밝히는 User-Agent (브라우저인 척하지 않는다)
export const AppUserAgent = 'PS-Trail/0.1.0 (VS Code extension; +https://github.com/Yeonb0/ps-trail)'

export const DefaultOAuth = {
  authorizeUrl: 'https://solved.ac/oauth/authorize',
  tokenUrl: 'https://solved.ac/api/v4/oauth/token',
  redirectUri: 'http://127.0.0.1:54321/callback',
}

export interface OAuthConfig {
  clientId: string
  clientSecret?: string
  authorizeUrl: string
  tokenUrl: string
  redirectUri: string
  scope?: string
}

export interface Token {
  accessToken: string
  refreshToken?: string
  // 만료 시각 (ms). 모르면 없음
  expiresAt?: number
  tokenType: string
}

function base64url(buffer: Buffer): string {
  return buffer.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function createPkce(): { verifier: string, challenge: string } {
  const verifier = base64url(randomBytes(48))
  return { verifier, challenge: base64url(createHash('sha256').update(verifier).digest()) }
}

export function createState(): string {
  return base64url(randomBytes(16))
}

export function buildAuthorizeUrl(config: OAuthConfig, state: string, challenge: string): string {
  const url = new URL(config.authorizeUrl)
  url.searchParams.set('response_type', 'code')
  url.searchParams.set('client_id', config.clientId)
  url.searchParams.set('redirect_uri', config.redirectUri)
  url.searchParams.set('state', state)
  url.searchParams.set('code_challenge', challenge)
  url.searchParams.set('code_challenge_method', 'S256')
  if (config.scope) url.searchParams.set('scope', config.scope)
  return url.toString()
}

interface RawToken {
  access_token?: string
  refresh_token?: string
  expires_in?: number
  token_type?: string
  error?: string
  error_description?: string
}

async function postToken(config: OAuthConfig, params: Record<string, string>, fetchImpl: typeof fetch, now: number): Promise<Token> {
  const body = new URLSearchParams({ client_id: config.clientId, ...params })
  if (config.clientSecret) body.set('client_secret', config.clientSecret)
  const response = await fetchImpl(config.tokenUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json', 'User-Agent': AppUserAgent },
    body,
    signal: AbortSignal.timeout(15_000),
  })
  const text = await response.text()
  let raw: RawToken = {}
  try {
    raw = JSON.parse(text) as RawToken
  } catch {
    // 아래에서 원문을 보여 준다
  }
  if (!response.ok || !raw.access_token) {
    const challenged = /Just a moment|cf-chl|challenge-platform/.test(text)
    const reason = raw.error
      ? `${raw.error}${raw.error_description ? ` (${raw.error_description})` : ''}`
      : challenged
        ? `Cloudflare 봇 확인에 막혔습니다 (Ray ${/cRay: '([^']+)'/.exec(text)?.[1] ?? '?'}). solved.ac에 문의가 필요합니다`
        : text.replace(/\s+/g, ' ').slice(0, 200)
    throw new Error(`토큰을 받지 못했습니다 : HTTP ${response.status} ${reason}`)
  }
  return {
    accessToken: raw.access_token,
    refreshToken: raw.refresh_token,
    expiresAt: raw.expires_in ? now + raw.expires_in * 1000 : undefined,
    tokenType: raw.token_type ?? 'Bearer',
  }
}

export function exchangeCode(config: OAuthConfig, code: string, verifier: string, fetchImpl: typeof fetch = fetch, now = Date.now()): Promise<Token> {
  return postToken(config, { grant_type: 'authorization_code', code, redirect_uri: config.redirectUri, code_verifier: verifier }, fetchImpl, now)
}

export async function refreshToken(config: OAuthConfig, token: Token, fetchImpl: typeof fetch = fetch, now = Date.now()): Promise<Token> {
  if (!token.refreshToken) throw new Error('갱신 토큰이 없어 다시 로그인해야 합니다')
  const next = await postToken(config, { grant_type: 'refresh_token', refresh_token: token.refreshToken }, fetchImpl, now)
  return { ...next, refreshToken: next.refreshToken ?? token.refreshToken }
}

// 만료 1분 전부터는 갱신 대상
export function needsRefresh(token: Token, now = Date.now()): boolean {
  return token.expiresAt !== undefined && token.expiresAt - now < 60_000
}

export interface CallbackResult {
  code: string
}

// 리디렉션 URI (http://127.0.0.1:<port>/<path>) 에서 한 번만 받고 닫는다
export function waitForCallback(redirectUri: string, state: string, timeoutMs = 300_000): { result: Promise<CallbackResult>, close: () => void } {
  const url = new URL(redirectUri)
  let server: Server | undefined
  let timer: NodeJS.Timeout | undefined
  const close = () => {
    if (timer) clearTimeout(timer)
    server?.close()
  }
  const result = new Promise<CallbackResult>((resolve, reject) => {
    server = createServer((req, res) => {
      const got = new URL(req.url ?? '/', `${url.protocol}//${url.host}`)
      if (got.pathname !== url.pathname) {
        res.writeHead(404).end()
        return
      }
      const page = (title: string, text: string) => {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
        res.end(`<!DOCTYPE html><html lang="ko"><meta charset="utf-8"><title>${title}</title><body style="background:#1a1a1a;color:#e0e0e0;font-family:sans-serif;padding:48px"><h1>${title}</h1><p>${text}</p></body></html>`)
      }
      const error = got.searchParams.get('error')
      if (error) {
        page('로그인하지 못했습니다', `solved.ac가 거절했습니다 : ${error.replace(/[<>&"]/g, '')}`)
        close()
        reject(new Error(`solved.ac가 거절했습니다 : ${error} ${got.searchParams.get('error_description') ?? ''}`.trim()))
        return
      }
      if (got.searchParams.get('state') !== state) {
        page('로그인하지 못했습니다', '요청이 맞지 않습니다 (state). VS Code에서 다시 시도하세요.')
        return
      }
      const code = got.searchParams.get('code')
      if (!code) {
        page('로그인하지 못했습니다', '인가 코드가 없습니다.')
        return
      }
      page('solved.ac 로그인 완료', '이 창을 닫고 VS Code로 돌아가세요.')
      close()
      resolve({ code })
    })
    server.on('error', (err) => reject(new Error(`리디렉션을 받을 포트를 열지 못했습니다 (${url.host}) : ${err.message}`)))
    server.listen(Number(url.port || 80), url.hostname)
    timer = setTimeout(() => {
      close()
      reject(new Error('5분 안에 로그인이 끝나지 않았습니다'))
    }, timeoutMs)
  })
  return { result, close }
}
