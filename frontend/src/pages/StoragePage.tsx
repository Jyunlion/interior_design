import { useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import type { NeedInput } from '../api/types.ts'
import ErrorText from '../components/ErrorText.tsx'
import PageHeader from '../components/PageHeader.tsx'
import PeopleStepper from '../components/PeopleStepper.tsx'
import CabinetUses from '../components/storage/CabinetUses.tsx'
import OwnedCard from '../components/storage/OwnedCard.tsx'
import StorageResult from '../components/storage/StorageResult.tsx'
import { autosaveStatusText } from '../lib/autosave.ts'
import { groupsFor, headcount, isAsked, livingHere, ownedNow, type People, saidMuch } from '../lib/belongings.ts'
import { listPath } from '../lib/casePlaces.ts'
import { householdOptions } from '../lib/intakeLifestyle.ts'
import { countAll, howCounted, shortBy, storageRows, totalsText } from '../lib/storageCheck.ts'
import { storageBackPath } from '../lib/storagePath.ts'
import { useUnsavedEdit } from '../lib/unsavedEdits.ts'
import { useStorageCheck } from '../lib/useStorageCheck.ts'
import '../styles/cabinets.css'
import '../styles/first-meeting.css'
import '../styles/storage.css'

function peopleText(people: People): string {
  return householdOptions.filter(({ key }) => people[key] > 0).map(({ key, label }) => `${label} ${people[key]} 位`).join('、')
}

function StoragePage() {
  const caseId = Number(useParams().caseId)
  const [params] = useSearchParams()
  const { check, loadError, reload, busy, error, saveState, flush, own, live, setHolds, addNeed } = useStorageCheck(caseId)
  const [openedAsking, setOpenedAsking] = useState<boolean | null>(null)
  const [askPeople, setAskPeople] = useState(false)
  const page = useRef<HTMLElement>(null)
  useUnsavedEdit({ dirty: saveState.phase === 'failed', what: '家裡有多少東西', save: flush, element: page })

  const header = <PageHeader title="收納夠不夠" backTo={storageBackPath(params, caseId)} />
  if (!check) {
    return (
      <main className="page">
        {header}
        {loadError ? (
          <>
            <ErrorText message={loadError} />
            <button type="button" className="button button--secondary" onClick={reload}>
              再試一次
            </button>
          </>
        ) : (
          <p className="muted">載入中…</p>
        )}
      </main>
    )
  }

  const household = check.answers.find(({ key }) => key === 'household')
  const { people, source } = livingHere(household, check.intake)
  const storage = check.answers.find(({ key }) => key === 'storage')
  const said = saidMuch(storage, check.intake)
  const groups = groupsFor(people, check.amounts)
  const left = groups.filter((group) => !isAsked(group, check.amounts)).length
  const owned = ownedNow(groups, people, said, check.amounts)
  const counted = countAll(check.cabinets)
  const done = counted.filter(({ counted: { room } }) => room).length
  const listed = done > 0
  const rows = storageRows(owned, check.amounts, people, check.cabinets, check.rooms)
  const short = rows.filter((row) => shortBy(row) > 0)
  const known = headcount(people) > 0

  if (openedAsking === null) {
    setOpenedAsking(left > 0 || !known)
    setAskPeople(!known)
  }

  return (
    <main ref={page} className="page">
      {header}
      <p className="muted">{check.caseName}・問到的只有你看得到</p>
      <section className="stack" aria-label="家裡的人">
        {askPeople ? (
          <div className="card ask-card">
            <h3>幾個人住？</h3>
            {householdOptions.map(({ key, label }) => (
              <PeopleStepper key={key} label={label} count={people[key]} onChange={(count) => live({ ...people, [key]: count })} />
            ))}
          </div>
        ) : (
          <button type="button" className="ask-row" onClick={() => setAskPeople(true)}>
            <span className="ask-row__main">
              <span className="muted">幾個人住？{source && `（${source}）`}</span>
              <span className="ask-row__answer">{peopleText(people)}</span>
            </span>
            <span className="ask-row__action">改</span>
          </button>
        )}
      </section>
      {known && (
        <details className="storage-asks" open={openedAsking ?? true}>
          <summary>
            <h2 className="section-title">家裡有多少東西</h2>
            <span className="muted">{left > 0 ? `還有 ${left} 樣沒問` : '都問過了'}</span>
          </summary>
          {storage?.note && <p className="hint">第一次見面記的：{storage.note}</p>}
          <ul className="ask-list" aria-label="家裡有多少東西">
            {groups.map((group) => (
              <OwnedCard key={group.group} group={group} people={people} said={said} saved={check.amounts} owned={owned} onOwn={own} />
            ))}
          </ul>
        </details>
      )}
      {saveState.phase !== 'idle' && (
        <p role="status" className={saveState.phase === 'failed' ? 'text-danger' : 'hint'}>
          {autosaveStatusText(saveState)}
        </p>
      )}
      {known && (
        <section className="stack" aria-labelledby="storage-result">
          <h2 id="storage-result" className="section-title">
            {listed ? (short.length > 0 ? `${short.length} 樣不夠放` : '都夠放') : '要留多少位置'}（估計）
          </h2>
          {listed ? (
            <p>
              算了 {done} 座櫃子：{totalsText(check.cabinets) || '都放其他東西，沒拿來比'}
              {done < counted.length && <span className="text-warning">；還有 {counted.length - done} 座沒算</span>}
            </p>
          ) : (
            <p className="muted">{counted.length > 0 ? '下面的櫃子選好放什麼，就能比夠不夠。' : '櫃體表列好以後，再回來比夠不夠。'}</p>
          )}
          <ul className="group" aria-label="夠不夠放">
            {rows.map((row) => (
              <StorageResult key={row.key} caseId={caseId} row={row} listed={listed} needs={check.needs} busy={busy} onAdd={(need: NeedInput) => void addNeed(need)} />
            ))}
          </ul>
          <ErrorText message={error} />
        </section>
      )}
      <CabinetUses counted={counted} busy={busy} onHold={(cabinets) => void setHolds(cabinets)} />
      <Link className="button button--quiet" to={listPath('cabinets', caseId)}>
        {counted.length > 0 ? '到櫃體表改尺寸' : '到櫃體表加櫃子'}
      </Link>
      <details className="help-fold">
        <summary>怎麼算的</summary>
        <ul className="hint storage-how">
          {howCounted.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </details>
    </main>
  )
}

export default StoragePage
