import * as cheerio from 'cheerio/slim'
import type { Submission, SubmissionResult } from '../trail/types'
import { BojOrigin } from './boj'
import { ParseError } from './types'

// result-xxx 클래스 → 판정
const ResultClass: Record<string, SubmissionResult> = {
  wait: 'waiting',
  rejudge: 'waiting',
  compile: 'judging',
  judging: 'judging',
  ac: 'ac',
  pac: 'pac',
  pe: 'pe',
  wa: 'wa',
  awa: 'wa',
  tle: 'tle',
  mle: 'mle',
  ole: 'ole',
  rte: 're',
  ce: 'ce',
}

export function bojStatusUrl(handle: string, problemId: string): string {
  const query = new URLSearchParams({ problem_id: problemId, user_id: handle, language_id: '-1', result_id: '-1' })
  return `${BojOrigin}/status?${query}`
}

export function bojSubmitUrl(problemId: string): string {
  return `${BojOrigin}/submit/${problemId}`
}

// 재오픈 후 "채점 서버" 열이 생겼으므로 열 순서가 아니라 제목으로 찾는다
export function parseBojStatusHtml(html: string): Submission[] {
  const $ = cheerio.load(html)
  const table = $('#status-table')
  if (table.length === 0) throw new ParseError('boj', ['제출 현황 표 (#status-table)'])

  const Headers = table.find('thead th').toArray().map((th) => $(th).text().trim())
  const column = (label: string) => Headers.findIndex((h) => h.includes(label))
  const col = {
    id: column('제출 번호'),
    problem: column('문제'),
    result: column('결과'),
    memory: column('메모리'),
    time: column('시간'),
    language: column('언어'),
    submittedAt: column('제출한 시간'),
  }
  const Missing = Object.entries(col).filter(([, i]) => i < 0).map(([key]) => `열 ${key}`)
  if (Missing.length > 0) throw new ParseError('boj', Missing)
  // "시간" 이 "제출한 시간" 과 겹치지 않게
  col.time = Headers.findIndex((h) => h === '시간')

  return table.find('tbody tr').toArray().map((tr): Submission => {
    const Cells = $(tr).find('td')
    const cell = (i: number) => Cells.eq(i)
    const span = cell(col.result).find('.result-text').first()
    const resultText = span.text().replace(/\s+/g, ' ').trim()
    const key = (span.attr('data-color') ?? (/result-([a-z]+)/.exec(span.attr('class') ?? '')?.[1] ?? '')).trim()
    const progress = /\((\d+)%\)/.exec(resultText)?.[1]
    const timestamp = Number(cell(col.submittedAt).find('[data-timestamp]').attr('data-timestamp'))
    const memory = Number.parseInt(cell(col.memory).text(), 10)
    const time = col.time >= 0 ? Number.parseInt(cell(col.time).text(), 10) : Number.NaN
    const submission: Submission = {
      id: cell(col.id).text().trim(),
      problemId: cell(col.problem).text().trim(),
      result: ResultClass[key] ?? (resultText.includes('채점') ? 'judging' : 'other'),
      resultText,
      language: cell(col.language).text().trim(),
      submittedAt: Number.isFinite(timestamp) && timestamp > 0 ? new Date(timestamp * 1000).toISOString() : '',
    }
    if (progress !== undefined) submission.progress = Number(progress)
    if (Number.isFinite(memory)) submission.memoryKb = memory
    if (Number.isFinite(time)) submission.timeMs = time
    return submission
  })
}

export async function fetchBojSubmissions(handle: string, problemId: string, fetchImpl: typeof fetch = fetch): Promise<Submission[]> {
  const response = await fetchImpl(bojStatusUrl(handle, problemId), {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
      'Accept-Language': 'ko-KR,ko;q=0.9',
    },
  })
  if (response.status !== 200) throw new Error(`BOJ 제출 현황 요청 실패 : HTTP ${response.status}`)
  return parseBojStatusHtml(await response.text())
}
