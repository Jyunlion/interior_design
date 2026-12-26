import type { MessageStyle, Case } from '../api/types.ts'
import { titledCrew } from './greeting.ts'
import { styleNow } from './keptStyle.ts'

export type MessageKind = keyof MessageStyle['kinds']

const politeKind: MessageKind = 'paymentReminder'

function hail(who: string, hello: string): string {
  return hello === '哈囉' || hello === '嗨' ? `${hello}${who}` : `${who}${hello || '您好'}`
}

export function hasGreeting(message: string): boolean {
  return /^(?:[^，\n]*[您你]好|哈囉[^，\n]*|嗨[^，\n]*)，/.test(message)
}

function addressed(body: string, you: string): string {
  return you ? body.replace(/「[^」]*」|您/g, (found) => (found === '您' ? you : found)) : body
}

function compose(audience: 'client' | 'crew', who: string, body: string, kind?: MessageKind): string {
  const style = styleNow()
  if (!style) {
    return `${hail(who, '')}，${body}`
  }
  const voice = style[audience]
  const polite = kind === politeKind
  const { opening, closing } = kind && style.kinds[kind]?.own ? style.kinds[kind] : voice
  const start = `${hail(who, polite ? '' : voice.hello)}，${opening && `${opening}\n`}`
  return `${start}${addressed(body, polite ? '' : voice.you)}${closing && `\n${closing}`}`
}

export function toClient(name: string, body: string, kind?: MessageKind): string {
  return compose('client', name.trim(), body, kind)
}

const crewTitles: Record<string, string> = { '': '師傅', none: '' }

export function toCrew(name: string, body: string, kind?: MessageKind, unnamed?: ''): string {
  const chosen = styleNow()?.crew.title ?? ''
  const title = crewTitles[chosen] ?? chosen
  return compose('crew', titledCrew(name, title) || (unnamed ?? title), body, kind)
}

export function toVendor(name: string, body: string, kind?: MessageKind): string {
  return compose('crew', name.trim(), body, kind)
}

export function linkBeforeClosing(message: string, link: string): string {
  const style = styleNow()
  const closings = style ? [style.client, style.crew, ...Object.values(style.kinds)].map(({ closing }) => closing) : []
  const [closing] = closings.filter((text) => text && message.endsWith(`\n${text}`)).sort((a, b) => b.length - a.length)
  return closing ? `${message.slice(0, -closing.length)}${link}\n${closing}` : `${message}\n${link}`
}

export type MessageCase = Pick<Case, 'name' | 'clientName'>

export function toCaseClient(caseData: MessageCase, body: string, kind?: MessageKind): string {
  const clientName = caseData.clientName.trim()
  return toClient(caseData.name.includes(clientName) ? '' : clientName, body, kind)
}
