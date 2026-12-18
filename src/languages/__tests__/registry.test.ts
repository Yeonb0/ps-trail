import { describe, expect, it } from 'vitest'
import { buildVars, DefaultLanguages, expandCommand, findLanguageByExt, getLanguage, installHint, mergeLanguages, splitCommand } from '../registry'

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
    expect(Vars.exe).toBe('.exe')
    expect(Vars.sep).toBe('\\')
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
    expect(findLanguageByExt('rs')?.id).toBe('rust')
    expect(findLanguageByExt('zig')).toBeUndefined()
  })

  it('12종 (Python · PyPy를 따로 세면 13개 정의)', () => {
    expect(DefaultLanguages.map((lang) => lang.id)).toEqual([
      'c', 'cpp', 'py', 'pypy', 'java', 'kotlin', 'rust', 'go', 'js', 'ts', 'cs', 'swift', 'ruby',
    ])
  })

  it('.py는 Python이 먼저', () => {
    expect(findLanguageByExt('py')?.id).toBe('py')
  })

  it('모든 언어에 진단 명령과 Windows 설치 안내', () => {
    for (const lang of DefaultLanguages) {
      expect(lang.version, lang.id).toBeTruthy()
      expect(installHint(lang, 'win32'), lang.id).toBeTruthy()
    }
  })

  it('모든 명령의 자리 표시자를 치환할 수 있음', () => {
    const Vars = buildVars({ src: '/s/a', dir: '/d', platform: 'linux' })
    for (const lang of DefaultLanguages) {
      for (const cmd of [lang.compile, lang.run, lang.version]) {
        if (cmd) expect(() => expandCommand(cmd, Vars), `${lang.id} : ${cmd}`).not.toThrow()
      }
    }
  })

  it('C++는 컴파일 명령이 있고 Python은 없음', () => {
    expect(getLanguage('cpp')?.compile).toBeTruthy()
    expect(getLanguage('py')?.compile).toBeUndefined()
  })
})

describe('mergeLanguages', () => {
  it('없으면 기본값 그대로', () => {
    expect(mergeLanguages(DefaultLanguages, undefined).Languages).toEqual(DefaultLanguages)
  })

  it('같은 id는 바꾼 필드만 덮어씀', () => {
    const { Languages, Problems } = mergeLanguages(DefaultLanguages, [{ id: 'cpp', compile: 'clang++ -O2 -o {out} {src}' }])
    expect(Problems).toEqual([])
    const cpp = getLanguage('cpp', Languages)!
    expect(cpp.compile).toBe('clang++ -O2 -o {out} {src}')
    expect(cpp.run).toBe('{out}')
    expect(getLanguage('cpp')!.compile).toMatch(/^g\+\+/)
  })

  it('새 언어 추가, 확장자는 점 없이 소문자로', () => {
    const { Languages } = mergeLanguages(DefaultLanguages, [{ id: 'lua', name: 'Lua', ext: ['.LUA'], run: 'lua {src}' }])
    const lua = getLanguage('lua', Languages)!
    expect(lua).toMatchObject({ ext: ['lua'], template: 'lua', timeFactor: 1 })
  })

  it('잘못된 항목은 이유와 함께 건너뜀', () => {
    const { Languages, Problems } = mergeLanguages(DefaultLanguages, [{ name: 'x' }, { id: 'zig', name: 'Zig' }, { id: 'q', name: 'Q', ext: [], run: 'q' }])
    expect(Languages.length).toBe(DefaultLanguages.length)
    expect(Problems).toHaveLength(3)
    expect(Problems[1]).toMatch(/ext, run/)
  })

  it('배열이 아니면 문제 보고', () => {
    expect(mergeLanguages(DefaultLanguages, { id: 'x' }).Problems).toHaveLength(1)
  })
})
