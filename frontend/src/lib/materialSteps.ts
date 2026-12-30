import { monthDay } from './dateText.ts'
import { placementNames } from './selectionDecisions.ts'
import type { SiteMaterial } from './siteMaterials.ts'
import { daysBetween } from './todos.ts'

export type MaterialStep = { name: string; day: string; done?: boolean; late: string }

type Planned = { name: string; day: string; done?: boolean; optional?: boolean; entry?: boolean }

function planned(material: SiteMaterial): Planned[] {
  switch (material.stage) {
    case 'choose': {
      const { decideBy, orderBy = '', crewStartsOn, placement } = material.choice
      return [{ name: '決定', day: decideBy, optional: true }, { name: '下訂', day: orderBy, optional: true }, entry(crewStartsOn, placement)]
    }
    case 'order': {
      const { orderBy, crewStartsOn, placement } = material.selection
      return [{ name: '下訂', day: orderBy }, entry(crewStartsOn, placement)]
    }
    case 'arrive': {
      const { orderedOn, expectedOn, crewStartsOn } = material.order
      return [{ name: '下訂', day: orderedOn, done: true }, { name: '到貨', day: expectedOn }, entry(crewStartsOn)]
    }
    case 'crew':
      return [{ name: '師傅要', day: material.request.neededOn }]
    case 'client':
      return [{ name: '業主買到', day: material.item.neededBy, optional: true }, entry(material.item.crewStartsOn)]
  }
}

function entry(day: string, placement?: keyof typeof placementNames): Planned {
  return { name: placement ? placementNames[placement] : '進場', day, optional: true, entry: true }
}

function lateText({ day, done, entry: enters }: Planned, crewDay: string, today: string): string {
  if (done || !day) {
    return ''
  }
  if (enters) {
    return day <= today ? '料還沒到' : ''
  }
  const missesCrew = crewDay !== '' && day > crewDay
  const days = missesCrew ? daysBetween(crewDay, day) : daysBetween(day, today)
  return days > 0 ? `晚 ${days} 天` : ''
}

export function materialSteps(material: SiteMaterial, today: string): MaterialStep[] {
  const steps = planned(material).filter(({ day, optional }) => day || !optional)
  if (steps.every(({ day, done }) => !day || done)) {
    return []
  }
  const crewDay = steps.find((step) => step.entry)?.day ?? ''
  const placeOf = (index: number) => steps.slice(index).find(({ day }) => day)?.day ?? '9999-12-31'
  return steps
    .map((step, index) => ({ step, place: placeOf(index), index }))
    .toSorted((a, b) => a.place.localeCompare(b.place) || a.index - b.index)
    .map(({ step }) => ({ name: step.name, day: step.day, done: step.done, late: lateText(step, crewDay, today) }))
}

const clear = 0.3

export function todayAt(steps: MaterialStep[], today: string): number {
  const dated = steps.flatMap(({ day }, index) => (day ? [{ day, at: (index + 0.5) / steps.length }] : []))
  const same = dated.find(({ day }) => day === today)
  if (same) {
    return same.at
  }
  const before = dated.findLast(({ day }) => day < today)
  const after = dated.find(({ day }) => day > today)
  if (!before || !after) {
    return before ? (before.at + 1) / 2 : (after?.at ?? 1) / 2
  }
  const passed = daysBetween(before.day, today) / daysBetween(before.day, after.day)
  return before.at + (after.at - before.at) * Math.min(Math.max(passed, clear), 1 - clear)
}

export function stepDay({ day }: MaterialStep): string {
  return day ? monthDay(day) : '？'
}
