import { api } from '../api/client.ts'
import { todayInTaipei } from './format.ts'
import { asList, loadHomeSources, shownTasks } from './homeSources.ts'
import type { HomeSources } from './homeTasks.ts'
import { staleLeads } from './leads.ts'
import { listRealCases } from './realCases.ts'
import type { RoundList } from './taskRound.ts'

export async function loadRoundList(): Promise<RoundList> {
  const [cases, board, snoozes, parts] = await Promise.all([listRealCases(), api.leadBoard(), api.listTaskSnoozes(), Promise.all(loadHomeSources())])
  const sources: HomeSources = Object.assign({ cases, leads: staleLeads(board.leads ?? []) }, ...parts)
  return { cases, tasks: shownTasks(sources, asList(snoozes), todayInTaipei()).visible }
}
