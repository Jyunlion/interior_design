import type { CrewAssignment } from '../api/types.ts'
import { unbrokenMoney } from './format.ts'

type Reported = Pick<CrewAssignment, 'doneAt' | 'claimedPay' | 'laborDays' | 'photoIds' | 'photoItems' | 'workOrders'>

export function crewDeleteConsequence({ doneAt, claimedPay, laborDays, photoIds, photoItems, workOrders }: Reported): string {
  const agreedOrders = (workOrders ?? []).some((order) => order.confirmedAt)
  const lost = [
    doneAt && '完工回報',
    laborDays?.length && `出工紀錄 ${laborDays.length} 天`,
    claimedPay && `請款 ${unbrokenMoney(claimedPay)}`,
    agreedOrders && '確認過的發包單',
  ].filter(Boolean)
  const itemPhotos = (photoItems ?? []).some((item) => item.photoIds.length > 0)
  return [
    `師傅手上的進場連結會失效，他在連結回報的內容也會一起刪除${lost.length > 0 ? `，包括${lost.join('、')}` : ''}。`,
    claimedPay ? '已經記成支出的不會刪。' : '',
    !doneAt && (claimedPay || laborDays?.length) ? '只是不用他再來，請改選「不用再進場」，這些都會留著。' : '',
    itemPhotos ? '拍照清單的照片會留在案件。' : '',
    photoIds.length > 0 ? '完工照片只留在「完工前後對照」可以選的照片裡。' : '',
  ].join('')
}
