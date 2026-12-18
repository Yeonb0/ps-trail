export type JudgeId = 'boj' | 'doj' | 'jungol' | 'ana'

export interface ProblemRef {
  judge: JudgeId
  id: string
}

// 지금 동작하는 저지 (Phase 6에서 나머지를 연다)
export const SupportedJudges: ReadonlySet<JudgeId> = new Set<JudgeId>(['boj'])

// 접두사 → 저지. JUNGOL · ANA 접두사는 Phase 6에서 solved.ac 표기를 확인해 채운다
const PrefixToJudge: Record<string, JudgeId> = {
  b: 'boj',
  d: 'doj',
}

const KnownJudges: ReadonlySet<string> = new Set(['boj', 'doj', 'jungol', 'ana'])

export class UnsupportedJudgeError extends Error {
  constructor(public readonly judge: string) {
    super(`아직 지원하지 않는 저지입니다 : ${judge}`)
    this.name = 'UnsupportedJudgeError'
  }
}

function make(judge: JudgeId, id: string): ProblemRef | null {
  if (!isValidId(judge, id)) return null
  if (!SupportedJudges.has(judge)) throw new UnsupportedJudgeError(judge)
  return { judge, id }
}

function isValidId(judge: JudgeId, id: string): boolean {
  // BOJ 번호는 0으로 시작하지 않는다. 다른 저지는 D0001처럼 앞자리 0이 있다
  if (judge === 'boj') return /^[1-9]\d*$/.test(id)
  return /^\d+$/.test(id)
}

export function parseProblemRef(input: string): ProblemRef | null {
  const text = input.trim()
  if (text === '') return null

  // 경로 : <judge>/<tier>/<id>/<id>.<ext> 또는 README.md (문제 폴더), 예전 형식 <judge>/<id>.<ext>
  if (/[\\/]/.test(text)) {
    const Parts = text.split(/[\\/]+/).filter((part) => part !== '')
    if (Parts.length >= 4) {
      const judgeDir = Parts[Parts.length - 4].toLowerCase()
      const folder = Parts[Parts.length - 2]
      const file = Parts[Parts.length - 1]
      const stem = file.replace(/\.[^.]*$/, '')
      if (KnownJudges.has(judgeDir) && /^\d+$/.test(folder) && (stem === folder || file.toLowerCase() === 'readme.md')) {
        return make(judgeDir as JudgeId, folder)
      }
    }
    if (Parts.length < 2) return null
    const dir = Parts[Parts.length - 2].toLowerCase()
    const stem = Parts[Parts.length - 1].replace(/\.[^.]*$/, '')
    if (!KnownJudges.has(dir)) return null
    return make(dir as JudgeId, stem)
  }

  if (/^\d+$/.test(text)) return make('boj', text)

  const match = /^([a-z])(\d+)$/i.exec(text)
  if (!match) return null
  const judge = PrefixToJudge[match[1].toLowerCase()]
  if (!judge) throw new UnsupportedJudgeError(match[1].toUpperCase())
  return make(judge, match[2])
}

export function formatProblemRef(ref: ProblemRef): string {
  const prefix = Object.entries(PrefixToJudge).find(([, judge]) => judge === ref.judge)?.[0] ?? ''
  return `${prefix.toUpperCase()}${ref.id}`
}
