import { existsSync, readFileSync } from 'node:fs'
import * as path from 'node:path'
import { describe, expect, it } from 'vitest'
import { fetchBojHtml, normalizeSample, parseBojHtml, parseMegabytes, parseSeconds } from '../boj'
import { ParseError } from '../types'

const FixtureDir = path.join(__dirname, '..', '__fixtures__', 'boj')
const fixturePath = (name: string) => path.join(FixtureDir, name)
const fixture = (name: string) => readFileSync(fixturePath(name), 'utf8')

describe('제한 해석', () => {
  it('초 → ms', () => {
    expect(parseSeconds('2 초 ')).toBe(2000)
    expect(parseSeconds('0.5 초 (추가 시간 없음)')).toBe(500)
    expect(parseSeconds('없음')).toBeNull()
  })

  it('MB', () => {
    expect(parseMegabytes('128 MB')).toBe(128)
    expect(parseMegabytes('512 MB (하단 참고)')).toBe(512)
    expect(parseMegabytes('')).toBeNull()
  })
})

describe('normalizeSample', () => {
  it('끝 줄바꿈 하나만 지우고 앞쪽 공백은 유지', () => {
    expect(normalizeSample('  a\n b\n')).toBe('  a\n b')
    expect(normalizeSample('a\n\n')).toBe('a\n')
    expect(normalizeSample('a\r\nb\r\n')).toBe('a\nb')
  })
})

describe('parseBojHtml : 옛 구조 (합성 픽스처)', () => {
  const problem = parseBojHtml(fixture('synthetic-old-layout.html'))

  it('제목 · 제한', () => {
    expect(problem.title).toBe('합성 문제')
    expect(problem.timeLimitMs).toBe(500)
    expect(problem.memoryLimitMb).toBe(512)
  })

  it('본문 섹션을 순서대로, 빈 섹션은 뺌', () => {
    expect(problem.Sections.map((s) => s.title)).toEqual(['문제', '입력', '출력'])
  })

  it('이미지는 BOJ 절대 주소', () => {
    expect(problem.Sections[0].html).toContain('src="https://www.acmicpc.net/upload/images/a.png"')
    expect(problem.Sections[0].html).toContain('src="https://upload.acmicpc.net/b.png"')
  })

  it('예제를 번호순으로 짝짓고 앞쪽 공백 유지', () => {
    expect(problem.Samples).toEqual([
      { input: '1 2', output: '3' },
      { input: '  ..#\n .#.\n#..', output: 'ok' },
    ])
  })

  it('스페셜 저지 표시', () => {
    expect(problem.isSpecialJudge).toBe(true)
  })
})

describe('parseBojHtml : 구조가 다를 때', () => {
  it('빈 항목을 담은 오류', () => {
    try {
      parseBojHtml('<html><body><h1>다른 페이지</h1></body></html>')
      expect.unreachable()
    } catch (err) {
      expect(err).toBeInstanceOf(ParseError)
      const missing = (err as ParseError).Missing.join(' ')
      expect(missing).toMatch(/제목/)
      expect(missing).toMatch(/시간 제한/)
      expect(missing).toMatch(/본문/)
    }
  })
})

// 실제 페이지 픽스처 : scripts/fetch-fixture.mjs 로 받은 파일이 있을 때만 돈다
describe.runIf(existsSync(fixturePath('1000.html')))('실제 BOJ 1000', () => {
  it('A+B, 예제 1개, 스페셜 저지 아님', () => {
    const problem = parseBojHtml(fixture('1000.html'))
    expect(problem.title).toBe('A+B')
    expect(problem.timeLimitMs).toBeGreaterThan(0)
    expect(problem.memoryLimitMb).toBeGreaterThan(0)
    expect(problem.Sections.map((s) => s.title)).toEqual(expect.arrayContaining(['문제', '입력', '출력']))
    expect(problem.Samples).toEqual([{ input: '1 2', output: '3' }])
    expect(problem.isSpecialJudge).toBe(false)
  })

  it('본문 HTML의 한글은 엔티티로 바꾸지 않음', () => {
    const html = parseBojHtml(fixture('1000.html')).Sections[0].html
    expect(html).toMatch(/[가-힣]/)
    expect(html).not.toMatch(/&#x[0-9a-f]+;/i)
  })
})

describe.runIf(existsSync(fixturePath('1260.html')))('실제 BOJ 1260', () => {
  it('예제 여러 개', () => {
    const problem = parseBojHtml(fixture('1260.html'))
    expect(problem.title).toBe('DFS와 BFS')
    expect(problem.Samples.length).toBe(3)
    expect(problem.Samples[0]).toEqual({ input: '4 5 1\n1 2\n1 3\n1 4\n2 4\n3 4', output: '1 2 4 3\n1 2 3 4' })
    expect(problem.Samples.every((s) => s.input.length > 0 && s.output.length > 0)).toBe(true)
  })
})

describe.runIf(existsSync(fixturePath('1008.html')))('실제 BOJ 1008', () => {
  it('스페셜 저지', () => {
    expect(parseBojHtml(fixture('1008.html')).isSpecialJudge).toBe(true)
  })

  it('예제 설명은 본문이 아니라 해당 예제에 붙음', () => {
    const problem = parseBojHtml(fixture('1008.html'))
    expect(problem.Sections.every((s) => s.title !== '')).toBe(true)
    expect(problem.Samples[0].explainHtml).toMatch(/오차/)
    expect(problem.Samples[1].explainHtml).toBeUndefined()
  })
})

describe.runIf(existsSync(fixturePath('leading-space.json')))('실제 BOJ 앞쪽 공백 예제', () => {
  it('첫 예제 입력이 공백으로 시작', () => {
    const { id } = JSON.parse(fixture('leading-space.json')) as { id: string }
    const problem = parseBojHtml(fixture(`${id}.html`))
    expect(problem.Samples[0].input).toMatch(/^ /)
  })
})

describe('fetchBojHtml', () => {
  it('200이 아니면 오류', async () => {
    const fake = (async () => new Response('', { status: 403 })) as typeof fetch
    await expect(fetchBojHtml('1000', fake)).rejects.toThrow(/403/)
  })

  it('브라우저 User-Agent를 보냄', async () => {
    let agent = ''
    const fake = (async (_url: unknown, init?: RequestInit) => {
      agent = new Headers(init?.headers).get('User-Agent') ?? ''
      return new Response('<html></html>', { status: 200 })
    }) as typeof fetch
    await fetchBojHtml('1000', fake)
    expect(agent).toMatch(/Mozilla/)
  })
})
