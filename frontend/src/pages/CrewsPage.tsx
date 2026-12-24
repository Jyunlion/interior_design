import { useState } from 'react'
import { Link } from 'react-router'
import { api, errorMessage } from '../api/client.ts'
import type { CrewContact, CrewContactInput, CrewPayeeSuggestion } from '../api/types.ts'
import AppNav from '../components/AppNav.tsx'
import CopyLineId from '../components/CopyLineId.tsx'
import CrewContactForm from '../components/CrewContactForm.tsx'
import ErrorText from '../components/ErrorText.tsx'
import PageHeader from '../components/PageHeader.tsx'
import { telHref } from '../lib/contactLinks.ts'
import { contactsByTrade, importNotice, matchesContact, pastDay } from '../lib/crews.ts'
import { todayInTaipei } from '../lib/format.ts'
import { useFreshLoad } from '../lib/useFreshLoad.ts'

function CrewsPage() {
  const [contacts, setContacts] = useState<CrewContact[] | null>(null)
  const [query, setQuery] = useState('')
  const [adding, setAdding] = useState(false)
  const [importing, setImporting] = useState(false)
  const [notice, setNotice] = useState('')
  const [candidates, setCandidates] = useState<CrewPayeeSuggestion[]>([])
  const [addingPayee, setAddingPayee] = useState('')
  const [error, setError] = useState('')

  const { load } = useFreshLoad('crew-contacts', api.listCrewContacts, setContacts, (failure) => setError(errorMessage(failure)))

  async function create(input: CrewContactInput): Promise<boolean> {
    try {
      await api.createCrewContact(input)
      setAdding(false)
      setError('')
      setNotice('')
      load()
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      return false
    }
  }

  async function importFromSchedule() {
    setImporting(true)
    try {
      const result = await api.importCrewContacts()
      setNotice(importNotice(result.imported, result.payeeCandidates.length))
      setCandidates(result.payeeCandidates)
      setError('')
      load()
    } catch (failure) {
      setError(errorMessage(failure))
    }
    setImporting(false)
  }

  async function addPayee(candidate: CrewPayeeSuggestion) {
    setAddingPayee(candidate.payee)
    try {
      await api.createCrewContact({ name: candidate.payee, trades: candidate.trades, phone: '', lineId: '', note: '', aliases: [] })
      setCandidates((current) => current.filter((entry) => entry.payee !== candidate.payee))
      setError('')
      load()
    } catch (failure) {
      setError(errorMessage(failure))
    }
    setAddingPayee('')
  }

  const groups = contactsByTrade((contacts ?? []).filter((contact) => matchesContact(contact, query)))

  return (
    <main className="page page--with-bar">
      <PageHeader title="師傅通訊錄" backTo="/schedule" />
      {contacts && contacts.length > 0 && (
        <input className="input" type="search" aria-label="搜尋師傅" placeholder="搜尋名字、工種、電話" value={query} onChange={(e) => setQuery(e.target.value)} />
      )}
      <ErrorText message={error} />
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      {adding ? (
        <CrewContactForm submitLabel="加入通訊錄" onSubmit={create} onCancel={() => setAdding(false)} />
      ) : (
        <div className="button-row button-row--split">
          <button type="button" className="button button--secondary" disabled={importing} onClick={importFromSchedule}>
            匯入師傅
          </button>
          <button type="button" className="button button--primary" onClick={() => setAdding(true)}>
            ＋ 新增師傅
          </button>
        </div>
      )}
      {candidates.length > 0 && (
        <section className="card stack" aria-label="支出裡的付款對象">
          <h2 className="section-title">
            支出裡的付款對象 <span className="muted">還沒在通訊錄</span>
          </h2>
          <p className="hint">如果是通訊錄裡某位師傅的另一個叫法，到那位師傅的頁面設為別名。</p>
          <ul className="group">
            {candidates.map((candidate) => (
              <li key={candidate.payee} className="group__item row">
                <span className="group__main">
                  <span className="group__title">{candidate.payee}</span>
                  <span className="muted">{[`${candidate.count} 筆支出`, candidate.trades.join('、')].filter(Boolean).join('・')}</span>
                </span>
                <button
                  type="button"
                  className="button button--secondary button--small"
                  disabled={addingPayee !== ''}
                  aria-label={`把${candidate.payee}加入通訊錄`}
                  onClick={() => addPayee(candidate)}
                >
                  加入
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {contacts?.length === 0 && !adding && <p className="empty">通訊錄還是空的。新增常配合的師傅，或按「匯入師傅」把排過工、付過款的師傅一次帶進來。</p>}
      {contacts && contacts.length > 0 && groups.length === 0 && <p className="empty">找不到「{query.trim()}」。</p>}
      {groups.map((group) => (
        <section key={group.trade} className="stack" aria-label={group.trade}>
          <h2 className="section-title">
            {group.trade} <span className="muted">{group.contacts.length} 位</span>
          </h2>
          <ul className="group">
            {group.contacts.map((contact) => (
              <li key={contact.id} className="crew-row">
                <Link className="group__link" to={`/crews/${contact.id}`}>
                  <span className="group__main">
                    <span className="group__title">{contact.name}</span>
                    <span className="muted">
                      {[contact.phone, contact.lastWorkedOn && `最近 ${pastDay(contact.lastWorkedOn, todayInTaipei())}`].filter(Boolean).join('・') || '尚未排過工'}
                    </span>
                  </span>
                </Link>
                <span className="crew-row__actions">
                  {contact.lineId && <CopyLineId lineId={contact.lineId} name={contact.name} />}
                  {contact.phone && (
                    <a className="button button--secondary button--small" href={telHref(contact.phone)} aria-label={`撥打給${contact.name}`}>
                      撥打
                    </a>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <AppNav />
    </main>
  )
}

export default CrewsPage
