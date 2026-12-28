import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { api } from '../api/client.ts'
import type { DesignAgreement } from '../api/types.ts'
import ActionBar from '../components/ActionBar.tsx'
import DesignAgreementEditor from '../components/DesignAgreementEditor.tsx'
import DesignAgreementSheet from '../components/DesignAgreementSheet.tsx'
import DocumentValidity from '../components/DocumentValidity.tsx'
import DocumentQuestions from '../components/case/DocumentQuestions.tsx'
import ErrorText from '../components/ErrorText.tsx'
import PageHeader from '../components/PageHeader.tsx'
import LineShareLink from '../components/LineShareLink.tsx'
import OpenAgreementNotice from '../components/OpenAgreementNotice.tsx'
import ProposalDelete from '../components/ProposalDelete.tsx'
import SentShareCard from '../components/SentShareCard.tsx'
import SignatureImage from '../components/SignatureImage.tsx'
import StatusBadge from '../components/StatusBadge.tsx'
import TakenBackNotice from '../components/TakenBackNotice.tsx'
import WithdrawSent from '../components/WithdrawSent.tsx'
import { caseTabBack, keepAgenda } from '../lib/agendaPath.ts'
import { agreementMessage, isOpenAgreement, olderAfterDelete, sentAgreementLabel } from '../lib/designAgreements.ts'
import { formatDateTime, formatMoney } from '../lib/format.ts'
import { openedLabel } from '../lib/linkOpens.ts'
import { designAgreementReminderMessage } from '../lib/clientReminders.ts'
import { messageWithLink, shareUrl } from '../lib/share.ts'
import { useLoaded } from '../lib/useLoaded.ts'
import { leaveQuietly } from '../lib/leaving.ts'
import { casePageApi } from '../api/casePage.ts'
import { designApi } from '../api/design.ts'
import { signatureUrl } from '../api/fileUrls.ts'
import { errorMessage } from '../api/request.ts'
import { useLinkOpens } from '../lib/useLinkOpens.ts'

