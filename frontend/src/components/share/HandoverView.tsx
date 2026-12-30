import { useCallback, useRef, useState } from 'react'
import type { Handover, HandoverItem, HeldRetention } from '../../api/types.ts'
import { warrantyCardId } from '../../lib/afterAcceptance.ts'
import { formatDateTime } from '../../lib/format.ts'
import { handoverItemLabel } from '../../lib/handover.ts'
import { glideTo } from '../../lib/reveal.ts'
import ErrorText from '../ErrorText.tsx'
import HeldRetentionLine from '../HeldRetentionLine.tsx'
import { HandoverIcon, HandoverPhoto } from '../HandoverPicture.tsx'
import SignatureImage from '../SignatureImage.tsx'
import { useProgressVisit } from '../../lib/progressVisit.ts'
import { useReloadWhenChanged, useSeenContent, useShareConfirm } from '../../lib/sharedPage.ts'
import ConfirmForm from './ConfirmForm.tsx'
import NextStep from './NextStep.tsx'
import PartsTape from './PartsTape.tsx'
import type { UpdateProps } from './updateProps.ts'
import { shareApi } from '../../api/share.ts'
import { shareSignatureUrl, sharePhotoUrl } from '../../api/shareUrls.ts'
import { errorMessage } from '../../api/request.ts'

function HandoverView({ token, handover, heldRetention, progressToken, onUpdated }: UpdateProps & { handover: Handover; heldRetention?: HeldRetention; progressToken?: string }) {
  const confirm = useShareConfirm(token)
  const cameFromProgress = Boolean(useProgressVisit().token)
  const seen = useSeenContent()
  const reloadWhenChanged = useReloadWhenChanged()
  const [ticks, setTicks] = useState<Record<number, boolean>>({})
  const [error, setError] = useState('')
  const queue = useRef<Promise<void>>(Promise.resolve())
  const tapped = useRef(false)
  const locked = Boolean(handover.signedAt)
  const checked = (item: HandoverItem) => ticks[item.id] ?? Boolean(item.receivedAt)
  const received = handover.items.filter(checked).length
  const pending = handover.items.length - received
  const syncing = Object.keys(ticks).length > 0

  const showSignature = useCallback((form: HTMLDivElement | null) => {
    if (tapped.current) {
      glideTo(form, { block: 'end' })
    }
  }, [])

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
    tapped.current = true
    setTicks((current) => ({ ...current, [id]: value }))
    queue.current = queue.current.then(async () => {
      try {
        onUpdated(await shareApi.markHandoverReceived(token, id, value, seen))
        setError('')
      } catch (failure) {
        setError((await reloadWhenChanged(failure)) ? '' : errorMessage(failure))
      } finally {
        settle(id, value)
      }
    })
  }

  if (handover.items.length === 0) {
    return (
      <section className="card stack">
        <h2>還沒有要點交的東西</h2>
        <p>交屋時設計師會列出鑰匙、遙控器這些東西，到時打開這個連結逐項打勾、簽收。</p>
      </section>
    )
  }

  return (
    <section className="stack">
      <section className="card stack" aria-label={`共 ${handover.items.length} 項，已收到 ${received} 項`}>
        <PartsTape
          parts={[
            { key: 'received', look: 'paid', name: '已收到', size: received, value: <strong>{received} 項</strong> },
            { key: 'pending', look: 'rest', name: '還沒勾', size: pending, value: <strong>{pending} 項</strong> },
          ]}
        />
      </section>
      <ul className="group">
        {handover.items.map((item) => (
          <li key={item.id} className="group__item handover-row">
            <HandoverPhoto item={item} srcFor={(id) => sharePhotoUrl(token, id)} />
            <label className="handover-row__check">
              {!item.photoId && <HandoverIcon name={item.name} />}
              <span className="handover-row__text">
                <span id={`handover-${item.id}`} className="group__title">
                  {handoverItemLabel(item)}
                </span>
                {item.note && (
                  <span id={`handover-note-${item.id}`} className="pre-wrap muted">
                    {item.note}
                  </span>
                )}
              </span>
              <input
                type="checkbox"
                aria-labelledby={`handover-${item.id}`}
                aria-describedby={item.note ? `handover-note-${item.id}` : undefined}
                checked={checked(item)}
                disabled={locked}
                onChange={(event) => toggle(item.id, event.target.checked)}
              />
            </label>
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
          {heldRetention && <HeldRetentionLine held={heldRetention} left="還沒付" when="再付" />}
          <NextStep />
          {progressToken && !cameFromProgress && (
            <div className="stack no-print">
              <a className="button button--primary" href={`/s/${progressToken}#${warrantyCardId}`}>
                查看保固卡與保養須知
              </a>
            </div>
          )}
        </>
      ) : pending > 0 || syncing ? (
        <>
          <p className="sign-here no-print">都勾完，在這裡簽名</p>
          <p className="hint">有東西沒收到或數量不對，請直接跟設計師說。</p>
        </>
      ) : (
        <div ref={showSignature}>
          <ConfirmForm label="我確認都收到了" hint="簽名代表您已收到以上品項與數量，簽收後清單不能再修改。" requireSignature onConfirm={confirm} onUpdated={onUpdated} />
        </div>
      )}
    </section>
  )
}

export default HandoverView
