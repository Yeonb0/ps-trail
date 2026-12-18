import type { Problem } from '../judges/types'
import type { Hint, HintStage, Submission } from '../trail/types'

export interface HintContext {
  problem: Problem
  code: string
  langName: string
  verdict: Submission
  // 같은 문제의 이전 판정 (오래된 것부터)
  PreviousVerdicts: Submission[]
  // 이번 제출에 대해 이미 연 힌트
  PreviousHints: Hint[]
  stage: HintStage
}

export interface Prompt {
  system: string
  user: string
}

export function htmlToText(html: string): string {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr|h\d)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

const StageGuide: Record<HintStage, string> = {
  1: '① 방향 : 어떤 종류의 실수인지 한두 문장으로만 말한다. 줄 번호, 고친 코드, 반례는 말하지 않는다. 예 : "입력 범위와 자료형을 다시 비교해 보세요."',
  2: '② 위치 : 문제가 있을 것 같은 줄 범위 하나와 그 이유를 두세 문장으로 말한다. 어떻게 고치는지는 말하지 않는다. lines에 [시작 줄, 끝 줄] (1부터) 을 넣는다.',
  3: '③ 반례 : 이 코드가 틀리는 작은 입력 하나와 올바른 출력을 준다. 왜 틀리는지는 한 문장만. input과 expected를 채운다. 입력은 문제의 입력 형식을 정확히 지킨다.',
}

export function buildHintPrompt(ctx: HintContext): Prompt {
  const { problem, verdict } = ctx
  const system = [
    '너는 알고리즘 문제 풀이를 돕는 조교다. 학생이 스스로 고칠 수 있도록 한 번에 한 단계만 짚어 준다.',
    '절대로 정답 코드나 고친 코드를 쓰지 않는다. 코드는 한 줄짜리 식이나 이름을 인용할 때만, 3줄 이하로 쓴다.',
    '한국어 존댓말로 쓴다.',
    '응답은 JSON 하나만 쓴다 : {"text": string, "lines"?: [number, number], "input"?: string, "expected"?: string}',
  ].join('\n')

  const Sections = problem.Sections.map((s) => `## ${s.title}\n${htmlToText(s.html)}`).join('\n\n')
  const Samples = problem.Samples.map((s, i) => `예제 ${i + 1} 입력\n${s.input}\n예제 ${i + 1} 출력\n${s.output}`).join('\n\n')
  const History = ctx.PreviousVerdicts.length === 0
    ? '없음'
    : ctx.PreviousVerdicts.map((v) => `- ${v.resultText}${v.progress !== undefined ? ` (${v.progress}%)` : ''}`).join('\n')
  const Opened = ctx.PreviousHints.length === 0
    ? '없음'
    : ctx.PreviousHints.map((h) => `- ${h.stage}단계 : ${h.text}${h.lines ? ` (줄 ${h.lines[0]} ~ ${h.lines[1]})` : ''}`).join('\n')
  const Numbered = ctx.code.split(/\r?\n/).map((line, i) => `${String(i + 1).padStart(4)} | ${line}`).join('\n')

  const user = [
    `# 문제 : BOJ ${problem.id} ${problem.title}`,
    `시간 제한 ${problem.timeLimitMs / 1000}초, 메모리 제한 ${problem.memoryLimitMb} MB${problem.isSpecialJudge ? ', 스페셜 저지' : ''}`,
    Sections,
    Samples,
    `# 제출 결과 : ${verdict.resultText}${verdict.progress !== undefined ? ` (${verdict.progress}%에서)` : ''}`,
    `# 같은 문제의 이전 판정\n${History}`,
    `# 이번 제출에 이미 준 힌트\n${Opened}`,
    `# 제출한 코드 (${ctx.langName}, 줄 번호 포함)\n${Numbered}`,
    `# 이번에 줄 힌트\n${StageGuide[ctx.stage]}`,
  ].join('\n\n')

  return { system, user }
}
