import { useState } from 'react'
import SignatureImage from '../SignatureImage.tsx'
import type { ShareView } from '../../api/types.ts'
import { warrantyPath, warrantyPlace } from '../../lib/afterAcceptance.ts'
import { leftToSign } from '../../lib/acceptanceItems.ts'
import { loadDefectDraft, waitsForAnswer } from '../../lib/clientDefects.ts'
import { formatDateTime } from '../../lib/format.ts'
import { formatPlanDay } from '../../lib/plannedDates.ts'
import { useProgressVisit } from '../../lib/progressVisit.ts'
import { useShareConfirm } from '../../lib/sharedPage.ts'
import AcceptanceItems from './AcceptanceItems.tsx'
import BackToProgress from './BackToProgress.tsx'
import ConfirmForm from './ConfirmForm.tsx'
import DefectReportForm from './DefectReportForm.tsx'
import NextStep from './NextStep.tsx'
import OwnDefectReports from './OwnDefectReports.tsx'
import TellDesigner from './TellDesigner.tsx'
import type { UpdateProps } from './updateProps.ts'
import '../../styles/defect-reports.css'
import { shareSignatureUrl } from '../../api/shareUrls.ts'

type Acceptance = NonNullable<ShareView['acceptance']>

type RepairEntryProps = { visited: string; progressToken?: string; warrantyEndsOn?: string }

function RepairEntry({ visited, progressToken, warrantyEndsOn }: RepairEntryProps) {
  if (visited) {
    return <BackToProgress token={visited} place={warrantyPlace(warrantyEndsOn)} className="button button--secondary" label="看保固與報修" />
  }
  if (progressToken) {
    return (
      <a className="button button--primary no-print" href={warrantyPath(progressToken, warrantyEndsOn)}>
        看保固與報修
      </a>
    )
  }
  return <TellDesigner about="驗收過的地方" asks="有東西要修" label="要報修，用 LINE 跟設計師說" />
}

function AcceptanceNextSteps({ warrantyEndsOn, progressToken }: { warrantyEndsOn?: string; progressToken?: string }) {
  const { token: visited } = useProgressVisit()
  return (
    <section className="card stack" aria-labelledby="acceptance-next-title">
      <h2 id="acceptance-next-title">接下來</h2>
      <ul className="next-steps">
        <li>如果還有點交清單、尾款或結算單，設計師會用 LINE 傳連結給您。</li>
        {warrantyEndsOn && <li>保固到 {formatPlanDay(warrantyEndsOn)}。</li>}
        <li>{progressToken ? '之後有東西要修，打開進度頁拍照報修。' : '之後有東西要修，直接用 LINE 跟設計師說。'}</li>
      </ul>
      <RepairEntry visited={visited} progressToken={progressToken} warrantyEndsOn={warrantyEndsOn} />
    </section>
  )
}

type AcceptanceViewProps = UpdateProps & { acceptance: Acceptance; progressToken?: string }

function AcceptanceView({ token, acceptance, progressToken, onUpdated }: AcceptanceViewProps) {
  const confirm = useShareConfirm(token)
  const [reporting, setReporting] = useState(() => loadDefectDraft(token) !== null)
  const reports = acceptance.reports ?? []
  const waiting = reports.filter(waitsForAnswer).length
  const formOpen = Boolean(acceptance.canReport) && reporting
  return (
    <section className="stack">
      {acceptance.cancelledAt && <p className="notice">您先前的驗收簽名已在 {formatDateTime(acceptance.cancelledAt)} 取消，全部完成後請再簽一次。</p>}
      {(acceptance.items.length > 0 || waiting === 0) && <AcceptanceItems token={token} items={acceptance.items} />}
      <OwnDefectReports token={token} reports={reports} onUpdated={onUpdated} />
      {formOpen && <DefectReportForm token={token} rooms={acceptance.rooms ?? []} onUpdated={onUpdated} onClose={() => setReporting(false)} />}
      {acceptance.canReport && !reporting && (
        <section className="stack no-print" aria-labelledby="more-defects-title">
          <h2 id="more-defects-title">還有要修的地方？</h2>
          <button type="button" className="button button--secondary" onClick={() => setReporting(true)}>
            {loadDefectDraft(token) ? '繼續寫還沒送出的那一處' : '拍照圈給設計師'}
          </button>
        </section>
      )}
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
      ) : waiting > 0 ? (
        <p className="notice">您圈的 {waiting} 處還在等設計師回覆，都回覆後就能在這裡簽認驗收。</p>
      ) : acceptance.items.some(({ status }) => status === 'open') ? (
        <p className="hint">{leftToSign(acceptance.items)}</p>
      ) : formOpen ? null : (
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
