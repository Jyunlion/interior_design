import type { ClientCoverInput, ClientPhotoChoices } from '../../api/types.ts'
import { suggestedHomeTitle } from '../../lib/homeTitle.ts'
import { clientPhotoCaption } from '../../lib/progressPhotos.ts'
import { useKeepTyping } from '../../lib/unsavedEdits.ts'

const maxTitle = 30
const maxWords = 80
const maxCaption = 30

export type CoverWords = Pick<ClientCoverInput, 'title' | 'words' | 'caption'>

type Props = { choices: ClientPhotoChoices; words: CoverWords; saved: CoverWords; busy: boolean; onChange: (words: CoverWords) => void; onSave: () => Promise<boolean> }

function ClientCoverWords({ choices: { shown, caseName, clientName }, words, saved, busy, onChange, onSave }: Props) {
  const { form, submit } = useKeepTyping({ value: words, saved, what: '業主看到的文字', save: onSave })
  const suggested = suggestedHomeTitle(clientName)
  const change = (part: Partial<CoverWords>) => onChange({ ...words, ...part })
  return (
    <form ref={form} className="stack client-photo__words" aria-label="業主看到的文字" onSubmit={(event) => void submit(event)}>
      <label className="field">
        <span>標題</span>
        <input className="input" value={words.title} maxLength={maxTitle} placeholder={caseName} onChange={(event) => change({ title: event.target.value })} />
      </label>
      {suggested && words.title !== suggested && (
        <button type="button" className="chip-link client-photo__suggest" disabled={busy} onClick={() => change({ title: suggested })}>
          用「{suggested}」
        </button>
      )}
      <label className="field">
        <span>想對業主說的一句話（選填）</span>
        <textarea className="input" rows={2} value={words.words} maxLength={maxWords} placeholder="例：再等一個春天，就能在這裡吃早餐了" onChange={(event) => change({ words: event.target.value })} />
      </label>
      {shown && shown.source !== 'scheme' && (
        <label className="field">
          <span>照片說明（選填）</span>
          <input className="input" value={words.caption} maxLength={maxCaption} placeholder={clientPhotoCaption({ ...shown, caption: '' }) || '例：您家的客廳'} onChange={(event) => change({ caption: event.target.value })} />
        </label>
      )}
      <button type="submit" className="button button--primary button--block" disabled={busy}>
        儲存文字
      </button>
    </form>
  )
}

export default ClientCoverWords
