import type { PermitStage } from '../api/types.ts'

export const permitStages: { key: PermitStage; label: string }[] = [
  { key: '', label: '尚未送審' },
  { key: 'reviewing', label: '審查中' },
  { key: 'approved', label: '已取得施工許可' },
  { key: 'certified', label: '已取得合格證明' },
]
