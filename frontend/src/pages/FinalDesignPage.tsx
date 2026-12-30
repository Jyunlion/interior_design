import { type ReactNode, useId, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import { api } from '../api/client.ts'
import type { Case, CaseClientTodo, FinalDesign, FinalKind } from '../api/types.ts'
import ActionBar from '../components/ActionBar.tsx'
import ErrorText from '../components/ErrorText.tsx'
import NeedsLeftList from '../components/final/NeedsLeftList.tsx'
import OpenItems from '../components/final/OpenItems.tsx'
import SettledList from '../components/final/SettledList.tsx'
import DesignIcon from '../components/DesignIcon.tsx'
import PageHeader from '../components/PageHeader.tsx'
import ShareActions from '../components/ShareActions.tsx'
import { useCombinedReminder } from '../components/useCombinedReminder.tsx'
import { reminderList } from '../lib/combinedReminder.ts'
import { finalDesignMessage, finalHeadline, finalKindNames, firstTableToDo, hasClientPage, kindScreen, startableKinds } from '../lib/finalDesign.ts'
import { todayInTaipei } from '../lib/format.ts'
import { handbookPath } from '../lib/handbookPath.ts'
import { visibleDesignStage } from '../lib/designStage.ts'
import { finalEntry, type ListEntry } from '../lib/listEntry.ts'
import { openByOwner } from '../lib/openFinal.ts'
import { quoteBackPath } from '../lib/quoteLinks.ts'
import { agreedDesignPath } from '../lib/share.ts'
import { useFreshLoad } from '../lib/useFreshLoad.ts'
import '../styles/crew-readiness.css'
import '../styles/final-design.css'
import { casePageApi } from '../api/casePage.ts'
import { finalDesignApi } from '../api/designSteps.ts'
import { errorMessage } from '../api/request.ts'

type PlaceProps = { caseId: number; from: ListEntry }

function UnsignedDrawings({ caseId, from, drawings }: PlaceProps & { drawings: FinalDesign['unsigned'] }) {
  return (
    <section className="stack" aria-labelledby="final-unsigned">
      <h2 id="final-unsigned" className="section-title">
        沒請業主簽名的圖面
      </h2>
      <Link className="group__link measure-link" to={kindScreen(caseId, 'drawings', from)}>
        <span className="group__main">
          {drawings.map((drawing) => (
            <span key={drawing.id}>{drawing.title}</span>
          ))}
        </span>
        <span aria-hidden="true">›</span>
      </Link>
    </section>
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

type Loaded = { caseData: Case; design: FinalDesign; todos: CaseClientTodo[] }

function FinalDesignView({ loaded: { caseData, design, todos }, from, header, error: loadError, onChanged }: { loaded: Loaded; from: ListEntry; header: ReactNode; error: string; onChanged: () => void }) {
  const [clientLink, setClientLink] = useState('')
  const [error, setError] = useState('')
  const { client, designer, waiting } = openByOwner(design.open, todos, caseData.summary)
  const reminder = useCombinedReminder({ caseData, list: reminderList(waiting, todayInTaipei()), unit: '件', onReminded: onChanged, className: 'button--block' })
  const place = { caseId: caseData.id, from }
  const choosing = visibleDesignStage(caseData)?.next === 'choices'
  const firstTable = choosing && designer.length === 0 ? firstTableToDo(design) : undefined
  const absent = design.absent.filter((kind) => kind !== firstTable)

  async function share() {
    try {
      const { token } = await casePageApi.progressLink(caseData.id)
      setClientLink(`${window.location.origin}${agreedDesignPath(token)}`)
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  const sendFinal = (style: string) =>
    hasClientPage(design) && (
      <button type="button" className={`button ${style}`} onClick={() => void share()}>
        把定案內容傳給業主
      </button>
    )
  const bar = reminder.button ?? sendFinal('button--secondary button--block')
  const rows = { caseData, todos, from, onChanged }

  return (
    <main className={`page page--wide desk desk--right final-page${bar ? ' page--with-bar' : ''}`}>
      {header}
      <p className="sheet-case">{caseData.name}</p>
      <div className="desk__main">
        <ErrorText message={error || loadError} />
        <h2 className="final-headline">{finalHeadline(design)}</h2>
        {firstTable && (
          <Link className="button button--primary button--block" to={kindScreen(caseData.id, firstTable, from)}>
            先定{finalKindNames[firstTable]} ›
          </Link>
        )}
        {reminder.panel}
        <OpenItems {...rows} owner="client" items={client} />
        <OpenItems {...rows} owner="designer" items={designer} />
        <NeedsLeftList {...place} left={design.needsLeft ?? []} unlinked={design.needsUnlinked ?? 0} />
      </div>
      <div className="desk__side">
        {design.settled.length > 0 && <SettledList {...place} groups={design.settled} action={reminder.button && sendFinal('button--quiet button--small')} />}
        {design.settled.length + design.open.length > 0 && (
          <Link className="button button--secondary button--block" to={handbookPath(caseData.id)}>
            做成說明書，列印或存 PDF
          </Link>
        )}
        {clientLink && <ShareActions reveal link={clientLink} title="把定案內容傳給業主" message={finalDesignMessage(caseData, design, clientLink)} onClose={() => setClientLink('')} />}
        {design.unsigned.length > 0 && <UnsignedDrawings {...place} drawings={design.unsigned} />}
        <AbsentKinds {...place} title="還沒開始" kinds={absent.filter((kind) => startableKinds.includes(kind))} />
        <AbsentKinds {...place} title="這案還沒有" kinds={absent.filter((kind) => !startableKinds.includes(kind))} />
      </div>
      {bar && <ActionBar>{bar}</ActionBar>}
    </main>
  )
}

function FinalDesignPage() {
  const caseId = Number(useParams().caseId)
  const [params] = useSearchParams()
  const from = finalEntry(params)
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [error, setError] = useState('')

  const { load: reload } = useFreshLoad(
    caseId,
    () => Promise.all([casePageApi.getCase(caseId), finalDesignApi.get(caseId), api.clientTodos(caseId)]),
    ([caseData, design, todos]) => {
      setLoaded({ caseData, design, todos })
      setError('')
    },
    (failure) => setError(errorMessage(failure)),
  )

  const header = <PageHeader title="定案總覽" icon={<DesignIcon shape="final" />} backTo={quoteBackPath(params, caseId) ?? `/cases/${caseId}?tab=${from}`} />
  if (!loaded) {
    return (
      <main className="page">
        {header}
        {error ? <ErrorText message={error} /> : <p className="muted">載入中…</p>}
      </main>
    )
  }
  return <FinalDesignView key={loaded.caseData.id} loaded={loaded} from={from} header={header} error={error} onChanged={() => void reload()} />
}

export default FinalDesignPage
