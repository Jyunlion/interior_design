import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { api } from '../api/client.ts'
import { intakeApi } from '../api/intakes.ts'
import type { ClientIntake, LeadBoard } from '../api/types.ts'
import AppNav from '../components/AppNav.tsx'
import ErrorText from '../components/ErrorText.tsx'
import CreateIntake from '../components/leads/CreateIntake.tsx'
import ProspectList from '../components/leads/ProspectList.tsx'
import ProspectProfile from '../components/leads/ProspectProfile.tsx'
import PageHeader from '../components/PageHeader.tsx'
import { leadsPath, leadYearText } from '../lib/leads.ts'
import { findProspect, prospectGroups } from '../lib/prospects.ts'
import { useListPlace } from '../lib/useListPlace.ts'
import { useWideScreen } from '../lib/useWideScreen.ts'
import '../styles/leads.css'
import { errorMessage } from '../api/request.ts'

function ClientIntakesPage() {
  const [board, setBoard] = useState<LeadBoard | null>(null)
  const [intakes, setIntakes] = useState<ClientIntake[]>([])
  const [searchParams] = useSearchParams()
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState('')
  const [loads, setLoads] = useState(0)
  const wide = useWideScreen()

  useEffect(() => {
    let current = true
    Promise.all([api.leadBoard(), intakeApi.list()])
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

  const groups = board && prospectGroups(board, intakes)
  const chosen = groups ? findProspect(groups, searchParams.get('open')) : undefined
  const opened = chosen ?? (wide && groups ? [...groups.yours, ...groups.theirs][0] : undefined)
  const profileOnly = !wide && opened !== undefined
  const empty = board !== null && board.leads.length === 0
  const refresh = () => setLoads((count) => count + 1)
  useListPlace(profileOnly)

  function showCreated() {
    setCreating(true)
    refresh()
  }

  if (profileOnly) {
    return (
      <main className="page page--with-bar">
        <PageHeader title={opened.name} backTo={leadsPath} />
        <ErrorText message={error} />
        <ProspectProfile key={opened.key} prospect={opened} headed={false} onChanged={refresh} />
      </main>
    )
  }

  const sendPortfolio = (
    <Link className="button button--secondary" to="/catalog/portfolio?send=new" state={{ fromHere: true }}>
      傳作品集
    </Link>
  )

  return (
    <main className={`page page--with-bar${opened || !board ? ' page--wide desk prospects-desk' : ''}`}>
      <PageHeader title="洽談中的客人" backTo="/" />
      <div className="desk__side" data-tab-content={!wide || undefined}>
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
        {empty && (
          <Link className="button button--quiet" to="/cases/new">
            已經聊過的客人，直接建案件 ›
          </Link>
        )}
        {groups && <ProspectList groups={groups} opened={opened} beside={wide} onChanged={refresh} />}
        {board?.leads.some(({ kind }) => kind === 'case') && (
          <Link className="button button--quiet" to="/design-board" state={{ back: leadsPath }}>
            設計中的案件，誰會拖到開工 ›
          </Link>
        )}
        {board && leadYearText(board.year) && <p className="muted">{leadYearText(board.year)}</p>}
      </div>
      <div className="desk__main">{opened && <ProspectProfile key={opened.key} prospect={opened} headed onChanged={refresh} />}</div>
      <AppNav />
    </main>
  )
}

export default ClientIntakesPage
