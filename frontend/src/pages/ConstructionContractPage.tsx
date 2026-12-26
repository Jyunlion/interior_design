import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { contractsApi } from '../api/contracts.ts'
import type { ConstructionContract } from '../api/types.ts'
import ActionBar from '../components/ActionBar.tsx'
import DocumentQuestions from '../components/case/DocumentQuestions.tsx'
import ContractEditor from '../components/ContractEditor.tsx'
import ContractSheet from '../components/ContractSheet.tsx'
import ContractSignatures from '../components/ContractSignatures.tsx'
import ErrorText from '../components/ErrorText.tsx'
import LineShareLink from '../components/LineShareLink.tsx'
import OpenAgreementNotice from '../components/OpenAgreementNotice.tsx'
import PageHeader from '../components/PageHeader.tsx'
import ProposalDelete from '../components/ProposalDelete.tsx'
import SentShareCard from '../components/SentShareCard.tsx'
import PrintButton from '../components/share/PrintButton.tsx'
import StatusBadge from '../components/StatusBadge.tsx'
import TakenBackNotice from '../components/TakenBackNotice.tsx'
import WithdrawSent from '../components/WithdrawSent.tsx'
import { contractMessage } from '../lib/contractMessages.ts'
import { contractPath, contractStatusLabel, isOpenContract } from '../lib/contractStatus.ts'
import { olderAfterDelete } from '../lib/designAgreements.ts'
import { formatDateTime, todayInTaipei } from '../lib/format.ts'
import { leaveQuietly } from '../lib/leaving.ts'
import { openedLabel } from '../lib/linkOpens.ts'
import { openAllFolds } from '../lib/openFold.ts'
import { messageWithLink } from '../lib/share.ts'
import { useLoaded } from '../lib/useLoaded.ts'
import { casePageApi } from '../api/casePage.ts'
import { signatureUrl } from '../api/fileUrls.ts'
import { errorMessage } from '../api/request.ts'
import { formatDay } from '../lib/dateText.ts'
import { useLinkOpens } from '../lib/useLinkOpens.ts'

function printContract() {
  openAllFolds()
  window.print()
}

