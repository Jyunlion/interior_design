import { useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import type { Aircon, AirconInput, AirconLine, AirconList } from '../api/types.ts'
import AirconComposer from '../components/AirconComposer.tsx'
import { circuitNotice } from '../components/airconCircuitNotice.tsx'
import AirconLoadNote from '../components/AirconLoadNote.tsx'
import AirconRow from '../components/AirconRow.tsx'
import AirconSpec from '../components/AirconSpec.tsx'
import AirconVersion from '../components/AirconVersion.tsx'
import ClientListPage, { type RunChange } from '../components/ClientListPage.tsx'
import ListCopy from '../components/ListCopy.tsx'
import ListQuoteCard from '../components/ListQuoteCard.tsx'
import { useListCrews } from '../components/useListCrews.ts'
import { circuitGaps, circuitsNeeded } from '../lib/airconCircuits.ts'
import { coolingNote, coolingOf, verdictLabels } from '../lib/airconLoad.ts'
import { airconQuote, airconsForQuote } from '../lib/airconQuote.ts'
import { airconAmountText, airconChanges, airconInputOf, airconsMessage, airconsNotListed, airconSpecText, airconsTotalText, airconTitle, openAircons } from '../lib/aircons.ts'
import { isRequestedAircon } from '../lib/airconUnits.ts'
import { listPath } from '../lib/casePlaces.ts'
import { waitsForChange } from '../lib/clientList.ts'
import { listBackPath } from '../lib/listEntry.ts'
import { airconsReminderMessage } from '../lib/listReminders.ts'
import { spaceChoices } from '../lib/roomOffers.ts'
import { airconGaps, sharedAirconSpecs } from '../lib/sheetSummaries.ts'
import { casePageApi } from '../api/casePage.ts'
import { airconsApi, outletsApi } from '../api/clientLists.ts'

async function airconsOf(caseId: number): Promise<AirconInput[]> {
  const { aircons } = await casePageApi.listAircons(caseId)
  return aircons.filter((aircon) => !isRequestedAircon(aircon)).map(airconInputOf)
}

function SpaceCoolingNote({ caseId, space, list }: { caseId: number; space: string; list: AirconList }) {
  const cooling = coolingOf(list.areas, space, list.aircons)
  if (cooling) {
    return <AirconLoadNote load={cooling.load} word={verdictLabels[cooling.verdict]} tone={cooling.verdict === 'fits' ? 'enough' : 'dim'} text={coolingNote(cooling)} />
  }
  return list.aircons.some((aircon) => aircon.space === space && !isRequestedAircon(aircon)) ? <Link to={`/cases/${caseId}/measurements`}>還沒量{space}的長寬，量了才能估要多大</Link> : null
}

function AirconsPage() {
  const caseId = Number(useParams().caseId)
  const [listed, setListed] = useState<AirconList | null>(null)
  const [params] = useSearchParams()
  const crewNews = useListCrews(caseId, 'aircons', listed)
  const held = listed !== null && waitsForChange(listed)
  const spacesOf = (list: AirconList) => spaceChoices(list.aircons.map((aircon) => aircon.space), list.rooms)
  const add = (run: RunChange<AirconList>) => (aircons: AirconInput[]) => run(() => airconsApi.add(caseId, aircons))

  return (
    <ClientListPage<AirconLine, Aircon, AirconList>
      kind="aircons"
      name="冷氣配置表"
      backTo={(id) => listBackPath(params, id)}
      calls={airconsApi}
      empty="把每台冷氣裝哪裡、多大、室外機放哪、水怎麼排、要不要專用迴路排好，量過面積會順便估要多大。傳給業主確認後，冷氣師傅和水電會在自己的連結看到。"
      itemsOf={(list) => list.aircons}
      summary={airconsTotalText}
      gaps={airconGaps}
      countOf={airconAmountText}
      shared={sharedAirconSpecs}
      wording={{ title: airconTitle, noteOf: (line) => line.clientNote }}
      changesSince={airconChanges}
      openRows={openAircons}
      message={airconsMessage}
      reminder={airconsReminderMessage}
      imports={(list, run) => (
        <ListCopy
          name="冷氣"
          unit="項"
          sources={() => airconsApi.sources(caseId)}
          itemsOf={airconsOf}
          notListed={(aircons) => airconsNotListed(list.aircons, aircons)}
          keyOf={(aircon) => `${aircon.space}-${airconSpecText(aircon)}`}
          line={(aircon) => <AirconSpec aircon={aircon} />}
          onAdd={add(run)}
          main={list.aircons.length === 0}
        />
      )}
      composer={(list, run) => <AirconComposer aircons={list.aircons} areas={list.areas} spaces={spacesOf(list)} onAdd={add(run)} />}
      addLabel="加一台冷氣"
      editedHint="師傅的連結會先寫「設計師正在修改，先不要配管、拉冷氣的電」，等業主確認新版才拿掉。"
      row={(aircon, list, controls, run) => (
        <AirconRow
          key={aircon.id}
          {...controls}
          aircon={aircon}
          others={list.aircons.filter(({ id }) => id !== aircon.id)}
          areas={list.areas}
          spaces={spacesOf(list)}
          onSave={(input) => run(() => airconsApi.update(aircon.id, input))}
          onRemove={() => run(() => airconsApi.remove(aircon.id))}
        />
      )}
      version={(lines) => <AirconVersion lines={lines} />}
      onListed={setListed}
      crew={{ news: crewNews, redo: '管線要改的話要請他回來重做。', held }}
      quote={(list) => <ListQuoteCard list={airconQuote} caseId={caseId} listed={airconsForQuote(list.aircons)} />}
      spaceNote={(space, list) => <SpaceCoolingNote caseId={caseId} space={space} list={list} />}
      extraNotices={(list, run) =>
        circuitNotice(list.wiringListed && list.aircons.length > 0 ? circuitGaps(circuitsNeeded(list.aircons), list.circuits) : [], { name: '開關插座表', to: listPath('outlets', caseId) }, (outlets) =>
          void run(async () => {
            await outletsApi.add(caseId, outlets)
            return airconsApi.list(caseId)
          }),
        )
      }
    />
  )
}

export default AirconsPage
