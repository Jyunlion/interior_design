import { sharePhotoUrl, shareSignatureUrl, thumbUrl } from '../../api/client.ts'
import SignatureImage from '../SignatureImage.tsx'
import type { ShareView } from '../../api/types.ts'
import { formatDateTime } from '../../lib/format.ts'
import { formatPlanDay } from '../../lib/plannedDates.ts'
import { useProgressVisit } from '../../lib/progressVisit.ts'
import { useShareConfirm } from '../../lib/sharedPage.ts'
import ConfirmForm from './ConfirmForm.tsx'
import NextStep from './NextStep.tsx'
import type { UpdateProps } from './updateProps.ts'

type Acceptance = NonNullable<ShareView['acceptance']>

function AcceptanceNextSteps({ warrantyEndsOn, progressToken }: { warrantyEndsOn?: string; progressToken?: string }) {
  const cameFromProgress = Boolean(useProgressVisit().token)
  return (
    <section className="card stack" aria-labelledby="acceptance-next-title">
      <h2 id="acceptance-next-title">接下來</h2>
      <ul className="next-steps">
        <li>如果還有點交清單、尾款或結算單，設計師會用 LINE 傳連結給您。</li>
        {warrantyEndsOn && <li>保固到 {formatPlanDay(warrantyEndsOn)}。</li>}
        <li>{progressToken ? '之後有東西要修，打開進度頁拍照報修。' : '之後有東西要修，直接用 LINE 跟設計師說。'}</li>
      </ul>
      {progressToken && !cameFromProgress && (
        <a className="button button--primary no-print" href={`/s/${progressToken}`}>
          看保固與報修
        </a>
      )}
    </section>
  )
}

type AcceptanceViewProps = UpdateProps & { acceptance: Acceptance; progressToken?: string }

function AcceptanceView({ token, acceptance, progressToken, onUpdated }: AcceptanceViewProps) {
  const confirm = useShareConfirm(token)
  const open = acceptance.items.filter((item) => item.status === 'open')
  return (
    <section className="stack">
      {acceptance.items.length === 0 && <p className="muted">目前沒有登記的缺失。</p>}
      {acceptance.items.length > 0 && (
        <p className="muted">
          共 {acceptance.items.length} 項，已改善 {acceptance.items.length - open.length} 項
        </p>
      )}
      <ul className="group">
        {acceptance.items.map((item) => (
          <li key={item.id} className={`group__item punch-item${item.status === 'fixed' ? ' punch-item--fixed' : ''}`}>
            <div className="row">
              <span className="group__title">{[item.location, item.trade].filter(Boolean).join('・') || '缺失'}</span>
              <span className={`badge ${item.status === 'fixed' ? 'badge--paid' : 'badge--warning'}`}>
                {item.status === 'fixed' ? '已改善' : '待改善'}
              </span>
            </div>
            <p className="pre-wrap punch-item__text">{item.description}</p>
            {item.photoIds.length > 0 && (
              <div className="photo-grid">
                {item.photoIds.map((id) => (
                  <a key={id} href={sharePhotoUrl(token, id)} target="_blank" rel="noreferrer">
                    <img src={thumbUrl(sharePhotoUrl(token, id))} alt="缺失照片" loading="lazy" />
                  </a>
                ))}
              </div>
            )}
          </li>
        ))}
      </ul>
      {acceptance.acceptedAt ? (
        <>
          <p className="notice">
            {acceptance.acceptedBy} 已於 {formatDateTime(acceptance.acceptedAt)} 簽認驗收完成
          </p>
          {acceptance.signed && <SignatureImage src={shareSignatureUrl(token)} name={acceptance.acceptedBy} />}
          <NextStep />
          <AcceptanceNextSteps warrantyEndsOn={acceptance.warrantyEndsOn} progressToken={progressToken} />
        </>
      ) : open.length > 0 ? (
        <p className="hint">還有 {open.length} 項待改善，全部完成後可以在這裡簽認驗收。</p>
      ) : (
        <ConfirmForm
          label="我確認驗收完成"
          hint="確認後代表您已檢查完工狀況並同意點交，保固期從今天開始計算。"
          requireSignature
          onConfirm={confirm}
          onUpdated={onUpdated}
        />
      )}
    </section>
  )
}

export default AcceptanceView
