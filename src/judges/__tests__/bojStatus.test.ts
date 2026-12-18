import { readFileSync } from 'node:fs'
import * as path from 'node:path'
import { describe, expect, it } from 'vitest'
import { bojStatusUrl, bojSubmitUrl, parseBojStatusHtml } from '../bojStatus'
import { ParseError } from '../types'

const fixture = (name: string) => readFileSync(path.join(__dirname, '..', '__fixtures__', 'boj', name), 'utf8')

// 실제 행 하나를 다른 판정으로 바꾼 표 (실제 픽스처에는 AC만 있음)
function withResult(color: string, text: string): string {
  return fixture('status-1000.html')
    .replace('result-text result-ac " data-color="ac">맞았습니다!!', `result-text result-${color} " data-color="${color}">${text}`)
}

describe('parseBojStatusHtml : 실제 페이지', () => {
  const List = parseBojStatusHtml(fixture('status-user.html'))

  it('행마다 번호 · 문제 · 판정 · 메모리 · 시간 · 언어 · 제출 시각', () => {
    expect(List).toHaveLength(3)
    expect(List[0]).toEqual({
      id: '104101534',
      problemId: '1000',
      result: 'ac',
      resultText: '맞았습니다!!',
      language: 'Java 11',
      submittedAt: new Date(1773930374 * 1000).toISOString(),
      memoryKb: 14248,
      timeMs: 108,
    })
    expect(List.map((s) => s.language)).toEqual(['Java 11', 'PyPy3', 'C++17'])
  })

  it('문제 번호로 거른 페이지', () => {
    expect(parseBojStatusHtml(fixture('status-1000.html')).every((s) => s.problemId === '1000')).toBe(true)
  })
})

describe('parseBojStatusHtml : 판정 종류', () => {
  it.each([
    ['wa', '틀렸습니다', 'wa'],
    ['tle', '시간 초과', 'tle'],
    ['mle', '메모리 초과', 'mle'],
    ['rte', '런타임 에러 (OutOfBounds)', 're'],
    ['ce', '컴파일 에러', 'ce'],
    ['wait', '기다리는 중', 'waiting'],
    ['compile', '채점 준비 중', 'judging'],
  ])('%s → %s', (color, text, result) => {
    expect(parseBojStatusHtml(withResult(color, text))[0]).toMatchObject({ result, resultText: text })
  })

  it('채점 중 진행률', () => {
    expect(parseBojStatusHtml(withResult('judging', '채점 중 (45%)'))[0]).toMatchObject({ result: 'judging', progress: 45 })
  })

  it('틀렸습니다에 붙은 진행률도 읽음', () => {
    expect(parseBojStatusHtml(withResult('wa', '틀렸습니다 (37%)'))[0]).toMatchObject({ result: 'wa', progress: 37 })
  })
})

describe('구조가 다를 때', () => {
  it('표가 없으면 오류', () => {
    expect(() => parseBojStatusHtml('<html></html>')).toThrow(ParseError)
  })
})

describe('URL', () => {
  it('제출 현황과 제출 페이지', () => {
    expect(bojStatusUrl('solved_class', '1000')).toBe('https://www.acmicpc.net/status?problem_id=1000&user_id=solved_class&language_id=-1&result_id=-1')
    expect(bojSubmitUrl('1000')).toBe('https://www.acmicpc.net/submit/1000')
  })
})
