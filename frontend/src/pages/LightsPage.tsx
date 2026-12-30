import { useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import type { Light, LightInput, LightLine, LightList } from '../api/types.ts'
import ClientListPage, { type RunChange } from '../components/ClientListPage.tsx'
import LightComposer from '../components/LightComposer.tsx'
import LightRow from '../components/LightRow.tsx'
import LightSpaceNote, { BrightnessHelp } from '../components/LightSpaceNote.tsx'
import LightSpec from '../components/LightSpec.tsx'
import LightWiringFixes from '../components/LightWiringFixes.tsx'
import LightVersion from '../components/LightVersion.tsx'
import ListCopy from '../components/ListCopy.tsx'
import ListQuoteCard from '../components/ListQuoteCard.tsx'
import { LightTotals } from '../components/share/EquipmentSymbols.tsx'
import { useListCrews } from '../components/useListCrews.ts'
import { spaceOf } from '../lib/brightness.ts'
import { waitsForChange } from '../lib/clientList.ts'
import { lightsReminderMessage } from '../lib/listReminders.ts'
import { lightQuote, lightsForQuote } from '../lib/lightQuote.ts'
import { isRequestedLight, lightAmountText, lightChanges, lightInputOf, lightsMessage, lightsNotListed, lightSpecText, lightsTotalText, lightTitle, openLights } from '../lib/lights.ts'
import { wiringGaps } from '../lib/lightWiring.ts'
import { listBackPath } from '../lib/listEntry.ts'
import { spaceChoices } from '../lib/roomOffers.ts'
import type { SheetNotice } from '../lib/sheetNotices.ts'
import { lightGaps, sharedLightSpecs } from '../lib/sheetSummaries.ts'
import { casePageApi } from '../api/casePage.ts'
import { lightsApi } from '../api/clientLists.ts'
import { listPath } from '../lib/casePlaces.ts'

async function lightsOf(caseId: number): Promise<LightInput[]> {
  const { lights } = await casePageApi.listLights(caseId)
  return lights.filter((light) => !isRequestedLight(light)).map(lightInputOf)
}

function wiringNotice(caseId: number, list: LightList, run: RunChange<LightList>): SheetNotice[] {
  const gaps = wiringGaps(list)
  if (gaps.length === 0) {
    return []
  }
  const content = (
    <>
      <LightWiringFixes caseId={caseId} gaps={gaps} run={run} />
      <Link className="button button--quiet button--small" to={listPath('outlets', caseId)}>
        看開關插座表
      </Link>
    </>
  )
  return [{ id: 'wiring', kind: 'gap', quiet: true, title: `${gaps.length} 個空間的燈和開關插座表不一樣`, details: { label: '哪裡不一樣', content } }]
}

function LightsPage() {
  const caseId = Number(useParams().caseId)
  const [listed, setListed] = useState<LightList | null>(null)
  const [params] = useSearchParams()
  const crewNews = useListCrews(caseId, 'lights', listed)
  const held = listed !== null && waitsForChange(listed)
  const spacesOf = (list: LightList) => spaceChoices(list.lights.map((light) => light.space), list.rooms)
  const add = (run: RunChange<LightList>) => (lights: LightInput[]) => run(() => lightsApi.add(caseId, lights))

  return (
    <ClientListPage<LightLine, Light, LightList>
      kind="lights"
      name="燈具表"
      backTo={(id) => listBackPath(params, id)}
      calls={lightsApi}
      itemsOf={(list) => list.lights}
      summary={(lights) => lightsTotalText(lights) && <LightTotals lines={lights} />}
      gaps={lightGaps}
      countOf={lightAmountText}
      shared={sharedLightSpecs}
      wording={{ title: lightTitle, noteOf: (line) => line.clientNote }}
      changesSince={lightChanges}
      openRows={openLights}
      message={lightsMessage}
      reminder={lightsReminderMessage}
      imports={(list, run) => (
        <ListCopy
          name="燈具"
          unit="項"
          sources={() => lightsApi.sources(caseId)}
          itemsOf={lightsOf}
          notListed={(lights) => lightsNotListed(list.lights, lights)}
          keyOf={(light) => `${light.space}-${lightSpecText(light)}`}
          line={(light) => <LightSpec light={light} />}
          onAdd={add(run)}
          main={list.lights.length === 0}
        />
      )}
      composer={(list, run) => <LightComposer lights={list.lights} spaces={spacesOf(list)} areaOf={(space) => spaceOf(list.spaces, space)?.areaCm2 ?? 0} onAdd={add(run)} />}
      addLabel="加燈具"
      editedHint="師傅的連結會先寫「設計師正在修改，先不要開孔裝燈」，等業主確認新版才拿掉。"
      row={(light, list, controls, run) => (
        <LightRow
          key={light.id}
          {...controls}
          light={light}
          others={list.lights.filter(({ id }) => id !== light.id)}
          spaces={spacesOf(list)}
          onSave={(input) => run(() => lightsApi.update(light.id, input))}
          onRemove={() => run(() => lightsApi.remove(light.id))}
        />
      )}
      version={(lines) => <LightVersion lines={lines} />}
      onListed={setListed}
      crew={{ news: crewNews, redo: '要改的話要請他回來補做。', held }}
      quote={(list) => <ListQuoteCard list={lightQuote} caseId={caseId} listed={lightsForQuote(list.lights)} />}
      spaceNote={(space, list) => <LightSpaceNote caseId={caseId} space={space} list={list} />}
      footnote={(list) => <BrightnessHelp list={list} />}
      extraNotices={(list, run) => wiringNotice(caseId, list, run)}
    />
  )
}

export default LightsPage
