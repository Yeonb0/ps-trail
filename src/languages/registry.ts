import * as path from 'node:path'

export interface InstallHint {
  win32?: string
  darwin?: string
  linux?: string
}

export interface LanguageDef {
  id: string
  name: string
  ext: string[]
  compile?: string
  run: string
  template: string
  timeFactor: number
  // 진단에서 실행할 명령 (버전 출력)
  version?: string
  install?: InstallHint
  // 빌드 폴더에 이 이름으로 복사하고 {src} 를 그 복사본으로 (Java는 Main.java여야 함)
  srcName?: string
  // 빌드 폴더에 같이 쓸 파일 (C# 프로젝트 파일 등)
  files?: Record<string, string>
}

const CsProject = `<Project Sdk="Microsoft.NET.Sdk">
  <PropertyGroup>
    <OutputType>Exe</OutputType>
    <TargetFramework>net8.0</TargetFramework>
    <Nullable>disable</Nullable>
    <ImplicitUsings>enable</ImplicitUsings>
    <AssemblyName>Main</AssemblyName>
    <RollForward>Major</RollForward>
  </PropertyGroup>
</Project>
`

const Gcc: InstallHint = {
  win32: 'winget install -e --id BrechtSanders.WinLibs.POSIX.UCRT',
  darwin: 'xcode-select --install',
  linux: 'sudo apt install build-essential',
}

// 기본 명령은 BOJ 채점 명령을 따르되, Windows에서 돌지 않는 옵션 (-static 등) 은 뺀다
export const DefaultLanguages: LanguageDef[] = [
  {
    id: 'c', name: 'C11', ext: ['c'], template: 'c', timeFactor: 1,
    compile: 'gcc -O2 -std=gnu11 -o {out} {src} -lm', run: '{out}',
    version: 'gcc --version', install: Gcc,
  },
  {
    id: 'cpp', name: 'C++17', ext: ['cpp', 'cc'], template: 'cpp', timeFactor: 1,
    compile: 'g++ -O2 -std=gnu++17 -o {out} {src}', run: '{out}',
    version: 'g++ --version', install: Gcc,
  },
  {
    id: 'py', name: 'Python 3', ext: ['py'], template: 'py', timeFactor: 3,
    run: '{python} {src}',
    version: '{python} --version',
    install: { win32: 'winget install -e --id Python.Python.3.12', darwin: 'brew install python', linux: 'sudo apt install python3' },
  },
  {
    id: 'pypy', name: 'PyPy3', ext: ['py'], template: 'py', timeFactor: 2,
    run: 'pypy3 {src}',
    version: 'pypy3 --version',
    install: { win32: 'winget install -e --id PyPy.PyPy.3.11', darwin: 'brew install pypy3', linux: 'sudo apt install pypy3' },
  },
  {
    id: 'java', name: 'Java 11+', ext: ['java'], template: 'java', timeFactor: 2, srcName: 'Main.java',
    compile: 'javac -encoding UTF-8 -d {dir} {src}',
    run: 'java -Xss512m -Dfile.encoding=UTF-8 -XX:+UseSerialGC -cp {dir} Main',
    version: 'javac -version',
    install: { win32: 'winget install -e --id Microsoft.OpenJDK.21', darwin: 'brew install openjdk', linux: 'sudo apt install default-jdk' },
  },
  {
    id: 'kotlin', name: 'Kotlin (JVM)', ext: ['kt'], template: 'kotlin', timeFactor: 2, srcName: 'Main.kt',
    compile: 'kotlinc {src} -include-runtime -d {dir}{sep}Main.jar',
    run: 'java -Xss512m -Dfile.encoding=UTF-8 -XX:+UseSerialGC -jar {dir}{sep}Main.jar',
    version: 'kotlinc -version',
    install: { win32: 'winget install -e --id JetBrains.Kotlin.Compiler', darwin: 'brew install kotlin', linux: 'sdk install kotlin' },
  },
  {
    id: 'rust', name: 'Rust 2021', ext: ['rs'], template: 'rust', timeFactor: 1,
    compile: 'rustc --edition 2021 -O -o {out} {src}', run: '{out}',
    version: 'rustc --version',
    install: { win32: 'winget install -e --id Rustlang.Rustup', darwin: 'brew install rustup', linux: 'curl https://sh.rustup.rs -sSf | sh' },
  },
  {
    id: 'go', name: 'Go', ext: ['go'], template: 'go', timeFactor: 1,
    compile: 'go build -o {out} {src}', run: '{out}',
    version: 'go version',
    install: { win32: 'winget install -e --id GoLang.Go', darwin: 'brew install go', linux: 'sudo apt install golang' },
  },
  {
    id: 'js', name: 'JavaScript (Node.js)', ext: ['js'], template: 'js', timeFactor: 2,
    run: 'node {src}',
    version: 'node --version',
    install: { win32: 'winget install -e --id OpenJS.NodeJS.LTS', darwin: 'brew install node', linux: 'sudo apt install nodejs' },
  },
  {
    id: 'ts', name: 'TypeScript', ext: ['ts'], template: 'ts', timeFactor: 2, srcName: 'Main.ts',
    compile: 'tsc --target es2022 --module commonjs --outDir {dir} {src}',
    run: 'node {dir}{sep}Main.js',
    version: 'tsc --version',
    install: { win32: 'npm install -g typescript', darwin: 'npm install -g typescript', linux: 'npm install -g typescript' },
  },
  {
    id: 'cs', name: 'C# (.NET)', ext: ['cs'], template: 'cs', timeFactor: 2, srcName: 'Main.cs',
    files: { 'Main.csproj': CsProject },
    compile: 'dotnet build {dir}{sep}Main.csproj -c Release -o {dir}{sep}bin -nologo -v q',
    run: '{dir}{sep}bin{sep}Main{exe}',
    version: 'dotnet --version',
    install: { win32: 'winget install -e --id Microsoft.DotNet.SDK.8', darwin: 'brew install dotnet-sdk', linux: 'sudo apt install dotnet-sdk-8.0' },
  },
  {
    id: 'swift', name: 'Swift', ext: ['swift'], template: 'swift', timeFactor: 1, srcName: 'main.swift',
    compile: 'swiftc -O -o {out} {src}', run: '{out}',
    version: 'swiftc --version',
    install: { win32: 'winget install -e --id Swift.Toolchain', darwin: 'xcode-select --install', linux: 'https://www.swift.org/install/linux/' },
  },
  {
    id: 'ruby', name: 'Ruby', ext: ['rb'], template: 'ruby', timeFactor: 2,
    run: 'ruby {src}',
    version: 'ruby --version',
    install: { win32: 'winget install -e --id RubyInstallerTeam.Ruby.3.3', darwin: 'brew install ruby', linux: 'sudo apt install ruby' },
  },
]

