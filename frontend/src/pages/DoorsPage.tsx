import { useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import type { Door, DoorInput, DoorLine, DoorList } from '../api/types.ts'
import ClientListPage, { type RunChange } from '../components/ClientListPage.tsx'
import DoorComposer from '../components/DoorComposer.tsx'
import DoorRow from '../components/DoorRow.tsx'
import DoorSpec from '../components/DoorSpec.tsx'
import DoorVersion from '../components/DoorVersion.tsx'
import ListCopy from '../components/ListCopy.tsx'
import ListImport from '../components/ListImport.tsx'
import ListQuoteCard from '../components/ListQuoteCard.tsx'
import { useListCrews } from '../components/useListCrews.ts'
import { waitsForChange } from '../lib/clientList.ts'
import { doorQuote, doorsForQuote } from '../lib/doorQuote.ts'
import { doorAmountText, doorChanges, doorInputOf, doorsFromDoorways, doorsMessage, doorsNotListed, doorSpecText, doorsTotalText, doorTitle, doorwayGap, isRequestedDoor, openDoors } from '../lib/doors.ts'
import { listBackPath } from '../lib/listEntry.ts'
import { doorsReminderMessage } from '../lib/listReminders.ts'
import { spaceChoices } from '../lib/roomOffers.ts'
import { doorGaps, sharedDoorSpecs } from '../lib/sheetSummaries.ts'
import { casePageApi } from '../api/casePage.ts'
import { doorsApi } from '../api/clientLists.ts'

async function doorsOf(caseId: number): Promise<DoorInput[]> {
  const { doors } = await casePageApi.listDoors(caseId)
  return doors.filter((door) => !isRequestedDoor(door)).map(doorInputOf)
}

const doorKeyOf = (door: DoorInput) => `${door.space}-${doorSpecText(door)}`

function MeasuredDoors({ list, onAdd }: { list: DoorList; onAdd: (doors: DoorInput[]) => Promise<boolean> }) {
  return (
    <ListImport
      name="帶入丈量的門"
      openLabel="帶入丈量的門"
      hint="門洞照丈量的尺寸，門種先照空間猜（浴室是浴室門、廚房是推拉門，其他是房間門）。大門和陽台的門不算室內門，沒列出來。不要的取消勾選，加入後再補開向、材質和鎖。"
      suggestions={doorsFromDoorways(list.doorways, list.doors)}
      keyOf={doorKeyOf}
      line={(door) => <DoorSpec door={door} />}
      onAdd={onAdd}
    />
  )
}

function DoorsPage() {
  const caseId = Number(useParams().caseId)
  const [listed, setListed] = useState<DoorList | null>(null)
  const [params] = useSearchParams()
  const crewNews = useListCrews(caseId, 'doors', listed)
  const held = listed !== null && waitsForChange(listed)
  const spacesOf = (list: DoorList) => spaceChoices(list.doors.map((door) => door.space), list.rooms)
  const add = (run: RunChange<DoorList>) => (doors: DoorInput[]) => run(() => doorsApi.add(caseId, doors))

  return (
    <ClientListPage<DoorLine, Door, DoorList>
      kind="doors"
      name="室內門表"
      backTo={(id) => listBackPath(params, id)}
      calls={doorsApi}
      empty="把每一樘門的大小、往哪邊開、材質、鎖和門止排好，量過的門洞會自己帶過來。傳給業主確認後，木工和裝門的師傅會在自己的連結看到。"
      itemsOf={(list) => list.doors}
      summary={doorsTotalText}
      gaps={doorGaps}
      countOf={doorAmountText}
      shared={sharedDoorSpecs}
      wording={{ title: doorTitle, noteOf: (line) => line.clientNote }}
      changesSince={doorChanges}
      openRows={openDoors}
      message={doorsMessage}
      reminder={doorsReminderMessage}
      imports={(list, run) => (
        <>
          <MeasuredDoors list={list} onAdd={add(run)} />
          <ListCopy
            name="室內門"
            unit="項"
            sources={() => doorsApi.sources(caseId)}
            itemsOf={doorsOf}
            notListed={(doors) => doorsNotListed(list.doors, doors)}
            keyOf={doorKeyOf}
            line={(door) => <DoorSpec door={door} />}
            onAdd={add(run)}
            main={list.doors.length === 0}
          />
        </>
      )}
      composer={(list, run) => <DoorComposer doors={list.doors} doorways={list.doorways} spaces={spacesOf(list)} onAdd={add(run)} />}
      addLabel="加一樘門"
      editedHint="師傅的連結會先寫「設計師正在修改，先不要做門框、訂門」，等業主確認新版才拿掉。"
      row={(door, list, controls, run) => (
        <DoorRow
          key={door.id}
          {...controls}
          door={door}
          others={list.doors.filter(({ id }) => id !== door.id)}
          doorways={list.doorways}
          spaces={spacesOf(list)}
          onSave={(input) => run(() => doorsApi.update(door.id, input))}
          onRemove={() => run(() => doorsApi.remove(door.id))}
        />
      )}
      version={(lines) => <DoorVersion lines={lines} />}
      onListed={setListed}
      crew={{ news: crewNews, redo: '門要改的話要請他回來重做。', held }}
      quote={(list) => <ListQuoteCard list={doorQuote} caseId={caseId} listed={doorsForQuote(list.doors)} />}
      spaceNote={(space, list) => {
        const gap = doorwayGap(space, list.doors, list.doorways)
        return (
          gap && (
            <Link className="text-warning" to={`/cases/${caseId}/measurements`}>
              {gap}
            </Link>
          )
        )
      }}
    />
  )
}

export default DoorsPage
