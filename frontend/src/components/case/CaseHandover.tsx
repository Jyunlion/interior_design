import { useEffect, useRef, useState, type FormEvent } from 'react'
import { deleteThenReload } from '../../lib/deleteThenReload.ts'
import { Link, useLocation } from 'react-router'
import { api } from '../../api/client.ts'
import type { Case, CaseHandover as CaseHandoverData, HandoverItem, HandoverItemInput } from '../../api/types.ts'
import { daysWaitingSince, waitedTooLong } from '../../lib/clientReminders.ts'
import { formatNearDateTime, formatShortDateTime, todayInTaipei } from '../../lib/format.ts'
import {
  emptyHandoverItem,
  handoverAnchor,
  handoverItemLabel,
  handoverMessage,
  handoverReminderMessage,
  maxHandoverName,
  maxHandoverNote,
  maxHandoverQuantity,
  quickAddChoices,
  receivedCount,
} from '../../lib/handover.ts'
import { glideTo } from '../../lib/reveal.ts'
import { shareUrl } from '../../lib/share.ts'
import { siteKeysAnchor, caseFormPath } from '../../lib/casePlaces.ts'
import { keyTotals, notYetBack } from '../../lib/siteKeys.ts'
import { useLoaded } from '../../lib/useLoaded.ts'
import { differs, useGuardedClose, useGuardedSend, useUnsavedEdit } from '../../lib/unsavedEdits.ts'
import { useFreshLoad } from '../../lib/useFreshLoad.ts'
import ClientWaitReminder from '../ClientWaitReminder.tsx'
import ErrorText from '../ErrorText.tsx'
import { HandoverIcon, HandoverPhoto } from '../HandoverPicture.tsx'
import HeldRetentionLine from '../HeldRetentionLine.tsx'
import OpenedForm from '../OpenedForm.tsx'
import PhotoUploader from '../PhotoUploader.tsx'
import ShareActions from '../ShareActions.tsx'
import SignatureImage from '../SignatureImage.tsx'
import { useRowMenu } from '../useRowMenu.tsx'
import { casePageApi } from '../../api/casePage.ts'
import { punchApi } from '../../api/punch.ts'
import { signatureUrl, photoUrl } from '../../api/fileUrls.ts'
import { errorMessage } from '../../api/request.ts'
import '../../styles/handover-steps.css'
import '../../styles/acceptance-steps.css'
import ActionBar from '../ActionBar.tsx'
import { recordLinkSent } from '../../lib/sentLinks.ts'

type Props = { caseData: Case; shown?: boolean; leads?: boolean; onLoaded?: (handover: CaseHandoverData) => void }

type FormProps = {
  caseId: number
  initial?: HandoverItemInput
  submitLabel: string
  onSubmit: (input: HandoverItemInput) => Promise<boolean>
  onCancel: () => void
  keepsOpen?: boolean
}

