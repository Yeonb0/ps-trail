import { describe, expect, it } from 'vitest'
import { planSpawn, quoteCmdArg, resolveCommand } from '../resolve'

const winEnv = { PATH: 'C:\\Tools;"C:\\Program Files\\nodejs"', PATHEXT: '.COM;.EXE;.BAT;.CMD', ComSpec: 'C:\\Windows\\system32\\cmd.exe' }
const winFiles = new Set([
  'C:\\Tools\\g++.exe',
  'C:\\Program Files\\nodejs\\tsc.cmd',
  'C:\\Program Files\\nodejs\\node.exe',
  'C:\\b\\main.exe',
])
const win = { platform: 'win32' as const, env: winEnv, isFile: (f: string) => winFiles.has(f) }

describe('resolveCommand', () => {
  it('Windows : PATHEXT로 .exe · .cmd 찾기, 따옴표 친 PATH 항목', () => {
    expect(resolveCommand('g++', win)).toBe('C:\\Tools\\g++.exe')
    expect(resolveCommand('tsc', win)).toBe('C:\\Program Files\\nodejs\\tsc.cmd')
  })

  it('Windows : 경로가 있는 명령', () => {
    expect(resolveCommand('C:\\b\\main.exe', win)).toBe('C:\\b\\main.exe')
    expect(resolveCommand('C:\\b\\main', win)).toBe('C:\\b\\main.exe')
  })

  it('못 찾으면 undefined', () => {
    expect(resolveCommand('kotlinc', win)).toBeUndefined()
  })

  it('POSIX : 확장자 없이', () => {
    const posix = { platform: 'linux' as const, env: { PATH: '/usr/bin:/bin' }, isFile: (f: string) => f === '/bin/ruby' }
    expect(resolveCommand('ruby', posix)).toBe('/bin/ruby')
  })
})

describe('상대 PATH 항목', () => {
  it('절대 경로로 바꿈', () => {
    const posix = { platform: 'linux' as const, env: { PATH: './node_modules/.bin' }, isFile: (f: string) => f === 'node_modules/.bin/tsc' }
    expect(resolveCommand('tsc', posix)).toBe(`${process.cwd()}/node_modules/.bin/tsc`)
  })
})

describe('quoteCmdArg', () => {
  it('필요할 때만 따옴표', () => {
    expect(quoteCmdArg('abc')).toBe('abc')
    expect(quoteCmdArg('a b')).toBe('"a b"')
    expect(quoteCmdArg('a&b')).toBe('"a&b"')
    expect(quoteCmdArg('')).toBe('""')
    expect(quoteCmdArg('say "hi"')).toBe('"say ""hi"""')
  })
})

describe('planSpawn', () => {
  it('.exe는 그대로', () => {
    expect(planSpawn(['g++', '-o', 'C:\\my dir\\a.exe'], win)).toEqual({
      file: 'C:\\Tools\\g++.exe', args: ['-o', 'C:\\my dir\\a.exe'], windowsVerbatimArguments: false,
    })
  })

  it('.cmd는 cmd.exe /d /s /c 로 감쌈', () => {
    expect(planSpawn(['tsc', '--outDir', 'C:\\my dir'], win)).toEqual({
      file: 'C:\\Windows\\system32\\cmd.exe',
      args: ['/d', '/s', '/c', '""C:\\Program Files\\nodejs\\tsc.cmd" --outDir "C:\\my dir""'],
      windowsVerbatimArguments: true,
    })
  })

  it('못 찾으면 원래 이름으로 (spawn이 ENOENT를 냄)', () => {
    expect(planSpawn(['kotlinc', 'x'], win).file).toBe('kotlinc')
  })
})
