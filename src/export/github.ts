// GitHub REST로 브랜치 → 파일 커밋 → PR. 토큰은 VS Code GitHub 로그인 (vscode.authentication) 에서 받는다

export interface PrRequest {
  token: string
  owner: string
  repo: string
  base: string
  branch: string
  path: string
  content: string
  message: string
  title: string
  body: string
}

export interface PrResult {
  url: string
  number: number
}

export async function createFilePr(request: PrRequest, fetchImpl: typeof fetch = fetch): Promise<PrResult> {
  const api = `https://api.github.com/repos/${request.owner}/${request.repo}`
  const call = async <T>(method: string, url: string, body?: unknown): Promise<T> => {
    const response = await fetchImpl(url, {
      method,
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${request.token}`,
        'X-GitHub-Api-Version': '2022-11-28',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    })
    if (!response.ok) {
      const detail = await response.text().catch(() => '')
      throw new Error(`GitHub ${method} ${url.replace(api, '')} 실패 : HTTP ${response.status} ${detail.slice(0, 200)}`)
    }
    return response.json() as Promise<T>
  }

  const ref = await call<{ object: { sha: string } }>('GET', `${api}/git/ref/heads/${encodeURIComponent(request.base)}`)
  await call('POST', `${api}/git/refs`, { ref: `refs/heads/${request.branch}`, sha: ref.object.sha })
  await call('PUT', `${api}/contents/${request.path.split('/').map(encodeURIComponent).join('/')}`, {
    message: request.message,
    content: Buffer.from(request.content, 'utf8').toString('base64'),
    branch: request.branch,
  })
  const pr = await call<{ html_url: string, number: number }>('POST', `${api}/pulls`, {
    title: request.title,
    head: request.branch,
    base: request.base,
    body: request.body,
  })
  return { url: pr.html_url, number: pr.number }
}

// 같은 문제를 여러 번 올려도 겹치지 않는 브랜치 이름
export function draftBranch(problemId: string, now: Date): string {
  const stamp = now.toISOString().replace(/[-:T]/g, '').slice(0, 14)
  return `ps-trail/boj-${problemId}-${stamp}`
}
