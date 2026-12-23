import { useCallback, useEffect, useId, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import { api, errorMessage, finalDesignApi } from '../api/client.ts'
import type { Case, FinalDesign, FinalGroup, FinalKind } from '../api/types.ts'
import ActionBar from '../components/ActionBar.tsx'
import ReadinessGapRow from '../components/case/ReadinessGapRow.tsx'
import ErrorText from '../components/ErrorText.tsx'
import PageHeader from '../components/PageHeader.tsx'
import ShareActions from '../components/ShareActions.tsx'
import { finalDesignMessage, finalHeadline, finalKindNames, gapScreen, groupByCrew, groupTitle, hasClientPage, kindScreen, latestText, neededText, recordScreen, recordText, startableKinds } from '../lib/finalDesign.ts'
import { todayInTaipei } from '../lib/format.ts'
import { finalEntry, type ListEntry } from '../lib/listEntry.ts'
import { agreedDesignPath } from '../lib/share.ts'
import '../styles/crew-readiness.css'
import '../styles/final-design.css'

type PlaceProps = { caseId: number; from: ListEntry }

function OpenItems({ caseData, design, from, onChanged }: { caseData: Case; design: FinalDesign; from: ListEntry; onChanged: () => void }) {
  const today = todayInTaipei()
  return groupByCrew(design.open).map(({ crew, items }) => (
    <section key={crew?.assignmentId ?? 0} className="final-open" aria-label={neededText(crew, today)}>
      <h3>{neededText(crew, today)}</h3>
      <ul className="group">
        {items.map((item) => (
          <ReadinessGapRow
            key={`${item.kind}-${item.id ?? 0}`}
            caseData={caseData}
            assignmentId={crew?.assignmentId ?? 0}
            gap={item}
            startsOn={crew?.startsOn ?? ''}
            screen={gapScreen(caseData.id, item, from)}
            onChanged={onChanged}
          />
        ))}
      </ul>
    </section>
  ))
}

function UnsignedDrawings({ caseId, from, drawings }: PlaceProps & { drawings: FinalDesign['unsigned'] }) {
  return (
    <section className="stack" aria-labelledby="final-unsigned">
      <h2 id="final-unsigned" className="section-title">
        沒請業主簽名的圖面
      </h2>
      <Link className="group__link measure-link" to={kindScreen(caseId, 'drawings', from)}>
        <span className="group__main">
          {drawings.map((drawing) => (
            <span key={drawing.id}>
              {drawing.title}
              {drawing.signedVersion && <span className="text-warning">（業主簽的是第 {drawing.signedVersion} 版）</span>}
            </span>
          ))}
        </span>
        <span aria-hidden="true">›</span>
      </Link>
    </section>
  )
}

function SettledGroup({ caseId, from, group }: PlaceProps & { group: FinalGroup }) {
  const { kind, records } = group
  const lines = records.map((record) => {
    const { title, note } = recordText(kind, record)
    return (
      <Link key={record.id} className="group__link" to={recordScreen(caseId, kind, record, from)}>
        <span className="group__main">
          <span className={records.length > 1 ? undefined : 'group__title'}>{title}</span>
          <span className="muted">{note}</span>
        </span>
        <span aria-hidden="true">›</span>
      </Link>
    )
  })
  if (records.length === 1) {
    return <li>{lines}</li>
  }
  return (
    <li>
      <details className="final-settled">
        <summary>
          <span className="group__main">
            <span className="group__title">{groupTitle(group)}</span>
            <span className="muted">{latestText(group)}</span>
          </span>
        </summary>
        {lines}
      </details>
    </li>
  )
}

function AbsentKinds({ caseId, from, title, kinds }: PlaceProps & { title: string; kinds: FinalKind[] }) {
  const id = useId()
  if (kinds.length === 0) {
    return null
  }
  return (
    <section className="stack" aria-labelledby={id}>
      <h2 id={id} className="section-title">
        {title}
      </h2>
      <div className="final-absent">
        {kinds.map((kind) => (
          <Link key={kind} className="chip-link" to={kindScreen(caseId, kind, from)}>
            {kind === 'sizes' && '問'}
            {finalKindNames[kind]}
          </Link>
        ))}
      </div>
    </section>
  )
}

function FinalDesignPage() {
  const caseId = Number(useParams().caseId)
  const from = finalEntry(useSearchParams()[0])
  const [caseData, setCaseData] = useState<Case | null>(null)
  const [design, setDesign] = useState<FinalDesign | null>(null)
  const [clientLink, setClientLink] = useState('')
  const [error, setError] = useState('')

  const reload = useCallback(() => {
    Promise.all([api.getCase(caseId), finalDesignApi.get(caseId)])
      .then(([foundCase, foundDesign]) => {
        setCaseData(foundCase)
        setDesign(foundDesign)
        setError('')
      })
      .catch((failure) => setError(errorMessage(failure)))
  }, [caseId])

  useEffect(reload, [reload])

  async function share() {
    try {
      const { token } = await api.progressLink(caseId)
      setClientLink(`${window.location.origin}${agreedDesignPath(token)}`)
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  const header = <PageHeader title="定案總覽" backTo={`/cases/${caseId}?tab=${from}`} />
  if (!caseData || !design) {
    return (
      <main className="page">
        {header}
        {error ? <ErrorText message={error} /> : <p className="muted">載入中…</p>}
      </main>
    )
  }
  return (
    <main className={`page${hasClientPage(design) ? ' page--with-bar' : ''}`}>
      {header}
      <p className="muted">{caseData.name}</p>
      <ErrorText message={error} />
      <h2 className="final-headline">{finalHeadline(design)}</h2>
      <OpenItems caseData={caseData} design={design} from={from} onChanged={reload} />
      {design.unsigned.length > 0 && <UnsignedDrawings caseId={caseId} from={from} drawings={design.unsigned} />}
      {design.settled.length > 0 && (
        <section className="stack" aria-labelledby="final-settled">
          <h2 id="final-settled" className="section-title">
            已定案
          </h2>
          <ul className="group">
            {design.settled.map((group) => (
              <SettledGroup key={group.kind} caseId={caseId} from={from} group={group} />
            ))}
          </ul>
        </section>
      )}
      <AbsentKinds caseId={caseId} from={from} title="還沒開始" kinds={design.absent.filter((kind) => startableKinds.includes(kind))} />
      <AbsentKinds caseId={caseId} from={from} title="這案沒有" kinds={design.absent.filter((kind) => !startableKinds.includes(kind))} />
      {clientLink && <ShareActions reveal link={clientLink} title="把定案內容傳給業主" message={finalDesignMessage(caseData, design, clientLink)} onClose={() => setClientLink('')} />}
      {hasClientPage(design) && (
        <ActionBar>
          <button type="button" className="button button--secondary button--block" onClick={() => void share()}>
            把定案內容傳給業主
          </button>
        </ActionBar>
      )}
    </main>
  )
}

export default FinalDesignPage
