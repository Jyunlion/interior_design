import { useState } from 'react'
import { useParams, useSearchParams } from 'react-router'
import type { Outlet, OutletInput, OutletLine, OutletList } from '../api/types.ts'
import { circuitNotice } from '../components/airconCircuitNotice.tsx'
import ClientListPage, { type RunChange } from '../components/ClientListPage.tsx'
import OutletComposer from '../components/OutletComposer.tsx'
import ListCopy from '../components/ListCopy.tsx'
import ListQuoteCard from '../components/ListQuoteCard.tsx'
import ItemSizesReference from '../components/ItemSizesReference.tsx'
import PlanSpots from '../components/plan/PlanSpots.tsx'
import OutletRow from '../components/OutletRow.tsx'
import OutletSpec from '../components/OutletSpec.tsx'
import OutletVersion from '../components/OutletVersion.tsx'
import { OutletTotals } from '../components/share/EquipmentSymbols.tsx'
import { useListCrews } from '../components/useListCrews.ts'
import { circuitGaps, circuitsListed } from '../lib/airconCircuits.ts'
import { listPath } from '../lib/casePlaces.ts'
import { waitsForChange } from '../lib/clientList.ts'
import { spaceChoices } from '../lib/roomOffers.ts'
import { listBackPath } from '../lib/listEntry.ts'
import { outletsReminderMessage } from '../lib/listReminders.ts'
import { outletQuote } from '../lib/outletQuote.ts'
import { countOutlets, notListed, outletChanges, outletCount, outletsMessage, outletSpecText, outletsTotalText, outletTitle, requestedKind, openOutlets } from '../lib/outlets.ts'
import { outletGaps, sharedOutletSpecs } from '../lib/sheetSummaries.ts'
import '../styles/outlets.css'
import { casePageApi } from '../api/casePage.ts'
import { outletsApi } from '../api/clientLists.ts'

async function outletsOf(caseId: number): Promise<OutletInput[]> {
  const { outlets } = await casePageApi.listOutlets(caseId)
  return outlets.filter(({ kind }) => kind !== requestedKind).map(({ space, kind, quantity, heightCm, purpose, note }) => ({ space, kind, quantity, heightCm, purpose, note }))
}

function OutletsPage() {
  const caseId = Number(useParams().caseId)
  const [listed, setListed] = useState<OutletList | null>(null)
  const [params] = useSearchParams()
  const crewNews = useListCrews(caseId, 'outlets', listed)
  const held = listed !== null && waitsForChange(listed)
  const spacesOf = (list: OutletList) => spaceChoices(list.outlets.map((outlet) => outlet.space), list.rooms)
  const add = (run: RunChange<OutletList>) => (outlets: OutletInput[]) => run(() => outletsApi.add(caseId, outlets))

  return (
    <PlanSpots caseId={caseId}>
      <ClientListPage<OutletLine, Outlet, OutletList>
        kind="outlets"
        name="開關插座表"
        backTo={(id) => listBackPath(params, id)}
        calls={outletsApi}
        itemsOf={(list) => list.outlets}
        summary={(outlets) => outletsTotalText(outlets) && <OutletTotals lines={outlets} />}
        gaps={outletGaps}
        countOf={(outlets) => (outletCount(outlets) > 0 ? `${outletCount(outlets)} 個` : '')}
        shared={sharedOutletSpecs}
        wording={{ title: outletTitle, noteOf: (line) => line.clientNote }}
        changesSince={outletChanges}
        openRows={openOutlets}
        message={outletsMessage}
        reminder={outletsReminderMessage}
        imports={(list, run) => (
          <>
            <ItemSizesReference caseId={caseId} />
            <ListCopy
              name="開關插座"
              unit="項"
              sources={() => outletsApi.sources(caseId)}
              itemsOf={outletsOf}
              notListed={(outlets) => notListed(list.outlets, outlets)}
              keyOf={(outlet) => `${outlet.space}-${outletSpecText(outlet)}`}
              line={(outlet) => <OutletSpec outlet={outlet} />}
              onAdd={add(run)}
              main={list.outlets.length === 0}
            />
          </>
        )}
        composer={(list, run) => <OutletComposer outlets={list.outlets} spaces={spacesOf(list)} onAdd={add(run)} />}
        addLabel="加開關或插座"
        editedHint="水電的連結會先寫「設計師正在修改，先不要開槽配線」，等業主確認新版才拿掉。"
        row={(outlet, list, controls, run) => (
          <OutletRow
            key={outlet.id}
            {...controls}
            outlet={outlet}
            others={list.outlets.filter(({ id }) => id !== outlet.id)}
            spaces={spacesOf(list)}
            onSave={(input) => run(() => outletsApi.update(outlet.id, input))}
            onRemove={() => run(() => outletsApi.remove(outlet.id))}
          />
        )}
        version={(lines) => <OutletVersion lines={lines} />}
        onListed={setListed}
        crew={{ news: crewNews, redo: '封牆前要請他回來補做。', held }}
        quote={(list) => <ListQuoteCard list={outletQuote} caseId={caseId} listed={{ counts: countOutlets(list.outlets), note: '' }} />}
        extraNotices={(list, run) =>
          circuitNotice(list.airconCircuits?.length ? circuitGaps(list.airconCircuits, circuitsListed(list.outlets)) : [], { name: '冷氣配置表', to: listPath('aircons', caseId) }, (outlets) => void add(run)(outlets), list.outlets.length === 0)
        }
      />
    </PlanSpots>
  )
}

export default OutletsPage
