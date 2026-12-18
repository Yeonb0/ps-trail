import type { Hint, HintStage } from '../trail/types'
import { hasLongCodeBlock, stripLongCodeBlocks } from './filter'
import { buildHintPrompt, type HintContext, type Prompt } from './prompt'

export interface HintProvider {
  id: string
  complete(prompt: Prompt, signal?: AbortSignal): Promise<string>
}

interface RawHint {
  text?: unknown
  lines?: unknown
  input?: unknown
  expected?: unknown
}

// 응답에서 JSON 하나를 꺼낸다. ```json 으로 감싸 오거나 앞뒤에 말이 붙어도 받는다
export function extractJson(raw: string): RawHint | undefined {
  const fenced = /```(?:json)?\s*\n([\s\S]*?)\n```/.exec(raw)
  const candidates = [fenced?.[1], raw, raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1)]
  for (const candidate of candidates) {
    if (!candidate) continue
    try {
      const value = JSON.parse(candidate.trim()) as unknown
      if (value && typeof value === 'object' && !Array.isArray(value)) return value as RawHint
    } catch {
      // 다음 후보
    }
  }
  return undefined
}

export function parseHint(raw: string, stage: HintStage, provider: string): Hint {
  const json = extractJson(raw)
  const text = typeof json?.text === 'string' ? json.text.trim() : raw.trim()
  const hint: Hint = { stage, text, provider }
  if (stage >= 2 && Array.isArray(json?.lines) && json.lines.length === 2) {
    const [a, b] = json.lines.map(Number)
    if (Number.isInteger(a) && Number.isInteger(b) && a >= 1 && b >= a) hint.lines = [a, b]
  }
  if (stage === 3) {
    if (typeof json?.input === 'string') hint.input = json.input
    if (typeof json?.expected === 'string') hint.expected = json.expected
  }
  return hint
}

// 코드 블록 검사는 설명 (text) 에만 한다. 반례 입력은 여러 줄이어도 코드가 아님
export async function requestHint(provider: HintProvider, ctx: HintContext, signal?: AbortSignal): Promise<Hint> {
  const prompt = buildHintPrompt(ctx)
  let hint = parseHint(await provider.complete(prompt, signal), ctx.stage, provider.id)
  if (!hasLongCodeBlock(hint.text)) return hint

  const retry: Prompt = {
    system: prompt.system,
    user: `${prompt.user}\n\n# 주의\n앞선 답에 코드 블록이 들어 있었습니다. 코드 없이 말로만 다시 답하세요.`,
  }
  hint = parseHint(await provider.complete(retry, signal), ctx.stage, provider.id)
  if (!hasLongCodeBlock(hint.text)) return hint
  return { ...hint, text: stripLongCodeBlocks(hint.text), stripped: true }
}
