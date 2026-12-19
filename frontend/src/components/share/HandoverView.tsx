import { useState } from 'react'
import { api, errorMessage, sharePhotoUrl, shareSignatureUrl, thumbUrl } from '../../api/client.ts'
import type { Handover } from '../../api/types.ts'
import { formatDateTime } from '../../lib/format.ts'
import { handoverItemLabel, receivedCount } from '../../lib/handover.ts'
import ErrorText from '../ErrorText.tsx'
import SignatureImage from '../SignatureImage.tsx'
import ConfirmForm from './ConfirmForm.tsx'
import type { UpdateProps } from './updateProps.ts'

function HandoverView({ token, handover, onUpdated }: UpdateProps & { handover: Handover }) {
  const [busy, setBusy] = useState<number | null>(null)
  const [error, setError] = useState('')
  const locked = Boolean(handover.signedAt)
  const received = receivedCount(handover.items)
  const pending = handover.items.length - received

  async function toggle(id: number, value: boolean) {
    setBusy(id)
    try {
      onUpdated(await api.markHandoverReceived(token, id, value))
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(null)
    }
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
                checked={Boolean(item.receivedAt)}
                disabled={locked || busy !== null}
                onChange={(event) => void toggle(item.id, event.target.checked)}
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
        </>
      ) : pending > 0 ? (
        <p className="hint">收到一項就勾一項；全部勾完後可以在這裡簽名，作為交屋紀錄。有東西沒收到或數量不對，請直接跟設計師說。</p>
      ) : (
        handover.items.length > 0 && (
          <ConfirmForm
            label="我確認都收到了"
            hint="簽名代表您已收到以上品項與數量，簽收後清單不能再修改。"
            requireSignature
            onConfirm={(name, signature) => api.confirmShare(token, name, { signature })}
            onUpdated={onUpdated}
          />
        )
      )}
    </section>
  )
}

export default HandoverView
