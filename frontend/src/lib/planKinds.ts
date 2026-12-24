import type { PlanPinKind } from '../api/types.ts'

export const planKinds: { kind: PlanPinKind; label: string }[] = [
  { kind: 'outlet', label: '插座' },
  { kind: 'cabinet', label: '櫃體' },
  { kind: 'selection', label: '選材' },
  { kind: 'punch', label: '缺失' },
  { kind: 'photo', label: '照片' },
  { kind: 'note', label: '備註' },
]

export const kindLabel = (kind: PlanPinKind) => planKinds.find((known) => known.kind === kind)?.label ?? ''
