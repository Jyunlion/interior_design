import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { api, errorMessage } from '../api/client.ts'
import type { CrewContact, CrewContactInput } from '../api/types.ts'
import AppNav from '../components/AppNav.tsx'
import CopyLineId from '../components/CopyLineId.tsx'
import CrewContactForm from '../components/CrewContactForm.tsx'
import ErrorText from '../components/ErrorText.tsx'
import PageHeader from '../components/PageHeader.tsx'
import { contactsByTrade, matchesContact, pastDay, telHref } from '../lib/crews.ts'
import { todayInTaipei } from '../lib/format.ts'

function CrewsPage() {
  const [contacts, setContacts] = useState<CrewContact[] | null>(null)
  const [query, setQuery] = useState('')
  const [adding, setAdding] = useState(false)
  const [importing, setImporting] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')

  function load() {
    api
      .listCrewContacts()
      .then(setContacts)
      .catch((failure) => setError(errorMessage(failure)))
  }

  useEffect(load, [])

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
      setNotice(result.imported > 0 ? `已從排程匯入 ${result.imported} 位師傅` : '排程裡的師傅都已經在通訊錄了')
      setError('')
      load()
    } catch (failure) {
      setError(errorMessage(failure))
    }
    setImporting(false)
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
            從排程匯入
          </button>
          <button type="button" className="button button--primary" onClick={() => setAdding(true)}>
            ＋ 新增師傅
          </button>
        </div>
      )}
      {contacts?.length === 0 && !adding && <p className="empty">通訊錄還是空的。新增常配合的師傅，或按「從排程匯入」把排過的師傅一次帶進來。</p>}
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
