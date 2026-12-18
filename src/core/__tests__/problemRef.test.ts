import { describe, expect, it } from 'vitest'
import { parseProblemRef, UnsupportedJudgeError } from '../problemRef'

const Boj1000 = { judge: 'boj', id: '1000' }

describe('parseProblemRef', () => {
  it('숫자만 넣으면 BOJ', () => {
    expect(parseProblemRef('1000')).toEqual(Boj1000)
    expect(parseProblemRef('  1000 ')).toEqual(Boj1000)
  })

  it('B 접두사는 대소문자 무관', () => {
    expect(parseProblemRef('B1000')).toEqual(Boj1000)
    expect(parseProblemRef('b1000')).toEqual(Boj1000)
  })

  it('작업 폴더 상대 경로', () => {
    expect(parseProblemRef('boj/1000.cpp')).toEqual(Boj1000)
  })

  it('Windows 절대 경로', () => {
    expect(parseProblemRef('C:\\ps\\boj\\1000.py')).toEqual(Boj1000)
  })

  it('POSIX 절대 경로', () => {
    expect(parseProblemRef('/home/me/ps/boj/1260.cpp')).toEqual({ judge: 'boj', id: '1260' })
  })

  it('문제 폴더 : BOJ/<티어>/<번호>/ 의 코드와 README.md', () => {
    expect(parseProblemRef('C:\\ps\\BOJ\\Bronze5\\1000\\1000.cpp')).toEqual(Boj1000)
    expect(parseProblemRef('/ps/BOJ/Bronze5/1000/README.md')).toEqual(Boj1000)
    expect(parseProblemRef('BOJ/Unrated/1000/1000.py')).toEqual(Boj1000)
    expect(parseProblemRef('/ps/BOJ/Bronze5/1000/notes.md')).toBeNull()
  })

  it('아직 지원하지 않는 저지는 오류', () => {
    expect(() => parseProblemRef('D0001')).toThrow(UnsupportedJudgeError)
    expect(() => parseProblemRef('doj/0001.cpp')).toThrow(UnsupportedJudgeError)
  })

  it('해석할 수 없으면 null', () => {
    expect(parseProblemRef('abc')).toBeNull()
    expect(parseProblemRef('')).toBeNull()
    expect(parseProblemRef('   ')).toBeNull()
    expect(parseProblemRef('B')).toBeNull()
    expect(parseProblemRef('notes/readme.md')).toBeNull()
    expect(parseProblemRef('1000.cpp')).toBeNull()
  })

  it('0으로 시작하는 BOJ 번호는 그대로 두지 않음', () => {
    expect(parseProblemRef('01000')).toBeNull()
  })
})
