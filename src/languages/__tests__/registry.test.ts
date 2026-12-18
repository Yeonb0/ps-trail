import { describe, expect, it } from 'vitest'
import { buildVars, expandCommand, findLanguageByExt, getLanguage, splitCommand } from '../registry'

describe('splitCommand', () => {
  it('공백으로 나눔', () => {
    expect(splitCommand('g++ -O2  -o a b')).toEqual(['g++', '-O2', '-o', 'a', 'b'])
  })

  it('따옴표 안 공백은 유지하고 따옴표는 지움', () => {
    expect(splitCommand('run "my file.txt" \'x y\'')).toEqual(['run', 'my file.txt', 'x y'])
  })

  it('역슬래시는 이스케이프가 아님 (Windows 경로)', () => {
    expect(splitCommand('C:\\a\\b.exe --x')).toEqual(['C:\\a\\b.exe', '--x'])
  })

  it('빈 문자열 토큰도 따옴표로 만들 수 있음', () => {
    expect(splitCommand('a "" b')).toEqual(['a', '', 'b'])
  })
})

describe('buildVars', () => {
  it('Windows는 .exe와 python', () => {
    const Vars = buildVars({ src: 'C:\\ps\\boj\\1000.cpp', dir: 'C:\\ps\\.pstrail\\build\\h', platform: 'win32' })
    expect(Vars.out).toBe('C:\\ps\\.pstrail\\build\\h\\main.exe')
    expect(Vars.python).toBe('python')
    expect(Vars.class).toBe('Main')
  })

  it('그 외는 확장자 없음과 python3', () => {
    const Vars = buildVars({ src: '/ps/boj/1000.cpp', dir: '/ps/.pstrail/build/h', platform: 'linux' })
    expect(Vars.out).toBe('/ps/.pstrail/build/h/main')
    expect(Vars.python).toBe('python3')
  })
})

describe('expandCommand', () => {
  it('자리 표시자를 치환하고 인자 배열로 나눔', () => {
    const Vars = buildVars({ src: '/ps/boj/1000.cpp', dir: '/b', platform: 'linux' })
    expect(expandCommand('g++ -O2 -std=gnu++17 -o {out} {src}', Vars)).toEqual([
      'g++', '-O2', '-std=gnu++17', '-o', '/b/main', '/ps/boj/1000.cpp',
    ])
  })

  it('공백이 있는 경로도 인자 하나로 유지', () => {
    const Vars = buildVars({ src: 'C:\\My PS\\boj\\1000.cpp', dir: 'C:\\My PS\\.pstrail\\build\\h', platform: 'win32' })
    expect(expandCommand('g++ -o {out} {src}', Vars)).toEqual([
      'g++', '-o', 'C:\\My PS\\.pstrail\\build\\h\\main.exe', 'C:\\My PS\\boj\\1000.cpp',
    ])
  })

  it('토큰 안에 붙은 자리 표시자도 치환', () => {
    expect(expandCommand('java -cp {dir} {class}', { dir: '/b', class: 'Main' })).toEqual(['java', '-cp', '/b', 'Main'])
    expect(expandCommand('x --out={out}', { out: '/b/main' })).toEqual(['x', '--out=/b/main'])
  })

  it('모르는 자리 표시자는 오류', () => {
    expect(() => expandCommand('run {nope}', {})).toThrow(/nope/)
  })

  it('python 실행 명령', () => {
    const Vars = buildVars({ src: 'C:\\ps\\boj\\1000.py', dir: 'C:\\b', platform: 'win32' })
    expect(expandCommand(getLanguage('py')!.run, Vars)).toEqual(['python', 'C:\\ps\\boj\\1000.py'])
  })
})

describe('기본 언어', () => {
  it('확장자로 찾기', () => {
    expect(findLanguageByExt('cpp')?.id).toBe('cpp')
    expect(findLanguageByExt('.cc')?.id).toBe('cpp')
    expect(findLanguageByExt('PY')?.id).toBe('py')
    expect(findLanguageByExt('rs')).toBeUndefined()
  })

  it('C++는 컴파일 명령이 있고 Python은 없음', () => {
    expect(getLanguage('cpp')?.compile).toBeTruthy()
    expect(getLanguage('py')?.compile).toBeUndefined()
  })
})
