// JSON.parse validates grammar first. This bounded structural scan rejects duplicate
// keys, including equivalent escaped spellings, before schema interpretation.
export function checkJsonStructure(text: string, integerTokensOnly = false): void {
  const tokens = text.match(/"(?:[^"\\]|\\.)*"|[{}[\],:]|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null/g) ?? []
  let index = 0
  function value(depth: number): void {
    if (depth > 8) throw new Error('JSON 嵌套层数超出预算')
    const token = tokens[index++]
    if (integerTokensOnly && /^-?\d/.test(token) && (token === '-0' || /[.eE]/.test(token))) {
      throw new Error('计数必须是 JSON 整数')
    }
    if (token === '{') {
      const seen = new Set<string>()
      if (tokens[index] !== '}') {
        do {
          const key = JSON.parse(tokens[index++]) as string
          if (seen.has(key)) throw new Error('包含重复 JSON 字段')
          seen.add(key)
          index++ // colon, already checked by JSON.parse
          value(depth + 1)
        } while (tokens[index++] === ',')
      } else index++
    } else if (token === '[') {
      if (tokens[index] !== ']') {
        do { value(depth + 1) } while (tokens[index++] === ',')
      } else index++
    }
  }
  value(0)
  if (index !== tokens.length) throw new Error('JSON 结构无效')
}
