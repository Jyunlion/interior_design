import { useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import type { Cabinet, CabinetInput, CabinetLine, CabinetList } from '../api/types.ts'
import CabinetComposer from '../components/CabinetComposer.tsx'
import PlanSpots from '../components/plan/PlanSpots.tsx'
import CabinetRow from '../components/CabinetRow.tsx'
import CabinetSpec from '../components/CabinetSpec.tsx'
import CabinetVersion from '../components/CabinetVersion.tsx'
import ClientListPage, { type RunChange } from '../components/ClientListPage.tsx'
import ItemSizesReference from '../components/ItemSizesReference.tsx'
import ListCopy from '../components/ListCopy.tsx'
import ListQuoteCard from '../components/ListQuoteCard.tsx'
import { useListCrews } from '../components/useListCrews.ts'
import { cabinetQuote, measuredForQuote } from '../lib/cabinetQuote.ts'
import { cabinetsReminderMessage } from '../lib/listReminders.ts'
import { cabinetChanges, cabinetInputOf, cabinetsMessage, cabinetsNotListed, cabinetsSummary, cabinetTitle, isRequested, openCabinets } from '../lib/cabinets.ts'
import { cabinetGaps, sharedCabinetSpecs } from '../lib/sheetSummaries.ts'
import { storagePath } from '../lib/storagePath.ts'
import { spaceChoices } from '../lib/roomOffers.ts'
import { listBackPath } from '../lib/listEntry.ts'
import { casePageApi } from '../api/casePage.ts'
import { cabinetsApi } from '../api/clientLists.ts'

async function cabinetsOf(caseId: number): Promise<CabinetInput[]> {
  const { cabinets } = await casePageApi.listCabinets(caseId)
  return cabinets.filter((cabinet) => !isRequested(cabinet)).map(cabinetInputOf)
}

function CabinetsPage() {
  const caseId = Number(useParams().caseId)
  const [listed, setListed] = useState<CabinetList | null>(null)
  const [params] = useSearchParams()
  const crewNews = useListCrews(caseId, 'cabinets', listed)
  const held = listed?.awaiting ?? false
  const spacesOf = (list: CabinetList) => spaceChoices(list.cabinets.map((cabinet) => cabinet.space), list.rooms)
  const add = (run: RunChange<CabinetList>) => (cabinets: CabinetInput[]) => run(() => cabinetsApi.add(caseId, cabinets))

  return (
    <PlanSpots caseId={caseId}>
      <ClientListPage<CabinetLine, Cabinet, CabinetList>
        kind="cabinets"
        name="櫃體表"
        backTo={(id) => listBackPath(params, id)}
        calls={cabinetsApi}
        empty="把家裡每一座櫃子的尺寸、板材和五金列出來，傳給業主確認一次。木作、系統櫃和廚具師傅會在自己的連結看到確認過的表，報價也能直接帶入尺數。"
        itemsOf={(list) => list.cabinets}
        summary={cabinetsSummary}
        gaps={cabinetGaps}
        countOf={(cabinets) => `${cabinets.length} 座`}
        shared={sharedCabinetSpecs}
        wording={{ title: cabinetTitle, noteOf: (line) => line.clientNote }}
        changesSince={cabinetChanges}
        openRows={openCabinets}
        message={cabinetsMessage}
        reminder={cabinetsReminderMessage}
        imports={(list, run) => (
          <>
            <Link className="size-reference size-reference__title" to={storagePath(caseId, 'cabinets')}>
              <span>收納夠不夠：對照家裡的東西</span>
              <span className="chevron" aria-hidden="true">
                ›
              </span>
            </Link>
            <ItemSizesReference caseId={caseId} />
            <ListCopy
              name="櫃體"
              unit="座"
              sources={() => cabinetsApi.sources(caseId)}
              itemsOf={cabinetsOf}
              notListed={(cabinets) => cabinetsNotListed(list.cabinets, cabinets)}
              keyOf={(cabinet) => `${cabinet.space}-${cabinet.name}`}
              line={(cabinet) => <CabinetSpec cabinet={cabinet} />}
              onAdd={add(run)}
              main={list.cabinets.length === 0}
            />
          </>
        )}
        composer={(list, run) => <CabinetComposer cabinets={list.cabinets} spaces={spacesOf(list)} onAdd={add(run)} />}
        addLabel="加櫃子"
        editedHint="師傅的連結還是上次業主確認的版本，並先寫「設計師正在修改，先不要下料」，等業主確認新版才換。"
        row={(cabinet, list, controls, run) => (
          <CabinetRow
            key={cabinet.id}
            {...controls}
            cabinet={cabinet}
            others={list.cabinets.filter(({ id }) => id !== cabinet.id)}
            spaces={spacesOf(list)}
            onSave={(input) => run(() => cabinetsApi.update(cabinet.id, input))}
            onRemove={() => run(() => cabinetsApi.remove(cabinet.id))}
          />
        )}
        version={(lines) => <CabinetVersion lines={lines} />}
        onListed={setListed}
        crew={{ news: crewNews, redo: '櫃子已經做好，要請他回來修改或重做。', held }}
        quote={(list) => <ListQuoteCard list={cabinetQuote} caseId={caseId} listed={measuredForQuote(list.cabinets)} />}
      />
    </PlanSpots>
  )
}

export default CabinetsPage
