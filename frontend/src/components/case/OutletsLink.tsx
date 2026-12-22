import { outletsApi } from '../../api/client.ts'
import { type OutletsEntry, outletsPath, outletsSummary } from '../../lib/outlets.ts'
import ClientListLink from './ClientListLink.tsx'

async function load(caseId: number) {
  const list = await outletsApi.list(caseId)
  return { list, items: list.outlets, summary: outletsSummary(list.outlets) }
}

function OutletsLink({ caseId, from }: { caseId: number; from: OutletsEntry }) {
  return <ClientListLink caseId={caseId} to={outletsPath(caseId, from)} title="開關插座表" about="每個空間的插座數量和高度，業主確認後給水電照著做" load={load} />
}

export default OutletsLink
