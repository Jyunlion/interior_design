import type { Selection } from '../api/types.ts'
import type { AnsweredItem } from './selectionAnswers.ts'
import { ownPurchaseText, priceDeltaText } from './selectionPrice.ts'
import { draftGroups, type SelectionGroup } from './selections.ts'
import { optionLetter } from './format.ts'

export type ItemChange = { key: string; title: string; lines: string[]; answered?: { choice: string; comment: string } }

export type ReplyReview = { confirmed: Selection[]; rejected: string[]; kept: string[]; changed: ItemChange[]; gone: string[]; answeredIds: number[] }

function fieldChanges(before: Selection, after: Selection): string[] {
  const lines: string[] = []
  if (before.spec !== after.spec) {
    lines.push(`規格從「${before.spec}」改成「${after.spec}」`)
  }
  const [ownBefore, ownAfter] = [ownPurchaseText(before, '您'), ownPurchaseText(after, '您')]
  if (ownBefore || ownAfter) {
    if (ownBefore !== ownAfter) {
      lines.push(ownAfter ? `改成「${ownAfter}」` : `改成設計師幫您買${priceDeltaText(after.priceDelta) && `，${priceDeltaText(after.priceDelta)}`}`)
    }
  } else if (before.priceDelta !== after.priceDelta) {
    lines.push(`價差從「${priceDeltaText(before.priceDelta) || '沒寫'}」改成「${priceDeltaText(after.priceDelta) || '沒寫'}」`)
  }
  if (before.note !== after.note) {
    lines.push(after.note ? `備註改成「${after.note}」` : '備註拿掉了')
  }
  if ([...before.photoIds].sort().join() !== [...after.photoIds].sort().join()) {
    lines.push('照片換過了')
  }
  return lines
}

export function groupChanges(before: SelectionGroup, after: SelectionGroup): string[] {
  const renamed = before.title === after.title ? [] : [`名稱從「${before.title}」改成「${after.title}」`]
  const kept = after.options.flatMap((option, index) => {
    const shown = before.options.find(({ id }) => id === option.id)
    if (!shown) {
      return [`多了一個選項：${option.spec}`]
    }
    const label = after.options.length > 1 ? `選項 ${optionLetter(index)}：` : ''
    return fieldChanges(shown, option).map((line) => label + line)
  })
  const removed = before.options.filter(({ id }) => !after.options.some((option) => option.id === id)).map((option) => `拿掉了選項：${option.spec}`)
  return [...renamed, ...kept, ...removed]
}

function groupNow(shown: SelectionGroup, latest: SelectionGroup[]): SelectionGroup | undefined {
  const ids = new Set(shown.options.map(({ id }) => id))
  return latest.find((group) => group.options.some(({ id }) => ids.has(id))) ?? latest.find((group) => group.key === shown.key)
}

export function reviewReply(shown: SelectionGroup[], items: AnsweredItem[], latest: Selection[]): ReplyReview {
  const review: ReplyReview = { confirmed: [], rejected: [], kept: [], changed: [], gone: [], answeredIds: [] }
  const waiting = draftGroups(latest)
  const statusOf = (selection: Selection) => latest.find(({ id }) => id === selection.id)?.status
  for (const group of shown) {
    const item = items.find((answered) => answered.group === group)
    if (item?.picked && statusOf(item.picked) === 'confirmed') {
      review.confirmed.push(item.picked)
      review.answeredIds.push(item.picked.id)
      continue
    }
    if (item?.answer.none && statusOf(group.options[0]) === (group.original ? 'declined' : 'rejected')) {
      review[group.original ? 'kept' : 'rejected'].push(group.title)
      review.answeredIds.push(...group.options.map(({ id }) => id))
      continue
    }
    const now = groupNow(group, waiting)
    const lines = now ? groupChanges(group, now) : []
    if (now && (item || lines.length > 0)) {
      review.changed.push({
        key: now.key,
        title: now.title,
        lines: lines.length > 0 ? lines : ['內容剛更新過'],
        answered: item && { choice: item.picked?.spec ?? (group.original ? '維持原本的' : '都不喜歡'), comment: item.answer.comment },
      })
    } else if (item) {
      review.gone.push(group.title)
    }
  }
  return review
}
