import type { FoldTone } from '../components/share/ShareFold.tsx'
import { formatDate } from './format.ts'

export type Standing = { meta: string; tone?: FoldTone; text: string }

export function standingClass(tone?: FoldTone): string {
  if (!tone) {
    return 'muted'
  }
  return tone === 'todo' ? '' : 'text-danger'
}

type Confirmable = { confirmedAt: string | null; version?: number; revising?: boolean }

export function confirmedStanding({ confirmedAt, version, revising }: Confirmable, pending: number, words: { waiting: string; hold: string }, unfinished = 0): Standing {
  if (!confirmedAt) {
    return { meta: '業主還沒確認', tone: 'stop', text: words.waiting }
  }
  const confirmed = `業主 ${formatDate(confirmedAt)} 確認的第 ${version} 版`
  if (revising) {
    return { meta: '設計師正在修改', tone: 'revising', text: `設計師正在修改，${words.hold}。下面還是${confirmed}。` }
  }
  if (pending === 0 && unfinished > 0) {
    return { meta: `業主已確認，${unfinished} 項待定`, tone: 'todo', text: `${confirmed}，標紅字的還有沒定的地方` }
  }
  return pending > 0 ? { meta: `業主已確認，${pending + unfinished} 項待定`, tone: 'part', text: `${confirmed}，標紅字的還沒定案，先不要做` } : { meta: '業主已確認', text: confirmed }
}
