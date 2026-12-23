import { useState } from 'react'
import { useParams, useSearchParams } from 'react-router'
import { outletsApi } from '../api/client.ts'
import type { Outlet, OutletInput, OutletLine, OutletList } from '../api/types.ts'
import ClientListPage, { type RunChange } from '../components/ClientListPage.tsx'
import OutletComposer from '../components/OutletComposer.tsx'
import OutletCopy from '../components/OutletCopy.tsx'
import OutletCrewNews from '../components/OutletCrewNews.tsx'
import OutletItemSizes from '../components/OutletItemSizes.tsx'
import OutletQuoteCard from '../components/OutletQuoteCard.tsx'
import OutletRow from '../components/OutletRow.tsx'
import OutletVersion from '../components/OutletVersion.tsx'
import { useOutletCrews } from '../components/useOutletCrews.ts'
import { spaceChoices } from '../lib/clientList.ts'
import { outletChanges, outletsEntry, outletsMessage, outletsReminderMessage, outletsSummary } from '../lib/outlets.ts'
import '../styles/outlets.css'

function OutletsPage() {
  const caseId = Number(useParams().caseId)
  const [listed, setListed] = useState<OutletList | null>(null)
  const from = outletsEntry(useSearchParams()[0].get('from'))
  const crewNews = useOutletCrews(caseId, listed)
  const [waiting, ...others] = crewNews.crews
  const spacesOf = (list: OutletList) => spaceChoices(list.outlets.map((outlet) => outlet.space), list.rooms)
  const add = (run: RunChange<OutletList>) => (outlets: OutletInput[]) => run(() => outletsApi.add(caseId, outlets))

  return (
    <ClientListPage<OutletLine, Outlet, OutletList>
      kind="outlets"
      name="開關插座表"
      backTo={(id) => `/cases/${id}?tab=${from}`}
      calls={outletsApi}
      empty="把每個空間的開關、插座、網路和專用迴路列出來，傳給業主確認。水電進場時會在自己的連結看到最新的表。"
      itemsOf={(list) => list.outlets}
      summary={outletsSummary}
      changesSince={outletChanges}
      message={outletsMessage}
      reminder={outletsReminderMessage}
      imports={(list, run) => (
        <>
          <OutletItemSizes caseId={caseId} />
          <OutletQuoteCard caseId={caseId} outlets={list.outlets} />
          <OutletCopy caseId={caseId} outlets={list.outlets} onAdd={add(run)} />
        </>
      )}
      composer={(list, run) => <OutletComposer outlets={list.outlets} spaces={spacesOf(list)} onAdd={add(run)} />}
      addLabel="加開關或插座"
      foldsComposer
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
      notice={<OutletCrewNews {...crewNews} caseId={caseId} />}
      extraAction={
        waiting &&
        others.length === 0 &&
        !crewNews.news && (
          <button type="button" className="button button--secondary" disabled={crewNews.busy} onClick={() => crewNews.tell(waiting)}>
            告訴水電改了
          </button>
        )
      }
    />
  )
}

export default OutletsPage
