import TradeTemplates from '../components/templates/TradeTemplates.tsx'
import { leaveDeletedEffect, leaveRules } from '../lib/leaveChecks.ts'
import type { TemplateSource } from '../lib/useTradeTemplates.ts'
import { listTemplatesApi } from '../api/listTemplates.ts'

const source: TemplateSource = { load: listTemplatesApi.listLeaveChecks, replace: listTemplatesApi.replaceLeaveChecks, reset: listTemplatesApi.resetLeaveChecks }

function LeaveChecksPage() {
  return (
    <TradeTemplates
      title="離開前要看的地方"
      seenBy="crew"
      when="回報出工或完工後出現"
      emptyText="目前沒有要看的，師傅離開前不會問他。"
      savedText="已儲存，還沒回覆的師傅會看到新的內容。"
      deletedEffect={leaveDeletedEffect}
      rules={leaveRules}
      source={source}
    />
  )
}

export default LeaveChecksPage
