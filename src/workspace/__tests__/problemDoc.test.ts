import { describe, expect, it } from 'vitest'
import type { Problem } from '../../judges/types'
import { buildProblemDoc, extractMemo, replaceLog, replaceMemo } from '../problemDoc'

const problem: Problem = {
  judge: 'boj', id: '1008', title: 'A/B', timeLimitMs: 2000, memoryLimitMb: 128, isSpecialJudge: true,
  Sections: [{ title: '문제', html: '<p>두 정수 A와 B</p>' }, { title: '입력', html: '<p>첫째 줄</p>' }],
  Samples: [{ input: '1 3', output: '0.33333333333333333333333333333333', explainHtml: '<p>오차 허용</p>' }, { input: '```', output: 'x' }],
  url: 'https://www.acmicpc.net/problem/1008', fetchedAt: '',
}

describe('buildProblemDoc', () => {
  const doc = buildProblemDoc(problem, { tierLabel: 'Bronze IV', Tags: ['수학', '사칙연산'] })

  it('제목 · 링크 · 제한 · 분류', () => {
    expect(doc).toMatch(/^# \[Bronze IV \/ 1008\] A\/B\n\n- 문제 : https:\/\/www.acmicpc.net\/problem\/1008\n- 제한 : 2초 · 128 MB · 스페셜 저지\n- 분류 : 수학, 사칙연산\n/)
  })

  it('문제 본문과 예제, 예제 설명', () => {
    expect(doc).toContain('### 문제\n\n<p>두 정수 A와 B</p>')
    expect(doc).toContain('### 예제 입력 1\n\n```\n1 3\n```')
    expect(doc).toContain('<p>오차 허용</p>')
  })

  it('예제에 ``` 가 있어도 울타리가 깨지지 않음', () => {
    expect(doc).toContain('````\n```\n````')
  })

  it('티어를 모르면 Unrated', () => {
    expect(buildProblemDoc(problem)).toMatch(/^# \[Unrated \/ 1008\]/)
  })

  it('처음 메모는 비어 있음', () => {
    expect(extractMemo(doc)).toBe('')
  })
})

describe('메모 · 시행착오 고치기', () => {
  const doc = buildProblemDoc(problem, {}, '처음 생각')

  it('메모만 바꾸고 나머지는 그대로', () => {
    const next = replaceMemo(doc, '# 생각\n나눗셈은 double')
    expect(extractMemo(next)).toBe('# 생각\n나눗셈은 double')
    expect(next.replace(/<!-- ps-trail:memo -->[\s\S]*<!-- \/ps-trail:memo -->/, '')).toBe(doc.replace(/<!-- ps-trail:memo -->[\s\S]*<!-- \/ps-trail:memo -->/, ''))
  })

  it('시행착오 바꾸기', () => {
    const next = replaceLog(doc, '1. 틀렸습니다')
    expect(next).toContain('1. 틀렸습니다\n<!-- /ps-trail:log -->')
    expect(next).not.toContain('아직 제출하지 않았습니다')
    expect(replaceLog(next, '2. 맞았습니다')).not.toContain('1. 틀렸습니다')
  })

  it('CRLF 파일도 읽음', () => {
    expect(extractMemo(doc.replace(/\n/g, '\r\n'))).toBe('처음 생각')
  })

  it('표시가 지워졌으면 끝에 다시 붙임', () => {
    const broken = '# 내 노트\n\n자유롭게 썼다\n'
    expect(extractMemo(broken)).toBeUndefined()
    const fixed = replaceMemo(broken, 'm')
    expect(fixed).toMatch(/^# 내 노트\n\n자유롭게 썼다\n\n## 💭 풀이\n\n<!-- ps-trail:memo -->\nm\n<!-- \/ps-trail:memo -->\n$/)
    expect(extractMemo(fixed)).toBe('m')
  })
})
