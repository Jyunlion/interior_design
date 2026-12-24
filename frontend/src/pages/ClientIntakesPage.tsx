import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { errorMessage, intakeApi, leadApi } from '../api/client.ts'
import type { ClientIntake, Lead, LeadBoard } from '../api/types.ts'
import AppNav from '../components/AppNav.tsx'
import ErrorText from '../components/ErrorText.tsx'
import CreateIntake from '../components/leads/CreateIntake.tsx'
import IntakeDetails from '../components/leads/IntakeDetails.tsx'
import LeadRow from '../components/leads/LeadRow.tsx'
import PausedLeads from '../components/leads/PausedLeads.tsx'
import PageHeader from '../components/PageHeader.tsx'
import { intakeStatus, intakeTitle } from '../lib/clientIntakes.ts'
import { leadYearText } from '../lib/leads.ts'
import '../styles/leads.css'

function ClosedIntakes({ intakes, openId, onChanged }: { intakes: ClientIntake[]; openId: number | null; onChanged: () => void }) {
  if (intakes.length === 0) {
    return null
  }
  return (
    <details open={intakes.some((intake) => intake.id === openId)}>
      <summary>已建案與停用的需求調查 {intakes.length} 份</summary>
      <ul className="group" aria-label="已建案與停用的需求調查">
        {intakes.map((intake) => (
          <li key={intake.id} className="group__item">
            <div className="lead-row__head">
              {intake.caseId === null ? (
                <span className="group__title lead-row__name">{intakeTitle(intake)}</span>
              ) : (
                <Link className="group__title lead-row__name" to={`/cases/${intake.caseId}`}>
                  {intakeTitle(intake)}
                </Link>
              )}
              <span className={`badge badge--${intakeStatus(intake).badge}`}>{intakeStatus(intake).text}</span>
            </div>
            <IntakeDetails intake={intake} open={intake.id === openId} onChanged={onChanged} />
          </li>
        ))}
      </ul>
    </details>
  )
}

function ClientIntakesPage() {
  const [board, setBoard] = useState<LeadBoard | null>(null)
  const [intakes, setIntakes] = useState<ClientIntake[]>([])
  const [searchParams] = useSearchParams()
  const openId = Number(searchParams.get('open')) || null
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState('')

  const [loads, setLoads] = useState(0)

  useEffect(() => {
    let current = true
    Promise.all([leadApi.board(), intakeApi.list()])
      .then(([loadedBoard, loadedIntakes]) => {
        if (current) {
          setBoard(loadedBoard)
          setIntakes(loadedIntakes)
          setError('')
        }
      })
      .catch((failure) => {
        if (current) {
          setError(errorMessage(failure))
        }
      })
    return () => {
      current = false
    }
  }, [loads])

  const sendPortfolio = (
    <Link className="button button--secondary" to="/catalog/portfolio?send=new" state={{ fromHere: true }}>
      傳作品集
    </Link>
  )

  const empty = board !== null && board.leads.length === 0
  const intakeOf = ({ kind, id }: Pick<Lead, 'kind' | 'id'>) => intakes.find((intake) => (kind === 'intake' ? intake.id : intake.caseId) === id)
  const refresh = () => setLoads((count) => count + 1)

  function showCreated() {
    setCreating(true)
    refresh()
  }

  return (
    <main className="page page--with-bar">
      <PageHeader title="洽談中的客人" backTo="/" />
      {creating || empty ? (
        <CreateIntake onCreated={showCreated} onClose={creating ? () => setCreating(false) : undefined} />
      ) : (
        <div className="button-row button-row--split">
          <button type="button" className="button button--secondary" onClick={() => setCreating(true)}>
            傳需求調查給新客
          </button>
          {sendPortfolio}
        </div>
      )}
      {empty && !creating && sendPortfolio}
      <ErrorText message={error} />
      {!board && !error && <p className="muted">載入中…</p>}
      {empty && <p className="empty">目前沒有洽談中的客人。</p>}
      {board && board.leads.length > 0 && (
        <ul className="group" aria-label="洽談中的客人">
          {board.leads.map((lead) => (
            <LeadRow
              key={`${lead.kind}-${lead.id}`}
              lead={lead}
              intake={lead.kind === 'intake' ? intakeOf(lead) : undefined}
              portfolio={intakeOf(lead)?.portfolio}
              open={lead.kind === 'intake' && lead.id === openId}
              onChanged={refresh}
            />
          ))}
        </ul>
      )}
      {board && leadYearText(board.year) && <p className="muted">{leadYearText(board.year)}</p>}
      {board && <PausedLeads paused={board.paused} intakes={intakes} onChanged={refresh} />}
      <ClosedIntakes intakes={intakes.filter((intake) => intake.status === 'converted' || intake.status === 'disabled')} openId={openId} onChanged={refresh} />
      <AppNav />
    </main>
  )
}

export default ClientIntakesPage
