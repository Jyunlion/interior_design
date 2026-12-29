import { useState, type FormEvent } from 'react'
import { intakeApi } from '../../api/intakes.ts'
import type { ClientIntake } from '../../api/types.ts'
import { intakeMessage, intakeTitle } from '../../lib/clientIntakes.ts'
import { shareUrl } from '../../lib/share.ts'
import ErrorText from '../ErrorText.tsx'
import ShareActions from '../ShareActions.tsx'
import { useKeepTyping } from '../../lib/unsavedEdits.ts'
import { errorMessage } from '../../api/request.ts'
import SeenBy from '../SeenBy.tsx'

type Props = { onCreated: () => void; onClose?: () => void }

function CreateIntake({ onCreated, onClose }: Props) {
  const [label, setLabel] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [created, setCreated] = useState<ClientIntake | null>(null)

  const { form } = useKeepTyping({ value: [label, note], what: '需求調查的稱呼和備註' })

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    try {
      setCreated(await intakeApi.create({ label: label.trim(), note: note.trim() }))
      setLabel('')
      setNote('')
      setError('')
      onCreated()
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  function finish() {
    setCreated(null)
    onClose?.()
  }

  if (created) {
    return (
      <section className="card stack" aria-label="需求調查連結已產生">
        <ShareActions
          reveal
          token={created.token}
          tracked={false}
          title={`${intakeTitle(created)}的連結已產生，傳給對方填寫`}
          message={intakeMessage(created.label, shareUrl(created.token))}
          previewLabel="預覽對方畫面"
        />
        <button type="button" className="button button--quiet button--small" onClick={finish}>
          完成
        </button>
      </section>
    )
  }

  return (
    <form ref={form} className="card stack" onSubmit={handleSubmit} aria-label="產生需求調查連結">
      <p className="hint">成案前請潛在業主先填預算、坪數、屋況與需求。</p>
      <label className="field">
        <span>稱呼（選填，會出現在對方畫面）</span>
        <input className="input" value={label} maxLength={40} placeholder="例：王小姐" onChange={(e) => setLabel(e.target.value)} />
      </label>
      <label className="field">
        <span>
          備註（選填）
          <SeenBy who="me" />
        </span>
        <input className="input" value={note} maxLength={500} placeholder="例：朋友介紹、12/20 看屋" onChange={(e) => setNote(e.target.value)} />
      </label>
      <ErrorText message={error} />
      <button type="submit" className="button button--primary" disabled={busy}>
        產生需求調查連結
      </button>
      {onClose && (
        <button type="button" className="button button--quiet button--small" onClick={onClose}>
          取消
        </button>
      )}
    </form>
  )
}

export default CreateIntake
