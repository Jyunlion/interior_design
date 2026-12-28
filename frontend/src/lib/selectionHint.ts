import type { Selection } from '../api/types.ts'

type Chosen = Pick<Selection, 'clientBuys' | 'furnishing'>

const keepingOriginal = '送出後照原本的做，設計師會看到您的回覆。'
const askingForOthers = '送出後設計師會看到您的回覆，找好新的選項再請您確認。'

function whatHappens(chosen: Chosen[]): string {
  const own = chosen.some(({ clientBuys }) => clientBuys)
  const ordered = chosen.some(({ clientBuys, furnishing }) => furnishing && !clientBuys)
  const built = chosen.some(({ clientBuys, furnishing }) => !furnishing && !clientBuys)
  const parts = [built && '師傅會照這些品牌、型號、色號施作', ordered && '家具軟裝由設計師照選好的款式訂購', own && '您自己買的，請照選好的款式買'].filter(Boolean)
  const later = built || ordered ? '之後要更換，設計師會另外新增一筆請您確認，可能需要追加費用。' : '之後想換別款，請先跟設計師說，免得尺寸不合。'
  return `確認後${parts.join('；')}；${later}`
}

export function submitHint({ options, picked, answered, rejected, kept }: { options: Chosen[]; picked: Chosen[]; answered: number; rejected: number; kept: number }): string {
  if (kept > 0 && kept === answered) {
    return keepingOriginal
  }
  if (answered > 0 && rejected === answered) {
    return askingForOthers
  }
  const confirmed = whatHappens(picked.length > 0 ? picked : options)
  return rejected > 0 ? `${confirmed}不喜歡的項目，設計師會再找新的給您。` : confirmed
}