function HandoverForm({ caseId, initial = emptyHandoverItem, submitLabel, onSubmit, onCancel, keepsOpen = false }: FormProps) {
  const [input, setInput] = useState<HandoverItemInput>(initial)
  const [busy, setBusy] = useState(false)
  const [photosPending, setPhotosPending] = useState(0)
  const [round, setRound] = useState(0)
  const form = useRef<HTMLFormElement>(null)
  const quantityValid = Number.isInteger(input.quantity) && input.quantity >= 1 && input.quantity <= maxHandoverQuantity

  async function store(): Promise<boolean> {
    setBusy(true)
    const saved = await onSubmit({ ...input, name: input.name.trim(), note: input.note.trim() })
    setBusy(false)
    if (saved && keepsOpen) {
      setInput(emptyHandoverItem)
      setRound((current) => current + 1)
    }
    return saved
  }

  const finish = useGuardedClose(form, onCancel)

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    void store()
  }

  const complete = photosPending === 0 && input.name.trim() !== '' && quantityValid
  useUnsavedEdit({ dirty: differs(input, initial), what: `點交品項 ${input.name.trim()}`.trim(), save: async () => complete && !busy && store(), element: form })

  return (
    <form ref={form} className="card stack" onSubmit={handleSubmit}>
      <div className="grid-2">
        <label className="field">
          <span>品項</span>
          <input
            className="input"
            placeholder="例：後陽台門鑰匙"
            maxLength={maxHandoverName}
            value={input.name}
            onChange={(e) => setInput({ ...input, name: e.target.value })}
          />
        </label>
        <label className="field">
          <span>數量</span>
          <input
            className="input"
            type="number"
            inputMode="numeric"
            min={1}
            max={maxHandoverQuantity}
            value={Number.isNaN(input.quantity) ? '' : input.quantity}
            onChange={(e) => setInput({ ...input, quantity: e.target.valueAsNumber })}
          />
        </label>
      </div>
      <label className="field">
        <span>備註（選填）</span>
        <input
          className="input"
          placeholder="例：含 2 個磁扣、剩餘磁磚 3 箱放儲藏室"
          maxLength={maxHandoverNote}
          value={input.note}
          onChange={(e) => setInput({ ...input, note: e.target.value })}
        />
      </label>
      <PhotoUploader
        key={round}
        caseId={caseId}
        photoIds={input.photoId ? [input.photoId] : []}
        onChange={(change) => setInput((current) => ({ ...current, photoId: change(current.photoId ? [current.photoId] : []).at(-1) ?? null }))}
        onPendingChange={setPhotosPending}
        addLabel="加照片（選填）"
        alt="點交品項照片"
      />
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary" onClick={keepsOpen ? () => finish() : onCancel}>
          {keepsOpen ? '完成' : '取消'}
        </button>
        <button type="submit" className="button button--primary" disabled={busy || !complete}>
          {submitLabel}
        </button>
      </div>
    </form>
  )
}

type RowProps = {
  caseId: number
  item: HandoverItem
  locked: boolean
  run: (action: () => Promise<unknown>) => Promise<boolean>
}

function HandoverRow({ caseId, item, locked, run }: RowProps) {
  const [editing, setEditing] = useState(false)
  const label = handoverItemLabel(item)
  const { menu, confirm } = useRowMenu({
    subject: label,
    bare: true,
    actions: [{ label: '編輯', onSelect: () => setEditing(true) }],
    remove: { label, consequence: '業主的點交清單也不會再列出。', onDelete: deleteThenReload(run, () => punchApi.deleteHandoverItem(item.id)) },
  })

  if (editing) {
    return (
      <li className="group__item">
        <HandoverForm
          caseId={caseId}
          initial={{ name: item.name, quantity: item.quantity, note: item.note, photoId: item.photoId }}
          submitLabel="儲存"
          onCancel={() => setEditing(false)}
          onSubmit={async (input) => {
            const saved = await run(() => punchApi.updateHandoverItem(item.id, input))
            if (saved) {
              setEditing(false)
            }
            return saved
          }}
        />
      </li>
    )
  }

  return (
    <li className="group__item handover-row handover-row--listed">
      {item.photoId ? <HandoverPhoto item={item} srcFor={photoUrl} /> : <HandoverIcon name={item.name} />}
      <span className="handover-row__text">
        <span className="group__title">{label}</span>
        {item.note && <span className="pre-wrap muted">{item.note}</span>}
        {item.receivedAt && <span className="handover-row__received">✓ 業主已收到</span>}
      </span>
      {!locked && menu}
      {confirm}
    </li>
  )
}

const handoverSteps = ['列品項', '業主勾選', '簽收']

function currentHandoverStep({ signedAt, sharedAt, items }: CaseHandoverData): number {
  if (signedAt) {
    return handoverSteps.length
  }
  return !sharedAt || items.length === 0 ? 0 : receivedCount(items) < items.length ? 1 : 2
}

