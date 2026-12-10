import type { PermitStage } from '../api/types.ts'

export const permitStages: { key: PermitStage; label: string }[] = [
  { key: '', label: '尚未送審' },
  { key: 'reviewing', label: '審查中' },
  { key: 'approved', label: '已取得施工許可' },
  { key: 'certified', label: '已取得合格證明' },
]

export type PermitNotice = { text: string; warning: boolean }

export function permitNotice(stage: PermitStage, building: boolean, finished: boolean): PermitNotice {
  switch (stage) {
    case 'reviewing':
      return { text: '室內裝修許可審查中，取得施工許可前不可開工。', warning: building }
    case 'approved':
      return finished
        ? { text: '已完工，記得申請竣工查驗，取得室內裝修合格證明。', warning: true }
        : { text: '已取得施工許可。完工後要申請竣工查驗。', warning: false }
    case 'certified':
      return { text: '已取得室內裝修合格證明。', warning: false }
    default:
      return { text: '此案需申請室內裝修許可，還沒送審。取得施工許可前不可開工。', warning: building }
  }
}
