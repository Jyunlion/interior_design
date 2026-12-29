import { useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import type { CrewBookEntry, CrewContact, CrewContactInput, CrewPayeeSuggestion } from '../api/types.ts'
import AppNav from '../components/AppNav.tsx'
import CrewContactForm from '../components/CrewContactForm.tsx'
import CrewList, { type OpenedTrades } from '../components/crews/CrewList.tsx'
import CrewProfile from '../components/crews/CrewProfile.tsx'
import PayeeCandidates from '../components/crews/PayeeCandidates.tsx'
import ErrorText from '../components/ErrorText.tsx'
import EmptySketch, { type SketchRow } from '../components/EmptySketch.tsx'
import PageHeader from '../components/PageHeader.tsx'
import { crewListings, crewSections } from '../lib/crewBook.ts'
import { importNotice } from '../lib/crews.ts'
import { todayInTaipei } from '../lib/format.ts'
import { useFreshLoad } from '../lib/useFreshLoad.ts'
import { useListPlace } from '../lib/useListPlace.ts'
import { useWideScreen } from '../lib/useWideScreen.ts'
import '../styles/crew-book.css'
import { casePageApi } from '../api/casePage.ts'
import { crewsApi } from '../api/crews.ts'
import { errorMessage } from '../api/request.ts'

const sampleRows: SketchRow[] = [
  { name: '水電師傅', detail: '水電・0900-000-000', end: '下次 3/5' },
  { name: '木作師傅', detail: '木作・0900-000-000', end: '下次 3/16' },
]

function CrewsPage() {
  const { crewId } = useParams()
  const wide = useWideScreen()
  const navigate = useNavigate()
  const profileOnly = crewId !== undefined && !wide
  const [contacts, setContacts] = useState<CrewContact[] | null>(null)
  const [book, setBook] = useState<CrewBookEntry[] | null>(null)
  const [query, setQuery] = useState('')
  const [trade, setTrade] = useState('')
  const [openedTrades, setOpenedTrades] = useState<OpenedTrades>({})
  const [adding, setAdding] = useState(false)
  const [importing, setImporting] = useState(false)
  const [notice, setNotice] = useState('')
  const [candidates, setCandidates] = useState<CrewPayeeSuggestion[]>([])
  const [addingPayee, setAddingPayee] = useState(false)
  const [error, setError] = useState('')
  const [bookError, setBookError] = useState('')
  const today = todayInTaipei()
  const listKey = profileOnly ? 'one-crew' : 'crew-contacts'
  useListPlace(profileOnly)

  const { load: loadContacts } = useFreshLoad(
    listKey,
    async () => (profileOnly ? contacts : casePageApi.listCrewContacts()),
    setContacts,
    (failure) => setError(errorMessage(failure)),
  )
  const { load: loadBook } = useFreshLoad(
    listKey,
    async () => (profileOnly ? book : crewsApi.getCrewBook()),
    (loaded) => {
      setBook(loaded)
      setBookError('')
    },
    () => setBookError('現在讀不到誰有空和未付的錢'),
  )

  function reload() {
    void loadContacts()
    void loadBook()
  }

  async function create(input: CrewContactInput): Promise<boolean> {
    try {
      const created = await crewsApi.createCrewContact(input)
      setAdding(false)
      setError('')
      setNotice(`✓ 已加入 ${created.name}`)
      reload()
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      return false
    }
  }

  async function importFromSchedule() {
    setImporting(true)
    try {
      const result = await crewsApi.importCrewContacts()
      setNotice(importNotice(result.imported, result.payeeCandidates.length))
      setCandidates(result.payeeCandidates)
      setError('')
      reload()
    } catch (failure) {
      setError(errorMessage(failure))
    }
    setImporting(false)
  }

  async function addPayee(candidate: CrewPayeeSuggestion) {
    setAddingPayee(true)
    try {
      await crewsApi.createCrewContact({ name: candidate.payee, trades: candidate.trades, phone: '', lineId: '', note: '', aliases: [] })
      setCandidates((current) => current.filter((entry) => entry.payee !== candidate.payee))
      setError('')
      reload()
    } catch (failure) {
      setError(errorMessage(failure))
    }
    setAddingPayee(false)
  }

  function removed() {
    if (wide) {
      reload()
    }
    navigate('/crews')
  }

  if (profileOnly) {
    return (
      <main className="page page--with-bar">
        <PageHeader title="師傅" backTo="/crews" />
        <CrewProfile key={crewId} id={Number(crewId)} onDeleted={removed} />
        <AppNav />
      </main>
    )
  }

  const crews = crewListings(contacts ?? [], book ?? [])
  const openedId = crewId ? Number(crewId) : wide && book ? crewSections(crews, { trade: '', query: '' }, today)[0]?.crews[0]?.contact.id : undefined
  const empty = contacts?.length === 0
  const addButton = (
    <button type="button" className={empty ? 'button button--primary' : 'button button--secondary'} onClick={() => setAdding(true)}>
      ＋ 新增師傅
    </button>
  )

  return (
    <main className={`page page--with-bar${empty ? '' : ' page--wide desk crew-desk'}`}>
      <PageHeader
        title="師傅通訊錄"
        backTo="/schedule"
        actions={contacts && !empty && (
            <button type="button" className="button button--quiet button--small" disabled={importing} onClick={() => void importFromSchedule()}>
              匯入排過工的
            </button>
          )}
      />
      <div className="desk__side">
        {adding && <CrewContactForm submitLabel="加入通訊錄" onSubmit={create} onCancel={() => setAdding(false)} />}
        {!adding && contacts && !empty && (
          <div className="crew-find">
            <input className="input" type="search" aria-label="搜尋師傅" placeholder="名字、電話" value={query} onChange={(e) => setQuery(e.target.value)} />
            {addButton}
          </div>
        )}
        <ErrorText message={error} />
        {notice && (
          <p className="notice" role="status">
            {notice}
          </p>
        )}
        {candidates.length > 0 && <PayeeCandidates candidates={candidates} busy={addingPayee} onAdd={addPayee} />}
        {empty && !adding && (
          <EmptySketch
            title="通訊錄還是空的"
            rows={sampleRows}
            action={
              <div className="button-row button-row--split">
                <button type="button" className="button button--secondary" disabled={importing} onClick={importFromSchedule}>
                  匯入排過工的
                </button>
                {addButton}
              </div>
            }
          />
        )}
        {bookError && <p className="muted">{bookError}</p>}
        {!contacts && !error && <p className="muted">載入中…</p>}
        {contacts && !empty && (
          <CrewList
            crews={crews}
            booked={book !== null}
            query={query}
            trade={trade}
            onTrade={setTrade}
            openedTrades={openedTrades}
            onOpenTrade={(title, open) => setOpenedTrades((current) => ({ ...current, [title]: open }))}
            openedId={openedId}
            today={today}
          />
        )}
      </div>
      <div className="desk__main">{wide && openedId !== undefined && <CrewProfile key={openedId} id={openedId} onChanged={reload} onDeleted={removed} />}</div>
      <AppNav />
    </main>
  )
}

export default CrewsPage
