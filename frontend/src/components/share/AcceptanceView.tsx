import { shareSignatureUrl } from '../../api/client.ts'
import SignatureImage from '../SignatureImage.tsx'
import type { ShareView } from '../../api/types.ts'
import { leftToSign } from '../../lib/acceptanceItems.ts'
import { formatDateTime } from '../../lib/format.ts'
import { formatPlanDay } from '../../lib/plannedDates.ts'
import { useProgressVisit } from '../../lib/progressVisit.ts'
import { useShareConfirm } from '../../lib/sharedPage.ts'
import AcceptanceItems from './AcceptanceItems.tsx'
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
  return (
    <section className="stack">
      {acceptance.cancelledAt && <p className="notice">您先前的驗收簽名已在 {formatDateTime(acceptance.cancelledAt)} 取消，全部完成後請再簽一次。</p>}
      <AcceptanceItems token={token} items={acceptance.items} />
      {acceptance.acceptedAt ? (
        <>
          <p className="notice">
            {acceptance.acceptedBy} 已於 {formatDateTime(acceptance.acceptedAt)} 簽認驗收完成
          </p>
          {acceptance.signed && <SignatureImage src={shareSignatureUrl(token)} name={acceptance.acceptedBy} />}
          <NextStep />
          <AcceptanceNextSteps warrantyEndsOn={acceptance.warrantyEndsOn} progressToken={progressToken} />
        </>
      ) : acceptance.unfinished ? (
        <p className="hint">{acceptance.unfinished === 'not_started' ? '還沒開工，全部完成後可以在這裡簽認驗收。' : '工程還在進行，全部完成後可以在這裡簽認驗收。'}</p>
      ) : acceptance.items.some(({ status }) => status === 'open') ? (
        <p className="hint">{leftToSign(acceptance.items)}</p>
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
