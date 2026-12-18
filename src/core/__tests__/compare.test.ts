import { describe, expect, it } from 'vitest'
import { compareOutput } from '../compare'

describe('compareOutput', () => {
  it('완전히 같으면 같음', () => {
    expect(compareOutput('3\n', '3\n')).toEqual({ ok: true })
  })

  it('줄 끝 공백과 끝 줄바꿈은 무시', () => {
    expect(compareOutput('1 2 \n', '1 2')).toEqual({ ok: true })
    expect(compareOutput('1\n2\n\n\n', '1\n2')).toEqual({ ok: true })
    expect(compareOutput('1\t\n2', '1\n2')).toEqual({ ok: true })
  })

  it('CRLF는 LF와 같음', () => {
    expect(compareOutput('1\r\n2\r\n', '1\n2\n')).toEqual({ ok: true })
  })

  it('가운데 공백은 그대로 비교', () => {
    expect(compareOutput('1  2', '1 2')).toEqual({ ok: false, firstDiffLine: 1 })
  })

  it('앞쪽 공백도 그대로 비교', () => {
    expect(compareOutput(' 1', '1')).toEqual({ ok: false, firstDiffLine: 1 })
  })

  it('첫 번째 다른 줄 번호 (1부터)', () => {
    expect(compareOutput('a\nb\nX\n', 'a\nb\nc\n')).toEqual({ ok: false, firstDiffLine: 3 })
  })

  it('줄 수가 다르면 짧은 쪽 다음 줄', () => {
    expect(compareOutput('a\nb', 'a\nb\nc')).toEqual({ ok: false, firstDiffLine: 3 })
    expect(compareOutput('a\nb\nc', 'a')).toEqual({ ok: false, firstDiffLine: 2 })
  })

  it('빈 출력과 빈 기대값은 같음', () => {
    expect(compareOutput('', '\n')).toEqual({ ok: true })
  })

  it('가운데 빈 줄은 의미 있음', () => {
    expect(compareOutput('a\n\nb', 'a\nb')).toEqual({ ok: false, firstDiffLine: 2 })
  })
})
