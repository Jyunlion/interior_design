import { describe, expect, it } from 'vitest'
import { decodeLineChatFile } from './lineChatFile.ts'

const sample = '2026/11/29（日）\n08:00\t王師傅\t拆除開始\n'

function utf16(text: string, littleEndian: boolean): Uint8Array {
  const bytes = new Uint8Array(2 + text.length * 2)
  bytes.set(littleEndian ? [0xff, 0xfe] : [0xfe, 0xff])
  const view = new DataView(bytes.buffer)
  for (let i = 0; i < text.length; i++) {
    view.setUint16(2 + i * 2, text.charCodeAt(i), littleEndian)
  }
  return bytes
}

describe('decodeLineChatFile', () => {
  it('reads UTF-8 with or without a byte order mark', () => {
    const encoded = new TextEncoder().encode(sample)
    expect(decodeLineChatFile(encoded)).toBe(sample)
    expect(decodeLineChatFile(new Uint8Array([0xef, 0xbb, 0xbf, ...encoded]))).toBe(sample)
  })

  it('reads UTF-16 exports in either byte order', () => {
    expect(decodeLineChatFile(utf16(sample, true))).toBe(sample)
    expect(decodeLineChatFile(utf16(sample, false))).toBe(sample)
  })
})
