import { api, shareSignatureUrl } from '../../api/client.ts'
import type { SettlementRecord, Studio } from '../../api/types.ts'
import { formatDate, formatDateTime } from '../../lib/format.ts'
import BankAccount from '../BankAccount.tsx'
import SettlementStatement from '../SettlementStatement.tsx'
import SignatureImage from '../SignatureImage.tsx'
import ConfirmForm from './ConfirmForm.tsx'
import type { UpdateProps } from './updateProps.ts'

type Props = UpdateProps & { record: SettlementRecord; studio?: Studio }

function SettlementView({ token, record, studio, onUpdated }: Props) {
  const { settlement } = record
  return (
    <section className="stack">
      <p className="muted">
        第 {record.version} 版・結算日期 {formatDate(record.issuedAt)}
      </p>
      {record.superseded && <p className="notice notice--warning">設計師已傳送新版結算單，這是舊版，請以新版為準。</p>}
      <SettlementStatement settlement={settlement} />
      {record.confirmedAt ? (
        <>
          <p className="notice">
            {record.confirmedBy} 已於 {formatDateTime(record.confirmedAt)} 確認這份結算單
          </p>
          {record.signed && <SignatureImage src={shareSignatureUrl(token)} name={record.confirmedBy} />}
        </>
      ) : record.changed ? (
        <p className="notice notice--warning">結算單內容已有更新，請等設計師傳送新版連結後再確認。</p>
      ) : (
        <ConfirmForm
          label="我確認結算金額"
          hint="確認後代表您同意以上結算金額，尾款依此支付；之後若有變動，設計師會另開新版結算單請您確認。"
          requireSignature
          onConfirm={(name, signature) => api.confirmShare(token, name, { signature })}
          onUpdated={onUpdated}
        />
      )}
      {!record.superseded && settlement.dueNow > 0 && <BankAccount studio={studio} />}
    </section>
  )
}

export default SettlementView
