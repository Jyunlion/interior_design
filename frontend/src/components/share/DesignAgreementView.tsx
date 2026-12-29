import { useEffect, useRef, useState } from 'react'
import type { ShareDesignAgreement, ShareQuestions } from '../../api/types.ts'
import { formatDate, formatDateTime, unbrokenMoney } from '../../lib/format.ts'
import { beforeSigning } from '../../lib/questionWords.ts'
import { formatValidUntil } from '../../lib/quoteValidity.ts'
import { revealMessage } from '../../lib/reveal.ts'
import DesignAgreementSheet from '../DesignAgreementSheet.tsx'
import SignatureImage from '../SignatureImage.tsx'
import StatusBadge from '../StatusBadge.tsx'
import ClientRequestSection from './ClientRequestSection.tsx'
import ConfirmForm from './ConfirmForm.tsx'
import DocumentLink from './DocumentLink.tsx'
import ExpiredAsk from './ExpiredAsk.tsx'
import NextStep from './NextStep.tsx'
import PrintSignatures from './PrintSignatures.tsx'
import type { UpdateProps } from './updateProps.ts'
import { shareApi } from '../../api/share.ts'
import { shareSignatureUrl } from '../../api/shareUrls.ts'

type Props = UpdateProps & { agreement: ShareDesignAgreement; questions?: ShareQuestions }

function supersededText({ status, latestVersion, latestSigned }: ShareDesignAgreement): string {
  if (latestSigned) {
    return `這是舊版，設計委託已改用第 ${latestVersion} 版。`
  }
  return status === 'confirmed'
    ? `設計師傳了第 ${latestVersion} 版，等您簽名；簽名前仍以這一版為準。`
    : `這是舊版，設計師已傳第 ${latestVersion} 版，請簽新版。`
}

function DesignAgreementView({ token, agreement, questions, onUpdated }: Props) {
  const { status, superseded, validUntil, expired, latestVersion, latestToken, confirmedBy, billedBefore } = agreement
  const [submitted, setSubmitted] = useState(false)
  const awaiting = status === 'sent' && !superseded
  const signed = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (submitted) {
      revealMessage(signed.current)
    }
  }, [submitted])

  async function sign(name: string, signature: string) {
    const view = await shareApi.confirmShare(token, name, { signature })
    setSubmitted(true)
    return view
  }

  return (
    <section className="stack">
      <p className="row">
        <span>
          第 {agreement.version} 版・{formatDate(agreement.sentAt ?? agreement.createdAt)}
        </span>
        <StatusBadge status={status} label={status === 'confirmed' ? '已簽名' : superseded ? '已換新版' : expired ? '已過期' : '等您簽名'} />
      </p>
      {superseded && (
        <div className="notice notice--warning stack">
          <p>{supersededText(agreement)}</p>
          {latestToken && (
            <DocumentLink className="button button--primary button--block no-print" token={latestToken}>
              看第 {latestVersion} 版
            </DocumentLink>
          )}
        </div>
      )}
      {awaiting && validUntil && !expired && <p className="muted">委託單有效至 {formatValidUntil(validUntil)}</p>}
      {awaiting && expired && <ExpiredAsk token={token} name="委託單" until={formatValidUntil(validUntil)} questions={questions} onUpdated={onUpdated} />}
      {status === 'confirmed' && (
        <div ref={signed} className="notice notice--done stack" role="status">
          <p>
            {confirmedBy} 已於 {formatDateTime(agreement.confirmedAt)} 簽名
          </p>
          <p>各期設計費請款時，設計師會另外傳請款連結給您。</p>
        </div>
      )}
      {status === 'confirmed' && <NextStep />}
      <DesignAgreementSheet agreement={agreement} />
      {billedBefore > 0 && <p className="notice">前一版已請款 {unbrokenMoney(billedBefore)}，會先從各期扣掉，不會重複請款。{billedBefore > agreement.total && '還沒付的請款會照這一版的金額調整。'}</p>}
      {questions && !(awaiting && expired) && <ClientRequestSection token={token} requests={questions.items} changeOrders={[]} canRequest={questions.canAsk} question={beforeSigning} onUpdated={onUpdated} />}
      {awaiting && expired && questions && questions.items.length > 0 && <NextStep />}
      {awaiting && !expired && <PrintSignatures />}
      {awaiting && !expired && (
        <ConfirmForm
          label="我同意並委託設計"
          hint="簽名後內容會鎖定；之後要調整，設計師會傳新版請您確認。"
          requireSignature
          onConfirm={sign}
          onUpdated={onUpdated}
        />
      )}
      {status === 'confirmed' && <SignatureImage src={shareSignatureUrl(token)} name={confirmedBy} />}
    </section>
  )
}

export default DesignAgreementView
