import TradeTemplates from '../components/templates/TradeTemplates.tsx'
import type { TemplateSource } from '../lib/useTradeTemplates.ts'
import { workStandardRules } from '../lib/workStandards.ts'
import { casePageApi } from '../api/casePage.ts'
import { listTemplatesApi } from '../api/listTemplates.ts'

const source: TemplateSource = { load: casePageApi.listWorkStandards, replace: listTemplatesApi.replaceWorkStandards, reset: listTemplatesApi.resetWorkStandards }

function WorkStandardsPage() {
  return (
    <TradeTemplates
      title="各工種的施工要求"
      seenBy="crew"
      when="排工班時帶入"
      emptyText="目前沒有任何工種，排工班時不會帶入施工要求。"
      savedText="已儲存，之後排工班會用新的清單；排好的工班不會變。"
      deletedEffect={(trade) => `之後排「${trade}」不會帶入施工要求；排好的工班不會變。`}
      rules={workStandardRules}
      source={source}
    />
  )
}

export default WorkStandardsPage
