// 정답 코드 막기 : 3줄 넘는 코드 블록이 있으면 버리고 다시 요청, 그래도 있으면 지우고 보여 준다
export const MaxCodeLines = 3

export interface CodeBlock {
  start: number
  end: number
  lines: number
}

// ``` 또는 ~~~ 로 감싼 블록. 닫히지 않은 블록은 끝까지로 본다
export function findCodeBlocks(text: string): CodeBlock[] {
  const Blocks: CodeBlock[] = []
  const pattern = /(^|\n)[ \t]*(```|~~~)[^\n]*\n([\s\S]*?)(?:\n[ \t]*\2[ \t]*(?=\n|$)|$)/g
  let match: RegExpExecArray | null
  while ((match = pattern.exec(text)) !== null) {
    const body = match[3].replace(/\n+$/, '')
    const lines = body === '' ? 0 : body.split('\n').length
    const start = match.index + match[1].length
    Blocks.push({ start, end: match.index + match[0].length, lines })
    if (match[0].length === 0) pattern.lastIndex++
  }
  return Blocks
}

export function hasLongCodeBlock(text: string, maxLines = MaxCodeLines): boolean {
  return findCodeBlocks(text).some((block) => block.lines > maxLines)
}

export function stripLongCodeBlocks(text: string, maxLines = MaxCodeLines): string {
  let result = text
  for (const block of findCodeBlocks(text).reverse()) {
    if (block.lines > maxLines) result = `${result.slice(0, block.start)}(코드 블록은 보여 주지 않습니다)${result.slice(block.end)}`
  }
  return result
}
