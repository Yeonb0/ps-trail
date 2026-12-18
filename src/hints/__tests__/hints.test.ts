import { describe, expect, it, vi } from 'vitest'
import type { Problem } from '../../judges/types'
import type { Submission } from '../../trail/types'
import { anthropicProvider } from '../anthropic'
import { findCodeBlocks, hasLongCodeBlock, stripLongCodeBlocks } from '../filter'
import { buildHintPrompt, htmlToText, type HintContext } from '../prompt'
import { extractJson, parseHint, requestHint, type HintProvider } from '../service'

const fence = (n: number) => '```cpp\n' + Array.from({ length: n }, (_, i) => `line${i}`).join('\n') + '\n```'

describe('코드 블록 검사', () => {
  it('줄 수 세기', () => {
    expect(findCodeBlocks(`앞\n${fence(2)}\n뒤\n${fence(5)}`).map((b) => b.lines)).toEqual([2, 5])
  })

  it('3줄까지는 허용, 4줄부터 막음', () => {
    expect(hasLongCodeBlock(fence(3))).toBe(false)
    expect(hasLongCodeBlock(fence(4))).toBe(true)
    expect(hasLongCodeBlock('~~~\na\nb\nc\nd\n~~~')).toBe(true)
  })

  it('닫히지 않은 블록도 막음', () => {
    expect(hasLongCodeBlock('설명\n```\na\nb\nc\nd')).toBe(true)
  })

  it('긴 블록만 지움', () => {
    const out = stripLongCodeBlocks(`가\n${fence(1)}\n나\n${fence(6)}\n다`)
    expect(out).toContain('line0')
    expect(out).not.toContain('line5')
    expect(out).toContain('(코드 블록은 보여 주지 않습니다)')
    expect(out).toMatch(/다$/)
  })
})

describe('응답 해석', () => {
  it('JSON 그대로 · ```json 으로 감싼 것 · 앞뒤 말이 붙은 것', () => {
    expect(extractJson('{"text":"a"}')?.text).toBe('a')
    expect(extractJson('```json\n{"text":"b"}\n```')?.text).toBe('b')
    expect(extractJson('네, {"text":"c"} 입니다')?.text).toBe('c')
    expect(extractJson('그냥 말')).toBeUndefined()
  })

  it('단계에 맞는 필드만 받음', () => {
    expect(parseHint('{"text":"t","lines":[3,5]}', 1, 'p')).toEqual({ stage: 1, text: 't', provider: 'p' })
    expect(parseHint('{"text":"t","lines":[3,5]}', 2, 'p').lines).toEqual([3, 5])
    expect(parseHint('{"text":"t","lines":[5,3]}', 2, 'p').lines).toBeUndefined()
    expect(parseHint('{"text":"t","input":"1\\n2","expected":"3"}', 3, 'p')).toMatchObject({ input: '1\n2', expected: '3' })
  })

  it('JSON이 아니면 원문을 설명으로', () => {
    expect(parseHint('자료형을 보세요', 1, 'p').text).toBe('자료형을 보세요')
  })
})

const problem: Problem = {
  judge: 'boj', id: '1000', title: 'A+B', timeLimitMs: 2000, memoryLimitMb: 128, isSpecialJudge: false,
  Sections: [{ title: '문제', html: '<p>두 정수 A와 B를 입력받은 다음, A+B를 출력하는 &lt;프로그램&gt;</p>' }],
  Samples: [{ input: '1 2', output: '3' }], url: '', fetchedAt: '',
}
const verdict: Submission = { id: '9', problemId: '1000', result: 'wa', resultText: '틀렸습니다', progress: 37, language: 'C++17', submittedAt: '' }
const ctx = (stage: 1 | 2 | 3): HintContext => ({
  problem, code: 'int main() {\n  int a;\n}', langName: 'C++17', verdict, stage,
  PreviousVerdicts: [{ ...verdict, id: '8', resultText: '시간 초과' }],
  PreviousHints: stage > 1 ? [{ stage: 1, text: '자료형을 보세요', provider: 'p' }] : [],
})

describe('프롬프트', () => {
  it('HTML을 글로', () => {
    expect(htmlToText('<p>a &lt;b&gt;</p><p>c</p>')).toBe('a <b>\nc')
  })

  it('문제 · 판정 · 진행률 · 이전 힌트 · 줄 번호 코드 · 단계 지시', () => {
    const { system, user } = buildHintPrompt(ctx(2))
    expect(system).toMatch(/정답 코드/)
    expect(user).toContain('BOJ 1000 A+B')
    expect(user).toContain('A+B를 출력하는 <프로그램>')
    expect(user).toContain('틀렸습니다 (37%에서)')
    expect(user).toContain('- 시간 초과')
    expect(user).toContain('1단계 : 자료형을 보세요')
    expect(user).toContain('   2 |   int a;')
    expect(user).toContain('② 위치')
  })
})

describe('requestHint', () => {
  const provider = (Replies: string[]): HintProvider & { calls: number } => {
    const p = { id: 'fake', calls: 0, async complete() { p.calls++; return Replies.shift() ?? '' } }
    return p
  }

  it('코드가 없으면 한 번에', async () => {
    const p = provider(['{"text":"범위를 보세요"}'])
    expect(await requestHint(p, ctx(1))).toEqual({ stage: 1, text: '범위를 보세요', provider: 'fake' })
    expect(p.calls).toBe(1)
  })

  it('긴 코드가 있으면 한 번 다시 요청', async () => {
    const p = provider([JSON.stringify({ text: `이렇게 고치세요\n${fence(8)}` }), '{"text":"long long을 생각해 보세요"}'])
    const hint = await requestHint(p, ctx(1))
    expect(p.calls).toBe(2)
    expect(hint.text).toBe('long long을 생각해 보세요')
    expect(hint.stripped).toBeUndefined()
  })

  it('두 번 다 코드면 지우고 표시', async () => {
    const reply = JSON.stringify({ text: `설명\n${fence(8)}` })
    const p = provider([reply, reply])
    const hint = await requestHint(p, ctx(1))
    expect(hint.stripped).toBe(true)
    expect(hint.text).not.toContain('line7')
  })

  it('반례 입력은 여러 줄이어도 막지 않음', async () => {
    const p = provider([JSON.stringify({ text: '이 입력을 보세요', input: '5\n1\n2\n3\n4\n5', expected: '15' })])
    const hint = await requestHint(p, ctx(3))
    expect(p.calls).toBe(1)
    expect(hint.input).toBe('5\n1\n2\n3\n4\n5')
  })
})

describe('anthropicProvider', () => {
  it('Messages API 형식으로 보내고 text를 이어 붙임', async () => {
    const fetchImpl = vi.fn(async (_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body))
      expect(body.system).toBe('S')
      expect(body.messages).toEqual([{ role: 'user', content: 'U' }])
      expect((init.headers as Record<string, string>)['x-api-key']).toBe('k')
      return new Response(JSON.stringify({ content: [{ type: 'text', text: '{"text":' }, { type: 'text', text: '"a"}' }] }))
    })
    const provider = anthropicProvider('k', 'm', fetchImpl as unknown as typeof fetch)
    expect(await provider.complete({ system: 'S', user: 'U' })).toBe('{"text":"a"}')
  })

  it('오류 응답', async () => {
    const provider = anthropicProvider('k', 'm', (async () => new Response('bad key', { status: 401 })) as unknown as typeof fetch)
    await expect(provider.complete({ system: 'S', user: 'U' })).rejects.toThrow(/401/)
  })
})