export function getLanguage(id: string, Languages: LanguageDef[] = DefaultLanguages): LanguageDef | undefined {
  return Languages.find((lang) => lang.id === id)
}

export function findLanguageByExt(ext: string, Languages: LanguageDef[] = DefaultLanguages): LanguageDef | undefined {
  const key = ext.replace(/^\./, '').toLowerCase()
  return Languages.find((lang) => lang.ext.includes(key))
}

export interface MergeResult {
  Languages: LanguageDef[]
  Problems: string[]
}

// psTrail.languages : id가 같으면 기본 정의를 덮어쓰고, 새 id면 추가한다
export function mergeLanguages(Defaults: LanguageDef[], User: unknown): MergeResult {
  const Languages = Defaults.map((lang) => ({ ...lang }))
  const Problems: string[] = []
  if (User === undefined || User === null) return { Languages, Problems }
  if (!Array.isArray(User)) return { Languages, Problems: ['psTrail.languages는 배열이어야 합니다'] }

  User.forEach((entry: unknown, i) => {
    if (typeof entry !== 'object' || entry === null || typeof (entry as { id?: unknown }).id !== 'string') {
      Problems.push(`psTrail.languages[${i}] : id가 없습니다`)
      return
    }
    const patch = entry as Partial<LanguageDef> & { id: string }
    const index = Languages.findIndex((lang) => lang.id === patch.id)
    const merged = { ...(index >= 0 ? Languages[index] : {}), ...patch } as Partial<LanguageDef>
    const missing = (['name', 'ext', 'run'] as const).filter((key) => merged[key] === undefined)
    if (missing.length > 0) {
      Problems.push(`psTrail.languages[${i}] (${patch.id}) : ${missing.join(', ')} 가 없습니다`)
      return
    }
    if (!Array.isArray(merged.ext) || merged.ext.length === 0) {
      Problems.push(`psTrail.languages[${i}] (${patch.id}) : ext는 비어 있지 않은 배열이어야 합니다`)
      return
    }
    const lang: LanguageDef = {
      template: patch.id,
      timeFactor: 1,
      ...merged,
      ext: merged.ext.map((ext) => ext.replace(/^\./, '').toLowerCase()),
    } as LanguageDef
    if (index >= 0) Languages[index] = lang
    else Languages.push(lang)
  })
  return { Languages, Problems }
}

export interface VarInput {
  src: string
  dir: string
  platform?: NodeJS.Platform
}

export function buildVars({ src, dir, platform = process.platform }: VarInput): Record<string, string> {
  const isWindows = platform === 'win32'
  const p = isWindows ? path.win32 : path.posix
  const exe = isWindows ? '.exe' : ''
  return {
    src,
    dir,
    out: p.join(dir, `main${exe}`),
    exe,
    sep: p.sep,
    python: isWindows ? 'python' : 'python3',
    class: 'Main',
  }
}

// 셸 없이 실행하려고 명령 문자열을 인자 배열로 나눈다. 역슬래시는 이스케이프로 보지 않음
export function splitCommand(cmd: string): string[] {
  const Tokens: string[] = []
  let current = ''
  let hasToken = false
  let quote: '"' | "'" | null = null
  for (const ch of cmd) {
    if (quote) {
      if (ch === quote) quote = null
      else current += ch
    } else if (ch === '"' || ch === "'") {
      quote = ch
      hasToken = true
    } else if (/\s/.test(ch)) {
      if (hasToken) Tokens.push(current)
      current = ''
      hasToken = false
    } else {
      current += ch
      hasToken = true
    }
  }
  if (quote) throw new Error(`따옴표가 닫히지 않았습니다 : ${cmd}`)
  if (hasToken) Tokens.push(current)
  return Tokens
}

// 먼저 나누고 나서 치환하므로 공백이 있는 경로도 인자 하나로 남는다
export function expandCommand(cmd: string, Vars: Record<string, string>): string[] {
  return splitCommand(cmd).map((token) =>
    token.replace(/\{(\w+)\}/g, (_, key: string) => {
      if (!(key in Vars)) throw new Error(`알 수 없는 자리 표시자 : {${key}}`)
      return Vars[key]
    }),
  )
}

export function installHint(lang: LanguageDef, platform: NodeJS.Platform = process.platform): string | undefined {
  const hints = lang.install
  if (!hints) return undefined
  if (platform === 'win32') return hints.win32
  if (platform === 'darwin') return hints.darwin
  return hints.linux
}