function ConstructionContractPage() {
  const contractId = Number(useParams().contractId)
  const navigate = useNavigate()
  const [loaded, setLoaded] = useState<ConstructionContract | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [takenBack, setTakenBack] = useState(false)
  const contract = loaded?.id === contractId ? loaded : null
  const caseId = contract?.caseId ?? 0
  const findOpen = useLinkOpens(caseId)
  const caseInfo = useLoaded(caseId ? `case:${caseId}` : null, () => casePageApi.getCase(caseId))
  const caseData = caseInfo.value
  const hasOlder = contract !== null && contract.status !== 'confirmed' && contract.version > 1
  const versions = useLoaded(hasOlder ? `contracts:${contractId}` : null, () => contractsApi.list(caseId))
  const older = contract && versions.value ? versions.value.filter((other) => other.version < contract.version) : []

  useEffect(() => {
    let active = true
    contractsApi
      .get(contractId)
      .then((found) => {
        if (active) {
          setLoaded(found)
          setError('')
        }
      })
      .catch((failure) => active && setError(errorMessage(failure)))
    return () => {
      active = false
    }
  }, [contractId])

  if (!contract) {
    return (
      <main className="page">
        <PageHeader title="工程合約書" backTo="/" />
        <ErrorText message={error} />
      </main>
    )
  }

  const { version, status } = contract
  const backTo = `/cases/${caseId}?tab=quotes`
  const backToList = () => leaveQuietly(() => navigate(backTo, { replace: true }))
  const title = `工程合約書（第 ${version} 版）`
  const questions = <DocumentQuestions caseId={caseId} clientName={caseData?.clientName} kind="construction_contract" documentId={contract.id} />

  async function run(action: () => Promise<ConstructionContract>): Promise<boolean> {
    setBusy(true)
    try {
      setLoaded(await action())
      setError('')
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      return false
    } finally {
      setBusy(false)
    }
  }

  if (status === 'draft') {
    const open = older.find(isOpenContract)
    return (
      <main className="page page--with-bar">
        <PageHeader title={title} backTo={backTo} />
        <p className="row">
          <StatusBadge status="draft" />
          <span className="muted">{caseData?.name}</span>
        </p>
        {open && <OpenAgreementNotice key={open.id} agreement={open} onStop={contractsApi.stop} />}
        {questions}
        {takenBack && <TakenBackNotice resendLabel="傳給業主" />}
        <ContractEditor key={contract.id} contract={contract} onSent={setLoaded} onDeleted={backToList} />
      </main>
    )
  }

  const newerId = contract.latestId && contract.latestId !== contract.id ? contract.latestId : 0
  const awaiting = isOpenContract(contract)
  const message = contractMessage(caseData ?? { name: '', clientName: '' }, contract)
  const reviewing = awaiting && contract.signableFrom > todayInTaipei()

  async function revise() {
    setBusy(true)
    try {
      const draft = await contractsApi.start(caseId)
      navigate(contractPath(draft.id))
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  async function remove() {
    await contractsApi.remove(contractId)
    backToList()
  }

  return (
    <main className={`page${newerId ? '' : ' page--with-bar'}`}>
      <PageHeader title={title} backTo={backTo} />
      {awaiting && !contract.quoteOutdated ? (
        <SentShareCard token={contract.shareToken ?? ''} message={message} needs={[caseInfo]} opened={openedLabel(findOpen('construction_contract', contract.id))} statusLabel="等業主簽名" />
      ) : (
        <p className="row">
          <StatusBadge status={status} label={contractStatusLabel(contract)} />
          <span className="muted">{contract.confirmedAt ? `${contract.confirmedBy} 於 ${formatDateTime(contract.confirmedAt)} 簽名` : '業主沒有簽這一版'}</span>
        </p>
      )}
      {reviewing && !contract.quoteOutdated && <p className="notice">業主 {formatDay(contract.signableFrom)}起可以簽名。</p>}
      {contract.quoteOutdated && !newerId && <p className="notice notice--warning">業主簽了更新的報價，這一版不能簽了，請建立新版本。</p>}
      {status === 'sent' && !newerId && !contract.shareToken && (
        <div className="notice notice--action">
          <span>這一版的連結已停用，業主現在不能簽。</span>
          <button type="button" className="button button--secondary button--small" disabled={busy} onClick={() => void run(() => contractsApi.send(contractId))}>
            重新傳給業主
          </button>
        </div>
      )}
      <ErrorText message={error || caseInfo.error} />
      {questions}
      {awaiting && newerId > 0 && <OpenAgreementNotice agreement={contract} onStop={contractsApi.stop} />}
      {newerId > 0 && (
        <Link className="button button--secondary button--block no-print" to={contractPath(newerId)}>
          這份有較新的版本，去看最新版
        </Link>
      )}
      <ContractSheet contract={contract} />
      {status === 'confirmed' && <ContractSignatures contract={contract} src={signatureUrl('construction_contract', contract.id)} />}
      <PrintButton onPrint={printContract}>列印／存成 PDF</PrintButton>
      {status === 'sent' && !newerId && (
        <>
          <WithdrawSent document="合約" resendLabel="傳給業主" onWithdraw={() => void run(() => contractsApi.withdraw(contractId)).then(setTakenBack)} />
          <ProposalDelete label="工程合約書" linkSent={awaiting} consequence={olderAfterDelete(older)} needs={hasOlder ? [versions] : []} onDelete={remove} />
        </>
      )}
      {!newerId && (
        <ActionBar>
          <button type="button" className={`button ${contract.quoteOutdated ? 'button--primary' : 'button--secondary'}`} disabled={busy} onClick={() => void revise()}>
            改成第 {version + 1} 版
          </button>
          {awaiting && !contract.quoteOutdated && (
            <LineShareLink className="button button--line" message={messageWithLink(message, contract.shareToken ?? '')} needs={[caseInfo]}>
              傳到 LINE
            </LineShareLink>
          )}
        </ActionBar>
      )}
    </main>
  )
}

export default ConstructionContractPage
