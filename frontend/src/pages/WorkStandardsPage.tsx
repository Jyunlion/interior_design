import { api } from '../api/client.ts'
import TradeLinesEditor from '../components/TradeLinesEditor.tsx'
import { tradeLinesDrafts, type TradeLinesDraft } from '../lib/tradeLists.ts'
import { maxStandards, parseWorkStandards } from '../lib/workStandards.ts'

const load = () => api.listWorkStandards().then(tradeLinesDrafts)

async function save(drafts: TradeLinesDraft[]) {
  const parsed = parseWorkStandards(drafts)
  return 'error' in parsed ? parsed : tradeLinesDrafts(await api.replaceWorkStandards(parsed.lists))
}

const restore = () => api.resetWorkStandards().then(tradeLinesDrafts)

function WorkStandardsPage() {
  return (
    <TradeLinesEditor
      title="各工種的施工要求"
      hint="預設內容只是起點，請改成你自己的做法。排工班時依工種帶入並先全部勾選，師傅在連結裡逐條看。工種可用「/」寫多個，例如「磁磚/泥作」。"
      emptyText="目前沒有任何工種，排工班時不會帶入施工要求。"
      linesLabel={`施工要求（一行一條，最多 ${maxStandards} 條）`}
      rows={6}
      load={load}
      save={save}
      restore={restore}
    />
  )
}

export default WorkStandardsPage
