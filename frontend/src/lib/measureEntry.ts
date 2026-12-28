import { draftMeasurement, type MeasurementDraft, type MeasurementField, openingGaps, openingLabels } from './measurements.ts'

export type MeasureStop = { key: string; field: MeasurementField | 'note' }

const sizeFields = ['length', 'width', 'height'] as const
const openingFields = ['width', 'height', 'count'] as const

function entryField(draft: MeasurementDraft): MeasureStop {
  if (!draft.name.trim()) {
    return { key: draft.key, field: 'name' }
  }
  return { key: draft.key, field: sizeFields.find((field) => !draft[field].trim()) ?? 'length' }
}

export function nextStop(drafts: MeasurementDraft[], open: string, last: MeasureStop | null): MeasureStop | null {
  const index = drafts.findIndex(({ key }) => key === open)
  const draft = drafts[index]
  if (!draft) {
    return null
  }
  const following = drafts[index + 1]
  const nextSpace = following ? { key: following.key, field: following.name.trim() ? ('length' as const) : ('name' as const) } : null
  if (!last) {
    return entryField(draft)
  }
  const within = last.key === draft.key ? [{ key: draft.key, fields: ['name', ...sizeFields] }] : draft.openings.map(({ key }) => ({ key, fields: [...openingFields] }))
  const stops = within.flatMap(({ key, fields }) => fields.map((field) => ({ key, field }) as MeasureStop))
  const at = stops.findIndex(({ key, field }) => key === last.key && field === last.field)
  return at < 0 ? nextSpace : (stops[at + 1] ?? nextSpace)
}

export function spaceOf(drafts: MeasurementDraft[], key: string): MeasurementDraft | undefined {
  return drafts.find((draft) => draft.key === key || draft.openings.some((opening) => opening.key === key))
}

export function measuredSizeText(draft: MeasurementDraft): string {
  const measured = draftMeasurement(draft)
  if (!measured) {
    return '還沒填完'
  }
  const { lengthCm, widthCm, heightCm, openings = [] } = measured
  const counted = (['door', 'window'] as const).flatMap((kind) => {
    const count = openings.reduce((sum, opening) => sum + (opening.kind === kind ? opening.count : 0), 0)
    return count > 0 ? [`${openingLabels[kind]} ${count}`] : []
  })
  return [`${[lengthCm, widthCm, ...(heightCm > 0 ? [heightCm] : [])].join(' × ')} cm`, heightCm === 0 && '沒量天花高', counted.join('、'), openingGaps(measured)].filter(Boolean).join('・')
}
