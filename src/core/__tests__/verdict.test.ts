import { describe, expect, it } from 'vitest'
import { judgeSample, sampleTimeLimit, withTrailingNewline } from '../verdict'

const ok = (stdout: string) => ({ kind: 'ok' as const, stdout, stderr: '', timeMs: 5, exitCode: 0 })

describe('judgeSample', () => {
  it('맞으면 ac', () => {
    expect(judgeSample(ok('3\n'), '3', false)).toMatchObject({ status: 'ac', timeMs: 5 })
  })

  it('틀리면 wa와 첫 번째 다른 줄', () => {
    expect(judgeSample(ok('4\n'), '3', false)).toMatchObject({ status: 'wa', firstDiffLine: 1, stdout: '4\n' })
  })

  it('스페셜 저지는 판정하지 않음', () => {
    expect(judgeSample(ok('0.33333\n'), '0.333333333', true)).toMatchObject({ status: 'check' })
  })

  it('시간 초과 · 런타임 에러 · 컴파일 에러', () => {
    expect(judgeSample({ ...ok(''), kind: 'timeout' }, '3', false).status).toBe('tle')
    expect(judgeSample({ ...ok(''), kind: 'runtime-error', exitCode: 1, stderr: 'boom' }, '3', false))
      .toMatchObject({ status: 're', stderr: 'boom', exitCode: 1 })
    expect(judgeSample({ kind: 'compile-error', message: 'err' }, '3', false))
      .toMatchObject({ status: 'ce', stderr: 'err' })
  })

  it('스페셜 저지라도 런타임 에러는 re', () => {
    expect(judgeSample({ ...ok(''), kind: 'runtime-error', exitCode: 1 }, '3', true).status).toBe('re')
  })
})

describe('sampleTimeLimit', () => {
  it('문제 제한 × 언어 배수 × 설정 배수', () => {
    expect(sampleTimeLimit(1000, 3, 2)).toBe(6000)
    expect(sampleTimeLimit(500, 1, 2)).toBe(1000)
  })

  it('너무 짧게 잡히지 않도록 하한', () => {
    expect(sampleTimeLimit(100, 1, 0.1)).toBe(200)
  })
})

describe('withTrailingNewline', () => {
  it('입력 끝에 줄바꿈 하나를 보장', () => {
    expect(withTrailingNewline('1 2')).toBe('1 2\n')
    expect(withTrailingNewline('1 2\n')).toBe('1 2\n')
    expect(withTrailingNewline('')).toBe('')
  })
})
