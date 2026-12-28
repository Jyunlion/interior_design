import TradeTemplates from '../components/templates/TradeTemplates.tsx'
import { leaveDeletedEffect, leaveRules } from '../lib/leaveChecks.ts'
import type { TemplateSource } from '../lib/useTradeTemplates.ts'
import { listTemplatesApi } from '../api/listTemplates.ts'

const source: TemplateSource = { load: listTemplatesApi.listLeaveChecks, replace: listTemplatesApi.replaceLeaveChecks, reset: listTemplatesApi.resetLeaveChecks }

function LeaveChecksPage() {
  return (
    <TradeTemplates
      title="離開前要看的地方"
      hint="點工師傅回報今天出工後，或師傅回報完工後，在連結上看這幾項、按一下「都好了」。沒人按，晚上會列在「今天收尾」。"
      emptyText="目前沒有要看的，師傅離開前不會問他。"
      savedText="已儲存，還沒回覆的師傅會看到新的內容。"
      deletedEffect={leaveDeletedEffect}
      rules={leaveRules}
      source={source}
    />
  )
}

export default LeaveChecksPage