function DesignAgreementPage() {
  const agreementId = Number(useParams().agreementId)
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [loaded, setLoaded] = useState<DesignAgreement | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [takenBack, setTakenBack] = useState(false)
  const agreement = loaded?.id === agreementId ? loaded : null
  const findOpen = useLinkOpens(agreement?.caseId ?? 0)
  const ownerId = agreement?.caseId ?? 0
  const caseInfo = useLoaded(ownerId ? `case:${ownerId}` : null, () => casePageApi.getCase(ownerId))
  const caseData = caseInfo.value
  const hasOlder = agreement !== null && agreement.status !== 'confirmed' && agreement.version > 1
  const versions = useLoaded(hasOlder ? `versions:${agreementId}` : null, () => api.listDesignAgreements(ownerId))
  const older = agreement && versions.value ? versions.value.filter((other) => other.version < agreement.version) : []

  useEffect(() => {
    let active = true
    designApi
      .getDesignAgreement(agreementId)
      .then((found) => {
        if (!active) {
          return
        }
        setLoaded(found)
        setError('')
      })
      .catch((failure) => {
        if (active) {
          setError(errorMessage(failure))
        }
      })
    return () => {
      active = false
    }
  }, [agreementId])

  if (!agreement) {
    return (
      <main className="page">
        <PageHeader title="設計委託單" backTo="/" />
        <ErrorText message={error} />
      </main>
    )
  }

  const { caseId, version, status } = agreement
  const backTo = caseTabBack(params, caseId, 'design-agreement')
  const backToList = () => leaveQuietly(() => navigate(backTo, { replace: true }))
  const title = `設計委託單（第 ${version} 版）`

  function show(updated: DesignAgreement) {
    setLoaded(updated)
    setError('')
  }

  if (status === 'draft') {
    const open = older.find(isOpenAgreement)
    const signed = older.find((other) => other.status === 'confirmed')
    return (
      <main className="page page--with-bar">
        <PageHeader title={title} backTo={backTo} />
        <p className="row">
          <StatusBadge status="draft" />
          <span className="muted">{caseData?.name}</span>
        </p>
        {open && <OpenAgreementNotice key={open.id} agreement={open} onStop={designApi.stopDesignAgreement} />}
        {!open && signed && <p className="hint">業主簽過的舊版不會變，按「傳給業主」後舊連結才會請業主看這一版。</p>}
        {signed && signed.credit > 0 && (
          <p className="hint">第 {signed.version} 版約定折抵工程款 {formatMoney(signed.credit)}。改了折抵，業主簽過的報價不變；還沒簽的報價要更新後重新傳。</p>
        )}
        <DocumentQuestions caseId={caseId} clientName={caseData?.clientName} kind="design_agreement" documentId={agreement.id} />
        {takenBack && <TakenBackNotice resendLabel="傳給業主" />}
        <DesignAgreementEditor key={agreement.id} agreement={agreement} onSent={setLoaded} onDeleted={backToList} />
      </main>
    )
  }

  const newerId = agreement.latestId && agreement.latestId !== agreement.id ? agreement.latestId : 0
  const awaiting = status === 'sent' && !agreement.superseded && Boolean(agreement.shareToken)
  const closed = status === 'sent' && !newerId && !agreement.shareToken
  const messageCase = caseData ?? { name: '', clientName: '' }
  const message = agreementMessage(messageCase, agreement)
  const overBilled = agreement.billedBefore - agreement.total

  async function revise() {
    setBusy(true)
    try {
      const draft = await designApi.startDesignAgreement(caseId)
      navigate(keepAgenda(`/design-agreements/${draft.id}`, params))
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  async function withdraw() {
    try {
      show(await designApi.withdrawDesignAgreement(agreementId))
      setTakenBack(true)
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  async function resend() {
    setBusy(true)
    try {
      show(await designApi.sendDesignAgreement(agreementId))
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  async function remove() {
    await designApi.deleteDesignAgreement(agreementId)
    backToList()
  }

  return (
    <main className={`page${newerId ? '' : ' page--with-bar'}`}>
      <PageHeader title={title} backTo={backTo} />
      {awaiting ? (
        <SentShareCard token={agreement.shareToken ?? ''} message={message} needs={[caseInfo]} opened={openedLabel(findOpen('design_agreement', agreement.id))} />
      ) : (
        <p className="row">
          <StatusBadge status={status} label={sentAgreementLabel(agreement)} />
          <span className="muted">{agreement.confirmedAt ? `${agreement.confirmedBy} 於 ${formatDateTime(agreement.confirmedAt)} 簽名` : '業主沒有簽這一版'}</span>
        </p>
      )}
      {closed && (
        <div className="notice notice--action">
          <span>這一版的連結已停用，業主現在不能簽。</span>
          <button type="button" className="button button--secondary button--small" disabled={busy} onClick={() => void resend()}>
            重新傳給業主
          </button>
        </div>
      )}
      {awaiting && (
        <DocumentValidity
          name="委託單"
          document={agreement}
          expiredHint="業主現在不能簽這份委託單。內容沒變就延長期限，原本的連結就能再簽。"
          reminderMessage={designAgreementReminderMessage(messageCase, agreement, shareUrl(agreement.shareToken ?? ''))}
          needs={[caseInfo]}
          onSave={async (validUntil) => show(await api.setDesignAgreementValidUntil(agreementId, validUntil))}
          onRemind={async () => show(await api.recordDesignAgreementReminder(agreementId))}
          onError={setError}
        />
      )}
      <ErrorText message={error || caseInfo.error} />
      <DocumentQuestions caseId={caseId} clientName={caseData?.clientName} kind="design_agreement" documentId={agreement.id} />
      {awaiting && newerId > 0 && <OpenAgreementNotice agreement={agreement} onStop={designApi.stopDesignAgreement} />}
      {newerId > 0 && (
        <Link className="button button--secondary button--block" to={keepAgenda(`/design-agreements/${newerId}`, params)}>
          這份有較新的版本，去看最新版
        </Link>
      )}
      {agreement.billedBefore > 0 && (
        <p className={overBilled > 0 ? 'notice notice--warning' : 'notice'}>
          前一版已請款 {formatMoney(agreement.billedBefore)}，
          {overBilled > 0 ? `比這一版多 ${formatMoney(overBilled)}，還沒收的請款已照這一版改小或撤回；已收的超過這一版時，要不要退請和業主談好。` : '各期會先扣掉這筆，不會重複請款。'}
        </p>
      )}
      <DesignAgreementSheet agreement={agreement} />
      {status === 'confirmed' && <SignatureImage src={signatureUrl('design_agreement', agreement.id)} name={agreement.confirmedBy} />}
      {status === 'sent' && !newerId && (
        <>
          <WithdrawSent document="委託單" resendLabel="傳給業主" onWithdraw={() => void withdraw()} />
          <ProposalDelete label="設計委託單" linkSent={awaiting} consequence={olderAfterDelete(older)} needs={hasOlder ? [versions] : []} onDelete={remove} />
        </>
      )}
      {!newerId && (
        <ActionBar>
          <button type="button" className="button button--secondary" disabled={busy} onClick={() => void revise()}>
            改成第 {version + 1} 版
          </button>
          {awaiting && (
            <LineShareLink className="button button--line" message={messageWithLink(message, agreement.shareToken ?? '')} needs={[caseInfo]}>
              傳到 LINE
            </LineShareLink>
          )}
          {status === 'confirmed' && (
            <Link className="button button--primary" to={`/cases/${caseId}?tab=payments`}>
              去帳務請款
            </Link>
          )}
        </ActionBar>
      )}
    </main>
  )
}

export default DesignAgreementPage