function HandoverSteps({ current }: { current: number }) {
  return (
    <ol className="handover-steps handover-steps--inner" aria-label="點交三步驟">
      {handoverSteps.map((step, index) => (
        <li key={step} className={index < current ? 'handover-steps__step handover-steps__step--done' : 'handover-steps__step'} aria-current={index === current ? 'step' : undefined}>
          <span className="handover-steps__mark" aria-hidden="true">
            {index < current ? '✓' : index + 1}
          </span>
          {step}
          {index < current && <span className="visually-hidden">（完成）</span>}
        </li>
      ))}
    </ol>
  )
}

function CaseHandover({ caseData, shown = true, leads = true, onLoaded }: Props) {
  const [data, setData] = useState<CaseHandoverData | null>(null)
  const [error, setError] = useState('')
  const [adding, setAdding] = useState('')
  const [writing, setWriting] = useState(false)
  const [keysStayOut, setKeysStayOut] = useState(false)
  const section = useRef<HTMLElement>(null)
  const targeted = useLocation().hash === `#${handoverAnchor}`
  const [linkCreated, setLinkCreated] = useState(false)
  const loaded = data !== null
  const keys = useLoaded(`keys:${caseData.id}`, () => casePageApi.listCaseKeys(caseData.id))

  const { load, changed } = useFreshLoad(
    caseData.id,
    () => casePageApi.caseHandover(caseData.id),
    (result) => {
      setData(result)
      setError('')
    },
    (failure) => setError(errorMessage(failure)),
  )

  useEffect(() => {
    if (data) {
      onLoaded?.(data)
    }
  }, [data, onLoaded])

  useEffect(() => {
    if (targeted && loaded) {
      glideTo(section.current, { block: 'start' })
    }
  }, [targeted, loaded])

  async function run(action: () => Promise<unknown>): Promise<boolean> {
    try {
      await action()
      setError('')
      load()
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      return false
    }
  }

  async function quickAdd(name: string, quantity = 1) {
    setAdding(name)
    await run(() => punchApi.createHandoverItem(caseData.id, { ...emptyHandoverItem, name, quantity }))
    setAdding('')
  }

  const createLink = useGuardedSend(async () => {
    try {
      const { token } = await punchApi.handoverLink(caseData.id)
      setData((current) => current && { ...current, token })
      changed()
      setLinkCreated(true)
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    }
  })

  async function recordReminder() {
    try {
      const reminder = await api.recordHandoverReminder(caseData.id)
      setData((current) => current && { ...current, lastRemindedAt: reminder.lastRemindedAt ?? null, remindCount: reminder.remindCount })
      changed()
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  if (!data) {
    return <ErrorText message={error} />
  }
  const locked = Boolean(data.signedAt)
  const received = receivedCount(data.items)
  const pending = data.items.length - received
  const waitingDays = data.sharedAt ? daysWaitingSince(data.sharedAt, todayInTaipei()) : 0
  const registered = keyTotals(keys.value ?? [])
  const listedNames = data.items.map(({ name }) => name.trim())
  const keysToAdd = locked ? [] : registered.filter(({ name }) => !listedNames.includes(name))
  const choices = quickAddChoices(data.items).filter((name) => !keysToAdd.some((key) => key.name === name))
  const keysOut = locked ? '' : notYetBack(keys.value ?? [])

  return (
    <section ref={section} id={handoverAnchor} className="card stack handover" aria-labelledby="case-handover-title">
      <h2 id="case-handover-title" className="visually-hidden">
        交屋點交
      </h2>
      <HandoverSteps current={currentHandoverStep(data)} />
      {data.signedAt && (
        <>
          <p className="notice">
            {data.signedBy} 已於 {formatNearDateTime(data.signedAt)} 簽收 {data.items.length} 項，清單已鎖定。
          </p>
          {data.signed && <SignatureImage src={signatureUrl('handover', caseData.id)} name={data.signedBy} />}
          {data.heldRetention && <HeldRetentionLine held={data.heldRetention} left="還沒收" when="可以請款" />}
        </>
      )}
      {!locked && data.token && data.items.length > 0 && (
        <p className={pending > 0 && data.sharedAt ? 'muted' : 'text-warning'}>
          業主已勾 {received}／{data.items.length} 項{pending === 0 && '，等業主簽名'}・
          {data.openedAt ? `業主 ${formatShortDateTime(data.openedAt)} 看過` : data.sharedAt ? '業主還沒開連結' : '連結還沒傳給業主'}
        </p>
      )}
      {!locked && data.token && data.items.length > 0 && waitedTooLong(waitingDays) && (
        <ClientWaitReminder
          label="點交簽收提醒"
          waiting={`點交連結傳出 ${waitingDays} 天，業主還沒簽收`}
          message={handoverReminderMessage(caseData, pending, shareUrl(data.token))}
          lastRemindedAt={data.lastRemindedAt}
          remindCount={data.remindCount}
          onRemind={() => void recordReminder()}
        />
      )}
      {data.items.length > 0 && (
        <ul className="group">
          {data.items.map((item) => (
            <HandoverRow key={item.id} caseId={caseData.id} item={item} locked={locked} run={run} />
          ))}
        </ul>
      )}
      {!locked && (
        <>
          {keysOut && (
            <div className="notice notice--warning stack">
              <span>{keysOut}</span>
              <div className="button-row">
                <Link className="button button--secondary button--small" to={`/cases/${caseData.id}?tab=schedule#${siteKeysAnchor}`}>
                  去收回 ›
                </Link>
                {data.items.length > 0 && !keysStayOut && (
                  <button type="button" className="button button--quiet button--small" onClick={() => setKeysStayOut(true)}>
                    先不收，照樣給業主簽收
                  </button>
                )}
              </div>
            </div>
          )}
          {keysToAdd.length > 0 && (
            <div className="stack">
              <p className="hint">工地鑰匙（照登記的數量帶入）</p>
              <div className="chip-row">
                {keysToAdd.map(({ name, quantity }) => (
                  <button key={name} type="button" className="chip-link" disabled={adding !== ''} onClick={() => void quickAdd(name, quantity)}>
                    <HandoverIcon name={name} small />＋ {handoverItemLabel({ name, quantity })}
                  </button>
                ))}
              </div>
            </div>
          )}
          {choices.length > 0 && (
            <div className="stack">
              <p className="hint">常用品項</p>
              <div className="chip-row">
                {choices.map((name) => (
                  <button key={name} type="button" className="chip-link" disabled={adding !== ''} onClick={() => void quickAdd(name)}>
                    <HandoverIcon name={name} small />＋ {name}
                  </button>
                ))}
              </div>
            </div>
          )}
          {writing ? (
            <OpenedForm label="自己填品項">
              <HandoverForm keepsOpen caseId={caseData.id} submitLabel="加入點交清單" onCancel={() => setWriting(false)} onSubmit={(input) => run(() => punchApi.createHandoverItem(caseData.id, input))} />
            </OpenedForm>
          ) : (
            <button type="button" className="button button--secondary" onClick={() => setWriting(true)}>
              自己填品項
            </button>
          )}
          {data.items.length > 0 && <p className="hint">業主簽收後，清單就不能再改。</p>}
          {data.items.length > 0 && (!keysOut || keysStayOut) &&
            (data.token ? (
              <ShareActions
                reveal={linkCreated}
                token={data.token}
                title="點交連結"
                message={handoverMessage(caseData, data.items)}
                onShared={() => void run(() => recordLinkSent(data.token))}
              />
            ) : (
              shown && (
                <ActionBar>
                  <button type="button" className={`button acceptance-steps__send ${leads && !writing ? 'button--primary' : 'button--secondary'}`} onClick={() => createLink()}>
                    點交連結給業主
                  </button>
                </ActionBar>
              )
            ))}
          <div className="handover-links">
            <Link className="button button--quiet button--small" to={caseFormPath(caseData.id, 'warranty')}>
              保固卡設定
            </Link>
            <Link className="button button--quiet button--small" to="/studio/care-guides">
              保養須知
            </Link>
          </div>
        </>
      )}
      <ErrorText message={error} />
    </section>
  )
}

export default CaseHandover
