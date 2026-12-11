import { clientErrorInput } from '../api/inputs.ts'
import type { ClientErrorKind } from '../api/types.ts'

const maxReportsPerPage = 5
const maxMessageLength = 1000
const maxStackLength = 4096
const secretParents = new Set(['share', 'share-links', 'calendar'])
const tokenLike = /^[A-Za-z0-9_-]{24,}(\.[A-Za-z0-9]+)?$/
const ignoredMessages = [/^ResizeObserver loop/]

const reported = new Set<string>()

export function redactPath(path: string): string {
  const segments = path.split('/')
  return segments
    .map((segment, index) => {
      if (!segment) {
        return segment
      }
      const secret = secretParents.has(segments[index - 1] ?? '') || (index === 2 && segments[1] === 's') || tokenLike.test(segment)
      if (!secret) {
        return segment
      }
      const dot = segment.lastIndexOf('.')
      return '***' + (dot > 0 ? segment.slice(dot) : '')
    })
    .join('/')
}

export function redactUrl(href: string): string {
  try {
    return redactPath(new URL(href, 'http://localhost').pathname)
  } catch {
    return ''
  }
}

function describe(error: unknown): { message: string; stack: string } {
  if (error instanceof Error) {
    return { message: `${error.name}: ${error.message}`, stack: error.stack ?? '' }
  }
  if (typeof error === 'string') {
    return { message: error, stack: '' }
  }
  try {
    return { message: JSON.stringify(error) ?? String(error), stack: '' }
  } catch {
    return { message: String(error), stack: '' }
  }
}

export function reportClientError(kind: ClientErrorKind, error: unknown, extraStack = '') {
  const { message, stack } = describe(error)
  if (!message.trim() || ignoredMessages.some((pattern) => pattern.test(message))) {
    return
  }
  const key = `${kind}|${message}`
  if (reported.has(key) || reported.size >= maxReportsPerPage) {
    return
  }
  reported.add(key)
  const body = clientErrorInput({
    kind,
    message: message.slice(0, maxMessageLength),
    stack: (stack + extraStack).slice(0, maxStackLength),
    url: redactUrl(window.location.href),
  })
  fetch('/api/client-errors', {
    method: 'POST',
    credentials: 'same-origin',
    keepalive: true,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }).catch(() => undefined)
}

export function installErrorReporting(target: Window = window) {
  target.addEventListener('error', (event) => reportClientError('error', event.error ?? event.message))
  target.addEventListener('unhandledrejection', (event) => reportClientError('rejection', event.reason))
}

export function resetErrorReportsForTest() {
  reported.clear()
}
