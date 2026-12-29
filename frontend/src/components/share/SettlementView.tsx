import type { SettlementRecord, SettlementTransfer as Transfer, Studio } from '../../api/types.ts'
import { formatDate, formatDateTime, formatMoney } from '../../lib/format.ts'
import { settlementConfirmHint } from '../../lib/settlement.ts'
import { paidStanding, signedDueNote, stillOwed } from '../../lib/settlementPaid.ts'
import { usePrinting } from '../../lib/usePrinting.ts'
import BankAccount from './BankAccount.tsx'
import SettlementStatement from '../SettlementStatement.tsx'
import SignatureImage from '../SignatureImage.tsx'
import { useShareConfirm } from '../../lib/sharedPage.ts'
import ConfirmForm from './ConfirmForm.tsx'
import NextStep from './NextStep.tsx'
import SettlementPaidCard from './SettlementPaidCard.tsx'
import SettlementTransfer from './SettlementTransfer.tsx'
import ShareFold from './ShareFold.tsx'
import type { UpdateProps } from './updateProps.ts'
import { shareSignatureUrl } from '../../api/shareUrls.ts'

type Props = UpdateProps & { record: SettlementRecord; studio?: Studio; transfer?: Transfer }

const reportHint = '匯款後請按下方「我已匯款」，填好金額就會通知設計師。'
const billFirstHint = '設計師傳請款給您後，匯款完成就能在這裡按「我已匯款」。'

function waitsForBill(record: SettlementRecord, transfer?: Transfer): boolean {
  return !record.superseded && !record.changed && stillOwed(record) > 0 && (transfer ? !transfer.lines.some((line) => line.due > 0) : !record.confirmedAt)
}

function bankHint(transfer?: Transfer): string {
  return transfer && transfer.reportable > 0 && transfer.reported === 0 && !transfer.dismissedReport ? reportHint : ''
}

function showsAccount(record: SettlementRecord, transfer?: Transfer): boolean {
  return !record.superseded && ((!record.changed && stillOwed(record) > 0) || (transfer?.reportable ?? 0) > 0)
}

function SignedStatement({ token, record }: { token: string; record: SettlementRecord }) {
  return (
    <>
      <SettlementStatement settlement={record.settlement} refunds={record.refunds} pastNote={signedDueNote(record)} />
      {record.confirmedAt && (
        <p className="notice">
          {record.confirmedBy} 已於 {formatDateTime(record.confirmedAt)} 確認這份結算單
        </p>
      )}
      {record.signed && <SignatureImage src={shareSignatureUrl(token)} name={record.confirmedBy} />}
    </>
  )
}

function SettlementView({ token, record, studio, transfer, onUpdated }: Props) {
  const confirm = useShareConfirm(token)
  const printing = usePrinting()
  const { settlement, paid } = record
  const settled = Boolean(record.confirmedAt && paid && paidStanding(paid).settled)
  return (
    <section className="stack">
      <p className="muted">
        第 {record.version} 版・結算日期 {formatDate(record.issuedAt)}
      </p>
      {record.superseded && <p className="notice notice--warning">設計師已傳送新版結算單，這是舊版，請以新版為準。</p>}
      {paid && <SettlementPaidCard paid={paid} retention={settlement.retention} />}
      {record.confirmedAt && record.changed && !record.superseded && <p className="notice notice--warning">簽名後內容有變動，設計師會傳新版結算單給您。</p>}
      {settled ? (
        <ShareFold id="signed-settlement" title="簽名的結算單" meta={formatMoney(settlement.contractTotal)} open={printing}>
          <SignedStatement token={token} record={record} />
        </ShareFold>
      ) : (
        <SignedStatement token={token} record={record} />
      )}
      {record.confirmedAt ? (
        <NextStep />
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
      {showsAccount(record, transfer) && <BankAccount studio={studio} hint={bankHint(transfer)} />}
      {waitsForBill(record, transfer) && <p className="hint no-print">{billFirstHint}</p>}
      {transfer && <SettlementTransfer token={token} transfer={transfer} onUpdated={onUpdated} />}
    </section>
  )
}

export default SettlementView
