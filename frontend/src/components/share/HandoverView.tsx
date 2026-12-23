import { useRef, useState } from 'react'
import { api, errorMessage, sharePhotoUrl, shareSignatureUrl, thumbUrl } from '../../api/client.ts'
import type { Handover, HandoverItem } from '../../api/types.ts'
import { formatDateTime } from '../../lib/format.ts'
import { handoverItemLabel } from '../../lib/handover.ts'
import ErrorText from '../ErrorText.tsx'
import SignatureImage from '../SignatureImage.tsx'
import { useProgressVisit } from '../../lib/progressVisit.ts'
import { useReloadWhenChanged, useSeenContent, useShareConfirm } from '../../lib/sharedPage.ts'
import ConfirmForm from './ConfirmForm.tsx'
import NextStep from './NextStep.tsx'
import type { UpdateProps } from './updateProps.ts'

function HandoverView({ token, handover, progressToken, onUpdated }: UpdateProps & { handover: Handover; progressToken?: string }) {
  const confirm = useShareConfirm(token)
  const cameFromProgress = Boolean(useProgressVisit().token)
  const seen = useSeenContent()
  const reloadWhenChanged = useReloadWhenChanged()
  const [ticks, setTicks] = useState<Record<number, boolean>>({})
  const [error, setError] = useState('')
  const queue = useRef<Promise<void>>(Promise.resolve())
  const locked = Boolean(handover.signedAt)
  const checked = (item: HandoverItem) => ticks[item.id] ?? Boolean(item.receivedAt)
  const received = handover.items.filter(checked).length
  const pending = handover.items.length - received
  const syncing = Object.keys(ticks).length > 0

  function settle(id: number, value: boolean) {
    setTicks((current) => {
      if (current[id] !== value) {
        return current
      }
      const rest = { ...current }
      delete rest[id]
      return rest
    })
  }

  function toggle(id: number, value: boolean) {
    setTicks((current) => ({ ...current, [id]: value }))
    queue.current = queue.current.then(async () => {
      try {
        onUpdated(await api.markHandoverReceived(token, id, value, seen))
        setError('')
      } catch (failure) {
        setError((await reloadWhenChanged(failure)) ? '' : errorMessage(failure))
      } finally {
        settle(id, value)
      }
    })
  }

  return (
    <section className="stack">
      {handover.items.length === 0 ? (
        <p className="muted">目前沒有要點交的品項。</p>
      ) : (
        <p className="muted">
          共 {handover.items.length} 項，已確認收到 {received} 項
        </p>
      )}
      <ul className="group">
        {handover.items.map((item) => (
          <li key={item.id} className="group__item handover-item">
            <label className="checkbox handover-item__check">
              <input
                type="checkbox"
                checked={checked(item)}
                disabled={locked}
                onChange={(event) => toggle(item.id, event.target.checked)}
              />
              <span className="group__title">{handoverItemLabel(item)}</span>
            </label>
            {item.note && <p className="pre-wrap muted">{item.note}</p>}
            {item.photoId && (
              <div className="photo-grid">
                <a href={sharePhotoUrl(token, item.photoId)} target="_blank" rel="noreferrer">
                  <img src={thumbUrl(sharePhotoUrl(token, item.photoId))} alt={`${item.name} 照片`} loading="lazy" />
                </a>
              </div>
            )}
          </li>
        ))}
      </ul>
      <ErrorText message={error} />
      {handover.signedAt ? (
        <>
          <p className="notice">
            {handover.signedBy} 已於 {formatDateTime(handover.signedAt)} 簽收以上 {handover.items.length} 項
          </p>
          {handover.signed && <SignatureImage src={shareSignatureUrl(token)} name={handover.signedBy} />}
          <NextStep />
          {progressToken && !cameFromProgress && (
            <div className="stack no-print">
              <a className="button button--primary" href={`/s/${progressToken}`}>
                查看保固卡與保養須知
              </a>
            </div>
          )}
        </>
      ) : pending > 0 || syncing ? (
        <p className="hint">全部勾完後在這裡簽名。有東西沒收到或數量不對，請直接跟設計師說。</p>
      ) : (
        handover.items.length > 0 && (
          <ConfirmForm
            label="我確認都收到了"
            hint="簽名代表您已收到以上品項與數量，簽收後清單不能再修改。"
            requireSignature
            onConfirm={confirm}
            onUpdated={onUpdated}
          />
        )
      )}
    </section>
  )
}

export default HandoverView
