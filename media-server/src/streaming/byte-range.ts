export type ByteRange = { start: number; end: number }

export function parseByteRange(header: string | undefined, size: number): ByteRange | null | false {
  if (!header) return null
  if (size <= 0 || !/^bytes=/i.test(header) || header.includes(',')) return false
  const match = header.slice(header.indexOf('=') + 1).trim().match(/^(\d*)-(\d*)$/)
  if (!match || (!match[1] && !match[2])) return false

  let start: number
  let end: number
  if (!match[1]) {
    const suffixLength = Number(match[2])
    if (!Number.isSafeInteger(suffixLength) || suffixLength <= 0) return false
    start = Math.max(size - suffixLength, 0)
    end = size - 1
  } else {
    start = Number(match[1])
    end = match[2] ? Number(match[2]) : size - 1
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end < start || start >= size) return false
    end = Math.min(end, size - 1)
  }
  return { start, end }
}
