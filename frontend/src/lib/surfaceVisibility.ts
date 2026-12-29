import { type FinishView, surfaceLabels, type SurfaceView } from './surfaces.ts'

export type HiddenFinish = { to: string; label: string }

function reasonHidden(view: FinishView): string {
  switch (view.state) {
    case 'waiting':
    case 'rejected':
    case 'unsigned':
      return '師傅還看不到'
    case 'confirmed':
      return view.choice?.trade ? '' : '沒選工種，師傅看不到'
    default:
      return ''
  }
}

export function hiddenFromCrew(caseId: number, { space, surface, main, parts }: SurfaceView): HiddenFinish[] {
  const selections = `/cases/${caseId}?tab=selections`
  const found = [main, ...parts].flatMap((view): HiddenFinish[] => {
    if (view.state === 'own') {
      return [{ to: `${selections}&add=${encodeURIComponent(space)}&item=${encodeURIComponent(view.part || surfaceLabels[surface])}`, label: '加到選材給師傅看' }]
    }
    const reason = reasonHidden(view)
    return reason ? [{ to: `${selections}&open=${view.choice?.id}`, label: `${reason}，去選材` }] : []
  })
  return found.filter(({ to }, index) => found.findIndex((other) => other.to === to) === index)
}
