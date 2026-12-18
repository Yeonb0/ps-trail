import type { JudgeId } from '../core/problemRef'

export interface Sample {
  input: string
  output: string
  // 예제 설명 HTML (BOJ sample_explain_N)
  explainHtml?: string
}

export interface ProblemSection {
  title: string
  html: string
}

export interface Problem {
  judge: JudgeId
  id: string
  title: string
  timeLimitMs: number
  memoryLimitMb: number
  isSpecialJudge: boolean
  Sections: ProblemSection[]
  Samples: Sample[]
  url: string
  fetchedAt: string
}

export interface Judge {
  id: JudgeId
  prefix: string
  fetchProblem(id: string): Promise<Problem>
  problemUrl(id: string): string
}

export class ParseError extends Error {
  constructor(public readonly judge: JudgeId, public readonly Missing: string[]) {
    super(`${judge} 문제 페이지에서 찾지 못한 항목 : ${Missing.join(', ')} (페이지 구조가 바뀌었을 수 있습니다)`)
    this.name = 'ParseError'
  }
}
