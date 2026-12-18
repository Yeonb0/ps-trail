export interface CompareResult {
  ok: boolean
  firstDiffLine?: number
}

// 줄마다 오른쪽 공백을 지우고 끝 빈 줄을 버린 줄 목록
export function normalizeLines(text: string): string[] {
  const Lines = text.replace(/\r\n?/g, '\n').split('\n').map((line) => line.replace(/\s+$/, ''))
  while (Lines.length > 0 && Lines[Lines.length - 1] === '') Lines.pop()
  return Lines
}

export function compareOutput(actual: string, expected: string): CompareResult {
  const Actual = normalizeLines(actual)
  const Expected = normalizeLines(expected)
  const n = Math.max(Actual.length, Expected.length)
  for (let i = 0; i < n; i++) {
    if (Actual[i] !== Expected[i]) return { ok: false, firstDiffLine: i + 1 }
  }
  return { ok: true }
}
