const asksSomeone = /(跟|和|與|問|給|等|讓|找|告訴|經|請|拿給)(我|設計師|屋主|業主)|先問|詢問|通知|告知|回報|聯絡|聯繫|打電話|電話確認|報備/
const crewConduct = /每天|每日|當天|收工|下班|離場|隨手|清走|帶走|垃圾|打掃|關水|關電|斷水|斷電|抽菸|吸菸|抽煙|吸煙|檳榔|喝酒|飲酒|準時|遲到|午休|施工時間|安全帽|音量|放音樂|停車|叫料|下單|鎖門|拍照|傳照片|保持.*(乾淨|整潔|清潔)/
const onlyIfUnsure = /疑問|有問題|不確定|要改|如果|遇到|^若|跟?圖面?.*(不同|不一樣|不符|對不上)/
const leansOnTheClauseBefore = /^(並|再|才|就|也|否則|不然|以免|避免|方便|確認)/

export const standardsPerTrade = 5

const clausesOf = (standard: string) =>
  standard
    .split(/[，,；;。]/)
    .map((clause) => clause.trim())
    .filter(Boolean)

const isForTheCrew = (clause: string) => asksSomeone.test(clause) || crewConduct.test(clause) || onlyIfUnsure.test(clause)

export function whatToCheck(standard: string): string {
  const kept: string[] = []
  let droppedBefore = false
  for (const clause of clausesOf(standard)) {
    droppedBefore = isForTheCrew(clause) || (droppedBefore && leansOnTheClauseBefore.test(clause))
    if (!droppedBefore) {
      kept.push(clause)
    }
  }
  return kept.join('，')
}

const forbids = /不要|不能|不可|不得|禁止|勿|別/
const orderWords = /(主要|重要|需要|優先|預先|事先)|一定要|務必|必須|記得|應該|先做|先|要/g

export function whatWasSeen(check: string): string {
  const [seen = ''] = clausesOf(check)
  return forbids.test(seen) ? '' : seen.replace(orderWords, (_word, whole?: string) => whole ?? '').trim()
}
