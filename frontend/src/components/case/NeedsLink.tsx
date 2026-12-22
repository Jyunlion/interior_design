import { needsApi } from '../../api/client.ts'
import { needsPath, needsProgressText } from '../../lib/needs.ts'
import ClientListLink from './ClientListLink.tsx'

async function load(caseId: number) {
  const list = await needsApi.list(caseId)
  return { list, items: list.needs, summary: needsProgressText(list.needs) }
}

function NeedsLink({ caseId, from }: { caseId: number; from: 'proposals' | 'quotes' }) {
  return <ClientListLink caseId={caseId} to={needsPath(caseId, from)} title="需求清單" about="業主說過的需求依空間列好，請業主確認" load={load} />
}

export default NeedsLink
