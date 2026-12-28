import { useEffect, useRef, useState } from 'react'
import type { ShareConstructionContract, ShareQuestions } from '../../api/types.ts'
import { formatDate, formatDateTime, todayInTaipei } from '../../lib/format.ts'
import { beforeSigning } from '../../lib/questionWords.ts'
import { revealMessage } from '../../lib/reveal.ts'
import ContractSheet from '../ContractSheet.tsx'
import ContractSignatures from '../ContractSignatures.tsx'
import StatusBadge from '../StatusBadge.tsx'
import ClientRequestSection from './ClientRequestSection.tsx'
import ConfirmForm from './ConfirmForm.tsx'
import DocumentLink from './DocumentLink.tsx'
import NextStep from './NextStep.tsx'
import type { UpdateProps } from './updateProps.ts'
import { shareApi } from '../../api/share.ts'
import { shareSignatureUrl } from '../../api/shareUrls.ts'
import { formatDay, addDays } from '../../lib/dateText.ts'

type Props = UpdateProps & { contract: ShareConstructionContract; questions?: ShareQuestions }

type Stage = 'signed' | 'superseded' | 'outdated' | 'reviewing' | 'open'

const stageLabels: Record<Stage, string> = { signed: '已簽名', superseded: '已換新版', outdated: '等新版', reviewing: '審閱中', open: '等您簽名' }

function stageOf({ status, superseded, quoteOutdated, signableFrom }: ShareConstructionContract, today: string): Stage {
  if (superseded) {
    return 'superseded'
  }
  if (status === 'confirmed') {
    return 'signed'
  }
  if (quoteOutdated) {
    return 'outdated'
  }
  return today < signableFrom ? 'reviewing' : 'open'
}

function supersededText({ status, latestVersion, latestSigned }: ShareConstructionContract): string {
  if (latestSigned) {
    return `這是舊版，合約已改用第 ${latestVersion} 版。`
  }
  return status === 'confirmed' ? `設計師傳了第 ${latestVersion} 版，等您簽名；簽名前仍以這一版為準。` : `這是舊版，設計師已傳第 ${latestVersion} 版，請看新版。`
}

function ConstructionContractView({ token, contract, questions, onUpdated }: Props) {
  const { status, version, signableFrom, latestVersion, latestToken, quoteToken } = contract
  const [submitted, setSubmitted] = useState(false)
  const signed = useRef<HTMLDivElement>(null)
  const stage = stageOf(contract, todayInTaipei())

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
          第 {version} 版・{formatDate(contract.sentAt ?? contract.createdAt)}
        </span>
        <StatusBadge status={status} label={stageLabels[stage]} />
      </p>
      {stage === 'superseded' && (
        <div className="notice notice--warning stack">
          <p>{supersededText(contract)}</p>
          {latestToken && (
            <DocumentLink className="button button--primary button--block no-print" token={latestToken}>
              看第 {latestVersion} 版
            </DocumentLink>
          )}
        </div>
      )}
      {stage === 'outdated' && <p className="notice notice--warning">報價已經更新，這一版合約不能簽，請等設計師傳新版。</p>}
      {stage === 'reviewing' && (
        <p className="notice">
          審閱期到 {formatDay(addDays(signableFrom, -1))}，有問題現在就能問。{formatDay(signableFrom)}起在這裡簽名。
        </p>
      )}
      {status === 'confirmed' && (
        <div ref={signed} className="notice notice--done" role="status">
          {contract.confirmedBy} 已於 {formatDateTime(contract.confirmedAt)} 簽名
        </div>
      )}
      {status === 'confirmed' && <NextStep />}
      <ContractSheet
        contract={contract}
        quoteLink={
          quoteToken
            ? (row) => (
                <DocumentLink className="group__link" token={quoteToken}>
                  {row}
                  <span className="chevron" aria-hidden="true">
                    ›
                  </span>
                </DocumentLink>
              )
            : undefined
        }
      />
      {questions && <ClientRequestSection token={token} requests={questions.items} changeOrders={[]} canRequest={questions.canAsk} question={beforeSigning} onUpdated={onUpdated} />}
      {(stage === 'reviewing' || stage === 'outdated') && <NextStep />}
      {stage === 'open' && <ConfirmForm label="我同意並簽約" hint="簽名後內容會鎖定；之後的調整用變更單另外簽。" requireSignature onConfirm={sign} onUpdated={onUpdated} />}
      {status === 'confirmed' && <ContractSignatures contract={contract} src={shareSignatureUrl(token)} />}
    </section>
  )
}

export default ConstructionContractView
