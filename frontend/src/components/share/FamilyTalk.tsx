import { useState, type FormEvent } from 'react'
import { commentOf, familyComments, maxFamilyComment } from '../../lib/family.ts'
import type { Family } from '../../lib/useFamily.ts'
import ErrorText from '../ErrorText.tsx'
import FamilyWords from '../FamilyWords.tsx'

type Props = { family: Family; title: string; selectionIds?: number[]; onSay: (comment: string) => Promise<boolean> }

function FamilyTalk({ family: { member, opinions }, title, selectionIds, onSay }: Props) {
  const [draft, setDraft] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const own = commentOf(opinions, member, selectionIds)

  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    const said = await onSay((draft ?? '').trim())
    setBusy(false)
    if (said) {
      setDraft(null)
    }
  }

  return (
    <>
      <FamilyWords comments={familyComments(opinions, selectionIds)} />
      {member && draft === null && (
        <button type="button" className="button button--quiet button--small" aria-label={`${own ? '改我說的話' : '＋ 跟家人說一句'}：${title}`} onClick={() => setDraft(own)}>
          {own ? '改我說的話' : '＋ 跟家人說一句'}
        </button>
      )}
      {member && draft !== null && (
        <form className="family-write" onSubmit={(event) => void submit(event)}>
          <label className="field">
            <span>跟家人說一句（設計師也看得到）</span>
            <input className="input" value={draft} maxLength={maxFamilyComment} placeholder="例：這款比較好清" autoFocus onChange={(event) => setDraft(event.target.value)} />
          </label>
          <button type="submit" className="button button--secondary" disabled={busy || (!own && !draft.trim())}>
            {busy ? '儲存中…' : '存'}
          </button>
        </form>
      )}
    </>
  )
}

export function FamilyProblemText({ family: { problem, retry }, place }: { family: Family; place: string }) {
  if (problem?.place !== place) {
    return null
  }
  return (
    <div className="family-problem">
      <ErrorText message={`意見還沒存上。${problem.message}`} />
      <button type="button" className="button button--secondary button--small" onClick={retry}>
        再存一次
      </button>
    </div>
  )
}

export default FamilyTalk
