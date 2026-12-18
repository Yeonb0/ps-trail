import * as cheerio from 'cheerio/slim'
import { ParseError, type Judge, type Problem, type ProblemSection, type Sample } from './types'

export const BojOrigin = 'https://www.acmicpc.net'
const UserAgent = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'

export function bojProblemUrl(id: string): string {
  return `${BojOrigin}/problem/${id}`
}

// "2 초", "0.5 초 (추가 시간 없음)" → ms
export function parseSeconds(text: string): number | null {
  const match = /(\d+(?:\.\d+)?)\s*초/.exec(text)
  return match ? Math.round(Number(match[1]) * 1000) : null
}

// "128 MB", "512 MB (하단 참고)" → MB
export function parseMegabytes(text: string): number | null {
  const match = /(\d+(?:\.\d+)?)\s*MB/i.exec(text)
  return match ? Number(match[1]) : null
}

// 앞쪽 공백은 의미가 있을 수 있으므로 그대로 두고, 끝 줄바꿈 하나만 정리
export function normalizeSample(text: string): string {
  return text.replace(/\r\n?/g, '\n').replace(/\n$/, '')
}

export type ParsedBojProblem = Omit<Problem, 'judge' | 'id' | 'url' | 'fetchedAt'>

export function parseBojHtml(html: string): ParsedBojProblem {
  // utf8 : 한글을 &#x...; 로 바꾸지 않고 &lt; &amp; 같은 특수 문자만 이스케이프
  // 런타임에서는 dom-serializer 옵션으로 넘어가지만 CheerioOptions 타입에는 빠져 있음
  const $ = cheerio.load(html, { encodeEntities: 'utf8' } as cheerio.CheerioOptions)
  const Missing: string[] = []

  const title = $('#problem_title').first().text().trim()
  if (!title) Missing.push('제목 (#problem_title)')

  const Cells = $('#problem-info tbody tr').first().find('td')
  const timeLimitMs = parseSeconds(Cells.eq(0).text())
  const memoryLimitMb = parseMegabytes(Cells.eq(1).text())
  if (timeLimitMs === null) Missing.push('시간 제한 (#problem-info td:0)')
  if (memoryLimitMb === null) Missing.push('메모리 제한 (#problem-info td:1)')

  const Sections: ProblemSection[] = []
  const Explains = new Map<number, string>()
  $('.problem-section').each((_, el) => {
    const section = $(el)
    const text = section.find('.problem-text').first()
    const explain = /^sample_explain_(\d+)$/.exec(section.attr('id') ?? '')
    if (explain) {
      absolutizeImages($, text)
      const body = (text.html() ?? '').trim()
      if (body) Explains.set(Number(explain[1]), body)
      return
    }
    if (text.length === 0) return
    absolutizeImages($, text)
    const body = (text.html() ?? '').trim()
    if (!body) return
    Sections.push({ title: section.find('.headline h2').first().text().trim(), html: body })
  })
  if (Sections.length === 0) Missing.push('본문 (.problem-section .problem-text)')

  const Inputs = new Map<number, string>()
  const Outputs = new Map<number, string>()
  $('section[id^="sampleinput"]').each((_, el) => {
    const n = Number($(el).attr('id')!.replace('sampleinput', ''))
    Inputs.set(n, normalizeSample($(el).find('pre.sampledata').first().text()))
  })
  $('section[id^="sampleoutput"]').each((_, el) => {
    const n = Number($(el).attr('id')!.replace('sampleoutput', ''))
    Outputs.set(n, normalizeSample($(el).find('pre.sampledata').first().text()))
  })
  const Samples: Sample[] = [...Inputs.keys()]
    .filter((n) => Outputs.has(n))
    .sort((a, b) => a - b)
    .map((n) => {
      const sample: Sample = { input: Inputs.get(n)!, output: Outputs.get(n)! }
      if (Explains.has(n)) sample.explainHtml = Explains.get(n)
      return sample
    })

  const isSpecialJudge = $('.problem-label-spj').length > 0
    || $('.problem-label').toArray().some((el) => $(el).text().includes('스페셜 저지'))

  if (Missing.length > 0) throw new ParseError('boj', Missing)

  return {
    title,
    timeLimitMs: timeLimitMs!,
    memoryLimitMb: memoryLimitMb!,
    isSpecialJudge,
    Sections,
    Samples,
  }
}

function absolutizeImages($: cheerio.CheerioAPI, root: ReturnType<cheerio.CheerioAPI>): void {
  root.find('img[src]').each((_, img) => {
    const src = $(img).attr('src')!
    try {
      $(img).attr('src', new URL(src, `${BojOrigin}/`).href)
    } catch {
      $(img).remove()
    }
  })
}

export async function fetchBojHtml(id: string, fetchImpl: typeof fetch = fetch): Promise<string> {
  const response = await fetchImpl(bojProblemUrl(id), {
    signal: AbortSignal.timeout(15_000),
    headers: { 'User-Agent': UserAgent, 'Accept-Language': 'ko-KR,ko;q=0.9' },
  })
  if (response.status !== 200) throw new Error(`BOJ ${id} 요청 실패 : HTTP ${response.status}`)
  return response.text()
}

export const Boj: Judge = {
  id: 'boj',
  prefix: 'B',
  problemUrl: bojProblemUrl,
  async fetchProblem(id: string): Promise<Problem> {
    const parsed = parseBojHtml(await fetchBojHtml(id))
    return { ...parsed, judge: 'boj', id, url: bojProblemUrl(id), fetchedAt: new Date().toISOString() }
  },
}
