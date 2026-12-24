import type { PastExclusion } from '../api/types.ts'
import { foldText } from './clientList.ts'
import { excludedPieces, exclusionConflicts, type QuotedLine } from './exclusionConflicts.ts'

export const maxExclusions = 40
export const maxExclusionLength = 60

const numbering = /^\s*(?:[(（]?(?:\d{1,2}|[一二三四五六七八九十]{1,3})[.．、)）](?=\D)|[-•・*※])\s*/
const excluding = /^(?:(?:以上|上述)?(?:本報價|本工程|報價|工程)?(?:並?不包含|並?不包括|未包含|不含|未含))(?:項目|範圍)?[:：\s]*/
const termNumber = /^(\s*)(\d{1,2})([.．、)）])/

export function exclusionText(typed: string): string {
  return typed.replace(numbering, '').replace(excluding, '').replace(/[。；;，,\s]+$/, '').trim().split(/\s+/).join(' ')
}

export function withExclusions(current: string[], typed: string[]): string[] {
  const next = [...current]
  for (const text of typed.map(exclusionText)) {
    if (text && next.length < maxExclusions && !next.some((other) => foldText(other) === foldText(text))) {
      next.push(text)
    }
  }
  return next
}

export function filledExclusions(lines: string[]): string[] {
  return lines.map((line) => line.trim()).filter(Boolean)
}

function splitOutsideBrackets(text: string): string[] {
  if (/[，,。]/.test(text)) {
    return [text]
  }
  const parts = ['']
  let depth = 0
  for (const char of text) {
    depth += /[（(]/.test(char) ? 1 : /[）)]/.test(char) ? -1 : 0
    if (depth === 0 && /[、；;]/.test(char)) {
      parts.push('')
    } else {
      parts[parts.length - 1] += char
    }
  }
  return parts
}

function excludedInTerm(line: string): string[] {
  const stated = line.replace(numbering, '')
  if (!excluding.test(stated) || /稅/.test(stated)) {
    return []
  }
  const texts = splitOutsideBrackets(exclusionText(stated)).map(exclusionText).filter(Boolean)
  return texts.every((text) => text.length <= maxExclusionLength) ? texts : []
}

function renumbered(lines: string[]): string[] {
  let count = 0
  return lines.map((line) => line.replace(termNumber, (_, space: string, _number: string, mark: string) => `${space}${++count}${mark}`))
}

function countsUp(lines: string[]): boolean {
  const numbers = lines.flatMap((line) => termNumber.exec(line)?.[2] ?? []).map(Number)
  return numbers.every((number, index) => number === index + 1)
}

export type TermExclusions = { found: string[]; rest: string }

export function exclusionsInTerms(terms: string): TermExclusions {
  const lines = terms.split('\n')
  const kept = lines.filter((line) => excludedInTerm(line).length === 0)
  const tidy = countsUp(lines) && !/第\s*\d+\s*[條點項]/.test(terms) ? renumbered(kept) : kept
  return { found: withExclusions([], lines.flatMap(excludedInTerm)), rest: tidy.join('\n').trim() }
}

type CommonExclusion = { text: string; when?: RegExp; unless?: RegExp }

const common: CommonExclusion[] = [
  { text: '冷氣設備與配管' },
  { text: '窗簾' },
  { text: '家電' },
  { text: '管委會保證金與清潔費' },
  { text: '廚具不含龍頭', when: /廚具|流理台|櫥櫃/ },
  { text: '燈具', when: /水電|燈/ },
  { text: '衛浴設備', when: /浴|廁|水電/ },
  { text: '保護以外的公設清潔', when: /保護|拆除|清潔/ },
  { text: '拆除後才發現的壁癌與漏水', when: /拆除|泥作|防水/ },
  { text: '系統櫃不含檯面', when: /系統櫃/ },
  { text: '木作不含油漆', when: /木作/, unless: /油漆|噴漆|塗裝/ },
  { text: '地板不含地面整平', when: /地板/, unless: /整平/ },
  { text: '活動家具' },
  { text: '瓦斯管移位', when: /廚/ },
  { text: '消防灑水頭移位', when: /天花板|木作/ },
  { text: '施工期間水電費' },
  { text: '室內裝修審查費' },
]

export type ExclusionSources = { past?: PastExclusion[]; estimated?: string[] }

function alreadyExcluded(text: string, exclusions: string[]): boolean {
  const pieces = excludedPieces(text)
  const listed = exclusions.flatMap(excludedPieces)
  return exclusions.some((other) => foldText(other) === foldText(text)) || (pieces.length > 0 && pieces.every((piece) => listed.includes(piece)))
}

export function exclusionIdeas(exclusions: string[], items: QuotedLine[], { past = [], estimated = [] }: ExclusionSources): string[] {
  const quoted = items.map(({ trade, name }) => `${trade} ${name}`).join('\n')
  const fitting = common.filter(({ when, unless }) => (!when || when.test(quoted)) && !unless?.test(quoted)).map(({ text }) => text)
  const offered = withExclusions([], [...estimated, ...past.map(({ text }) => text), ...fitting])
  return offered.filter((text, index) => !alreadyExcluded(text, [...exclusions, ...offered.slice(0, index)]) && exclusionConflicts([text], items).length === 0)
}
