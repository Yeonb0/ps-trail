import { describe, expect, it } from 'vitest'
import { hashSource } from '../hash'

describe('hashSource', () => {
  it('같은 입력이면 같은 해시', () => {
    expect(hashSource('int main(){}', 'cpp', 'g++')).toBe(hashSource('int main(){}', 'cpp', 'g++'))
  })

  it('원본 · 언어 · 컴파일 명령 중 하나만 달라도 다름', () => {
    const base = hashSource('a', 'cpp', 'g++')
    expect(hashSource('b', 'cpp', 'g++')).not.toBe(base)
    expect(hashSource('a', 'c', 'g++')).not.toBe(base)
    expect(hashSource('a', 'cpp', 'g++ -O2')).not.toBe(base)
  })

  it('16자리 16진수', () => {
    expect(hashSource('x', 'py')).toMatch(/^[0-9a-f]{16}$/)
  })
})
