import type { SettlementRecord, SettlementTransfer as Transfer, Studio } from '../../api/types.ts'
import { formatDate, formatDateTime } from '../../lib/format.ts'
import { settlementConfirmHint } from '../../lib/settlement.ts'
import BankAccount from '../BankAccount.tsx'
import SettlementStatement from '../SettlementStatement.tsx'
import SignatureImage from '../SignatureImage.tsx'
import { useShareConfirm } from '../../lib/sharedPage.ts'
import ConfirmForm from './ConfirmForm.tsx'
import NextStep from './NextStep.tsx'
import SettlementTransfer from './SettlementTransfer.tsx'
import type { UpdateProps } from './updateProps.ts'
import { shareSignatureUrl } from '../../api/shareUrls.ts'

type Props = UpdateProps & { record: SettlementRecord; studio?: Studio; transfer?: Transfer }

const reportHint = '匯款後請按下方「我已匯款」，填好金額就會通知設計師。'
const confirmFirstHint = '確認結算金額後，匯款完成可在這裡按「我已匯款」通知設計師。'

function bankHint(record: SettlementRecord, transfer?: Transfer): string {
  if (!transfer) {
    return record.confirmedAt ? '' : confirmFirstHint
  }
  return transfer.reportable > 0 && transfer.reported === 0 && !transfer.dismissedReport ? reportHint : ''
}

function SettlementView({ token, record, studio, transfer, onUpdated }: Props) {
  const confirm = useShareConfirm(token)
  const { settlement } = record
  return (
    <section className="stack">
      <p className="muted">
        第 {record.version} 版・結算日期 {formatDate(record.issuedAt)}
      </p>
      {record.superseded && <p className="notice notice--warning">設計師已傳送新版結算單，這是舊版，請以新版為準。</p>}
      <SettlementStatement settlement={settlement} refunds={record.refunds} />
      {record.confirmedAt ? (
        <>
          <p className="notice">
            {record.confirmedBy} 已於 {formatDateTime(record.confirmedAt)} 確認這份結算單
          </p>
          {record.signed && <SignatureImage src={shareSignatureUrl(token)} name={record.confirmedBy} />}
          <NextStep />
        </>
      ) : record.changed ? (
        <p className="notice notice--warning">結算單內容已有更新，請等設計師傳送新版連結後再確認。</p>
      ) : (
        <ConfirmForm
          label="我確認結算金額"
          hint={settlementConfirmHint(settlement, record.refunds ?? [])}
          requireSignature
          onConfirm={confirm}
          onUpdated={onUpdated}
        />
      )}
      {!record.superseded && (settlement.dueNow > 0 || (transfer?.reportable ?? 0) > 0) && <BankAccount studio={studio} hint={bankHint(record, transfer)} />}
      {transfer && <SettlementTransfer token={token} transfer={transfer} onUpdated={onUpdated} />}
    </section>
  )
}

export default SettlementView
