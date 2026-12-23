import { cabinetsApi } from '../../api/client.ts'
import { cabinetsSummary } from '../../lib/cabinets.ts'
import { type ListEntry, listPathFrom } from '../../lib/listEntry.ts'
import ClientListLink from './ClientListLink.tsx'

async function load(caseId: number) {
  const list = await cabinetsApi.list(caseId)
  return { list, items: list.cabinets, summary: cabinetsSummary(list.cabinets) }
}

function CabinetsLink({ caseId, from }: { caseId: number; from: ListEntry }) {
  return <ClientListLink caseId={caseId} to={listPathFrom('cabinets', caseId, from)} title="櫃體表" about="每個櫃子的尺寸、板材和五金，業主確認後給木作或系統櫃照著做" load={load} onlyStarted={from !== 'proposals'} />
}

export default CabinetsLink
