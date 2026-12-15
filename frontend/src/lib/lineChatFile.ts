export const maxLineChatFileBytes = 10 * 1024 * 1024

export const lineChatTooLarge = '聊天記錄超過 10 MB，請分段匯出或只貼需要的日期'

export function decodeLineChatFile(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) {
    return new TextDecoder('utf-16le').decode(bytes)
  }
  if (bytes[0] === 0xfe && bytes[1] === 0xff) {
    return new TextDecoder('utf-16be').decode(bytes)
  }
  return new TextDecoder('utf-8').decode(bytes)
}
