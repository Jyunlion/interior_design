import { unbrokenMoney } from './format.ts'

type Details = { pay: number | null; perDay: boolean; fromLast: boolean; note: string; standards: number; photos: number }

export function visitDetailsSummary({ pay, perDay, fromLast, note, standards, photos }: Details): string {
  const set = [
    pay !== null && `${perDay ? '點工每工' : '包工'} ${unbrokenMoney(pay)}${fromLast ? '（上次的）' : ''}`,
    note.trim(),
    standards > 0 && `要求 ${standards} 條`,
    photos > 0 && `拍照 ${photos} 項`,
  ].filter(Boolean)
  return set.length > 0 ? set.join('・') : '還沒填'
}
