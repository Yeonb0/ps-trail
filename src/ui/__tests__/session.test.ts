import { describe, expect, it } from 'vitest'
import { directProblemId } from '../session'

describe('directProblemId', () => {
  it('번호만 넣으면 바로 열 번호', () => {
    expect(directProblemId('1000')).toBe('1000')
    expect(directProblemId(' B1260 ')).toBe('1260')
    expect(directProblemId('boj 1008')).toBe('1008')
    expect(directProblemId('#2557')).toBe('2557')
  })

  it('검색어는 그대로 solved.ac로', () => {
    expect(directProblemId('tier:g5..g1 #dp')).toBeUndefined()
    expect(directProblemId('A+B')).toBeUndefined()
    expect(directProblemId('0123')).toBeUndefined()
  })
})
