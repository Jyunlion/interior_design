import { useState, type FormEvent } from 'react'
import { api, errorMessage, sharePhotoUrl } from '../../api/client.ts'
import type { ClientTodo } from '../../api/types.ts'
import { formatDay } from '../../lib/schedule.ts'
import { maxSignerNameLength, useSignerName } from '../../lib/signerName.ts'
import ErrorText from '../ErrorText.tsx'
import PhotoUploader from '../PhotoUploader.tsx'
import type { UpdateProps } from './updateProps.ts'

const maxClientTaskReplyLength = 200
const maxClientTaskPhotos = 3

type Props = UpdateProps & { todo: ClientTodo }

function ClientTaskItem({ token, todo, onUpdated }: Props) {
  const [name, setName, rememberName] = useSignerName()
  const [reply, setReply] = useState('')
  const [photoIds, setPhotoIds] = useState<number[]>([])
  const [photosPending, setPhotosPending] = useState(0)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!name.trim()) {
      setError('請輸入您的姓名')
      return
    }
    setBusy(true)
    try {
      rememberName(name)
      onUpdated(await api.completeClientTodo(token, todo.id ?? 0, { name: name.trim(), reply: reply.trim(), photoIds }))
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
          <span className={todo.overdue ? 'text-danger' : 'muted'}>
            請於 {formatDay(todo.dueOn)}前完成
            {todo.overdue && '・已逾期'}
          </span>
        )}
      </span>
      {open ? (
        <form className="stack no-print" onSubmit={handleSubmit}>
          <label className="field">
            <span>您的姓名</span>
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={maxSignerNameLength} autoComplete="name" />
          </label>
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
            upload={(file) => api.uploadSharePhoto(token, file)}
            srcFor={(id) => sharePhotoUrl(token, id)}
            photoIds={photoIds}
            onChange={(change) => setPhotoIds((ids) => change(ids).slice(0, maxClientTaskPhotos))}
            disabled={photoIds.length >= maxClientTaskPhotos}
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
