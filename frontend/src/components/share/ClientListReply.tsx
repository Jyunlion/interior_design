import { type FormEvent, useId, useState } from 'react'
import type { ShareView } from '../../api/types.ts'
import { askChangeLabel, confirmLabel, maxListAsk } from '../../lib/clientList.ts'
import { useReloadWhenChanged } from '../../lib/sharedPage.ts'
import { maxSignerNameLength, useSignerName } from '../../lib/signerName.ts'
import { useFieldError } from '../../lib/useFieldError.ts'
import ErrorText from '../ErrorText.tsx'
import { errorMessage } from '../../api/request.ts'

type Props = {
  listName: string
  hint: string
  first: boolean
  settled?: number
  notes: number
  additions: number
  unopened: string[]
  onOpenRooms: () => void
  message: string
  onMessage: (message: string) => void
  onConfirm: (name: string) => Promise<ShareView>
  onAskChange: (name: string, message: string) => Promise<ShareView>
  onUpdated: (view: ShareView) => void
}

function ClientListReply({ listName, hint, first, settled, notes, additions, unopened, onOpenRooms, message, onMessage, onConfirm, onAskChange, onUpdated }: Props) {
  const reloadWhenChanged = useReloadWhenChanged()
  const unopenedId = useId()
  const [name, setName, rememberName] = useSignerName()
  const [explaining, setExplaining] = useState(Boolean(message))
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const field = useFieldError<'name' | 'message'>()
  const writesMessage = explaining && notes === 0
  const nothingToSend = !first && additions + notes === 0

  async function send(call: (name: string) => Promise<ShareView>) {
    if (!name.trim()) {
      setError('')
      field.fail('name', '請輸入您的姓名')
      return
    }
    setBusy(true)
    try {
      const view = await call(name.trim())
      rememberName(name)
      setError('')
      onUpdated(view)
    } catch (failure) {
      const reloaded = await reloadWhenChanged(failure)
      if (reloaded) {
        rememberName(name)
      }
      setError(reloaded ? '' : errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  function askChange() {
    if (notes > 0) {
      void send((signer) => onAskChange(signer, message.trim()))
    } else {
      setExplaining(true)
    }
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!writesMessage) {
      return
    }
    if (!message.trim() && additions === 0) {
      field.fail('message', '請寫下哪裡要改')
      return
    }
    void send((signer) => onAskChange(signer, message.trim()))
  }

  const nothingDecided = settled === 0
  const confirmChoice = { label: confirmLabel(listName, first, additions, notes, settled), choose: () => void send(onConfirm), disabled: nothingToSend }
  const askChoice = { label: askChangeLabel, choose: askChange, disabled: false }

  const hasMainChoice = !nothingDecided || notes + additions > 0
  const choices = notes > 0 ? [askChoice, confirmChoice] : [confirmChoice, askChoice]

  return (
    <form className="stack card no-print" onSubmit={handleSubmit} aria-label={`回覆${listName}`}>
      {!writesMessage && !nothingDecided && <p className="hint">{hint}</p>}
      <div className="stack">
        <label className="field">
          <span>您的姓名</span>
          <input
            className="input"
            value={name}
            onChange={(event) => {
              setName(event.target.value)
              field.clear('name')
            }}
            maxLength={maxSignerNameLength}
            autoComplete="name"
            {...field.control('name')}
          />
        </label>
        <ErrorText message={field.message('name')} id={field.errorId('name')} />
      </div>
      {writesMessage ? (
        <>
          <div className="stack">
            <label className="field">
              <span>哪裡要改</span>
              <textarea
                className="input"
                rows={3}
                maxLength={maxListAsk}
                value={message}
                autoFocus
                onChange={(event) => {
                  onMessage(event.target.value)
                  field.clear('message')
                }}
                {...field.control('message')}
              />
            </label>
            <ErrorText message={field.message('message')} id={field.errorId('message')} />
          </div>
          <ErrorText message={error} />
          <button type="submit" className="button button--primary" disabled={busy}>
            送出，請設計師修改
          </button>
          <button
            type="button"
            className="button button--quiet"
            onClick={() => {
              onMessage('')
              setExplaining(false)
              field.clear('message')
            }}
          >
            取消
          </button>
        </>
      ) : (
        <>
          <ErrorText message={error} />
          {unopened.length > 0 && (
            <div className="client-unopened">
              <p id={unopenedId}>
                還有 {unopened.length} 間沒打開看過：{unopened.join('、')}
              </p>
              <button type="button" className="button button--quiet button--small" onClick={onOpenRooms}>
                打開來看
              </button>
            </div>
          )}
          {notes > 0 && <p>您寫了 {notes} 項備註{!nothingDecided && '，請選一個'}：</p>}
          {nothingToSend && !nothingDecided && <p className="text-warning">還沒寫要補充的內容。</p>}
          {(nothingDecided ? [askChoice] : choices).map(({ label, choose, disabled }, position) => (
            <button key={label} type="button" className={`button ${position === 0 && hasMainChoice ? 'button--primary' : 'button--secondary'}`} disabled={busy || disabled} aria-describedby={unopened.length > 0 ? unopenedId : undefined} onClick={choose}>
              {label}
            </button>
          ))}
        </>
      )}
    </form>
  )
}

export default ClientListReply
