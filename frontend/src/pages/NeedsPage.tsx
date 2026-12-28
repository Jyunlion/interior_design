import { useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router'
import type { Need, NeedInput, NeedLine, NeedList } from '../api/types.ts'
import ClientListPage, { type RunChange } from '../components/ClientListPage.tsx'
import FirstWordsDraft from '../components/FirstWordsDraft.tsx'
import FirstMeetingQuestionsLink from '../components/FirstMeetingQuestionsLink.tsx'
import ListImport from '../components/ListImport.tsx'
import NeedComposer from '../components/NeedComposer.tsx'
import NeedPriorityBadge from '../components/NeedPriorityBadge.tsx'
import NeedRow from '../components/NeedRow.tsx'
import NeedsLeftOutNotice from '../components/NeedsLeftOutNotice.tsx'
import NeedVersion from '../components/NeedVersion.tsx'
import SheetActionItem from '../components/sheet/SheetActionItem.tsx'
import { firstMeetingPath, stylePhotosPath } from '../lib/agendaPath.ts'
import { spaceChoices } from '../lib/roomOffers.ts'
import { listBackPath } from '../lib/listEntry.ts'
import { loadDeclinedNeeds, saveDeclinedNeeds } from '../lib/declinedNeeds.ts'
import { needChanges, needLineOf, needsMessage, needsProgressText, needTitle } from '../lib/needs.ts'
import { needGaps, needsCount } from '../lib/sheetSummaries.ts'
import { firstWordNeeds } from '../lib/firstWords.ts'
import { needSuggestions } from '../lib/needSuggestions.ts'
import { needsApi } from '../api/clientLists.ts'
import { needsReminderMessage } from '../lib/clientReminders.ts'

function NeedsPage() {
  const caseId = Number(useParams().caseId)
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const spacesOf = (list: NeedList) => spaceChoices(list.needs.map((need) => need.space), list.rooms)
  const [declined, setDeclined] = useState(() => loadDeclinedNeeds(caseId))
  function decline(needs: NeedInput[]) {
    const next = [...new Set([...declined, ...needs.map((need) => need.sourceKey)])]
    saveDeclinedNeeds(caseId, next)
    setDeclined(next)
  }
  const undecided = (list: NeedList) => needSuggestions(list).filter((need) => !declined.includes(need.sourceKey))
  const keepAdding = (run: RunChange<NeedList>) => async (picked: NeedInput[], left: NeedInput[]) => {
    const added = await add(run)(picked)
    if (added) {
      decline(left)
    }
    return added
  }
  const firstWords = (list: NeedList) => {
    const drafts = firstWordNeeds(list)
    return { drafts, offeredIn: drafts.some((need) => !declined.includes(need.sourceKey)) ? ('page' as const) : ('menu' as const) }
  }
  const add = (run: RunChange<NeedList>) => (needs: NeedInput[]) => run(() => needsApi.add(caseId, needs))

  return (
    <ClientListPage<NeedLine, Need, NeedList>
      kind="needs"
      name="需求清單"
      backTo={(id) => (params.get('from') === 'quotes' ? `/cases/${id}?tab=quotes` : listBackPath(params, id))}
      calls={needsApi}
      empty="把業主說過的需求依空間記下來，傳給業主確認。之後做提案、圖面和報價時逐項核對，不會漏做。"
      itemsOf={(list) => list.needs}
      summary={needsProgressText}
      gaps={needGaps}
      countOf={needsCount}
      wording={{ title: needTitle, noteOf: (line) => line.note }}
      changesSince={(confirmed, needs) => needChanges(confirmed, needs.map(needLineOf))}
      message={needsMessage}
      reminder={needsReminderMessage}
      imports={(list, run) => (
        <>
          <FirstWordsDraft {...firstWords(list)} spaces={spacesOf(list)} onAdd={keepAdding(run)} />
          {list.needs.length === 0 ? (
            <FirstMeetingQuestionsLink caseId={caseId} from="needs" />
          ) : (
            <SheetActionItem label="第一次見面要問的" order={4} onSelect={() => navigate(`${firstMeetingPath(caseId)}?from=needs`)} />
          )}
          <SheetActionItem label="一起看照片挑風格" order={5} onSelect={() => navigate(stylePhotosPath(caseId, 'needs'))} />
          <ListImport
            name="從需求調查帶入"
            openLabel="從需求調查帶入"
            hint="業主在需求調查填過的內容。不要的取消勾選，加入後還能改空間和文字。"
            suggestions={needSuggestions(list)}
            offeredIn={undecided(list).length > 0 ? 'page' : 'menu'}
            keyOf={(need) => need.sourceKey}
            line={(need) => (
              <>
                {need.text} <NeedPriorityBadge need={need} />
              </>
            )}
            onAdd={keepAdding(run)}
          />
        </>
      )}
      beforeSend={(list, run, send) => {
        const needs = undecided(list)
        return needs.length > 0 && (
          <NeedsLeftOutNotice
            needs={needs}
            onAdd={async () => {
              if (await add(run)(needs)) {
                send()
              }
            }}
            onSkip={() => {
              decline(needs)
              send()
            }}
          />
        )
      }}
      composer={(list, run) => <NeedComposer needs={list.needs} spaces={spacesOf(list)} onAdd={add(run)} />}
      addLabel="加一項需求"
      row={(need, list, controls, run) => (
        <NeedRow
          key={need.id}
          {...controls}
          need={need}
          spaces={spacesOf(list)}
          things={list.things ?? []}
          landing={{
            onLink: (thing) => run(() => needsApi.link(need.id, thing)),
            onUnlink: (id) => run(() => needsApi.unlink(id)),
            onChecked: (id) => run(() => needsApi.markChecked(id)),
          }}
          onStatus={(input) => run(() => needsApi.setStatus(need.id, input))}
          onSave={(input) => run(() => needsApi.update(need.id, input))}
          onRemove={() => run(() => needsApi.remove(need.id))}
        />
      )}
      version={(lines) => <NeedVersion lines={lines} />}
    />
  )
}

export default NeedsPage
