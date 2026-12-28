import { useState, type FormEvent } from 'react'
import type { ClientTodo } from '../../api/types.ts'
import { clientTodoDueText } from '../../lib/clientTodoList.ts'
import { missingNameError, useSignerField } from '../../lib/signerName.ts'
import ErrorText from '../ErrorText.tsx'
import PhotoUploader from '../PhotoUploader.tsx'
import SignerNameField from './SignerNameField.tsx'
import type { UpdateProps } from './updateProps.ts'
import { shareApi } from '../../api/share.ts'
import { sharePhotoUrl } from '../../api/shareUrls.ts'
import { errorMessage } from '../../api/request.ts'

const maxClientTaskReplyLength = 200
const maxClientTaskPhotos = 3

type Props = UpdateProps & { todo: ClientTodo; onSent: (text: string) => void }

function ClientTaskItem({ token, todo, onUpdated, onSent }: Props) {
  const signer = useSignerField()
  const { name } = signer
  const [reply, setReply] = useState('')
  const [photoIds, setPhotoIds] = useState<number[]>([])
  const [photosPending, setPhotosPending] = useState(0)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!name.trim()) {
      setError(missingNameError(signer))
      return
    }
    setBusy(true)
    try {
      signer.remember(name)
      const view = await shareApi.completeClientTodo(token, todo.id ?? 0, { name: name.trim(), reply: reply.trim(), photoIds })
      onSent(`已告訴設計師：「${todo.title}」完成了。`)
      onUpdated(view)
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="group__item client-task stack">
      <span className="group__main">
        <span className="group__title">設計師請您</span>
        <span>{todo.title}</span>
        {todo.dueOn && (
          <span className={todo.overdue ? 'client-todos__passed' : 'muted'}>{clientTodoDueText(todo)}</span>
        )}
      </span>
      {open ? (
        <form className="stack no-print" onSubmit={handleSubmit}>
          <SignerNameField field={signer} />
          <label className="field">
            <span>想跟設計師說的話（選填）</span>
            <input
              className="input"
              value={reply}
              maxLength={maxClientTaskReplyLength}
              placeholder="例：選 B 款霧面灰"
              onChange={(e) => setReply(e.target.value)}
            />
          </label>
          <PhotoUploader
            onPendingChange={setPhotosPending}
            upload={(file) => shareApi.uploadSharePhoto(token, file)}
            srcFor={(id) => sharePhotoUrl(token, id)}
            photoIds={photoIds}
            onChange={(change) => setPhotoIds((ids) => change(ids).slice(0, maxClientTaskPhotos))}
            full={photoIds.length >= maxClientTaskPhotos}
            addLabel="附照片（選填，最多 3 張）"
            alt={`${todo.title} 的照片`}
          />
          <div className="button-row button-row--split">
            <button type="button" className="button button--secondary button--small" disabled={busy} onClick={() => setOpen(false)}>
              取消
            </button>
            <button type="submit" className="button button--primary button--small" disabled={busy || photosPending > 0}>
              送出，我完成了
            </button>
          </div>
          <ErrorText message={error} />
        </form>
      ) : (
        <div className="button-row no-print">
          <button type="button" className="button button--primary button--small" onClick={() => setOpen(true)}>
            我完成了
          </button>
        </div>
      )}
    </div>
  )
}

export default ClientTaskItem
