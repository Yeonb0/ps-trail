import type { CompileError, RunResult } from '../languages/runner'
import { compareOutput } from './compare'

// ac 맞음, wa 틀림, tle 시간 초과, re 런타임 에러, ce 컴파일 에러, check 스페셜 저지라 눈으로 확인
export type SampleStatus = 'ac' | 'wa' | 'tle' | 're' | 'ce' | 'check'

export interface SampleVerdict {
  status: SampleStatus
  stdout: string
  stderr: string
  timeMs?: number
  exitCode?: number | null
  firstDiffLine?: number
}

export function judgeSample(result: RunResult | CompileError, expected: string, isSpecialJudge: boolean): SampleVerdict {
  if (result.kind === 'compile-error') return { status: 'ce', stdout: '', stderr: result.message }

  const base = { stdout: result.stdout, stderr: result.stderr, timeMs: result.timeMs, exitCode: result.exitCode }
  if (result.kind === 'timeout') return { status: 'tle', ...base }
  if (result.kind === 'runtime-error') return { status: 're', ...base }
  if (isSpecialJudge) return { status: 'check', ...base }

  const compared = compareOutput(result.stdout, expected)
  return compared.ok ? { status: 'ac', ...base } : { status: 'wa', ...base, firstDiffLine: compared.firstDiffLine }
}

const MinTimeLimitMs = 200

export function sampleTimeLimit(problemMs: number, timeFactor: number, multiplier: number): number {
  return Math.max(MinTimeLimitMs, Math.round(problemMs * timeFactor * multiplier))
}

// 파서가 끝 줄바꿈을 지웠으므로 실행할 때 하나 돌려놓는다
export function withTrailingNewline(input: string): string {
  return input === '' || input.endsWith('\n') ? input : `${input}\n`
}
