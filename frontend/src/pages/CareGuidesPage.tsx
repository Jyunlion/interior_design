import type { CareGuideTemplate } from '../api/types.ts'
import TradeTemplates from '../components/templates/TradeTemplates.tsx'
import { careGuideRules } from '../lib/careGuides.ts'
import type { TemplateSource } from '../lib/useTradeTemplates.ts'
import { listTemplatesApi } from '../api/listTemplates.ts'

const asTemplates = (guides: CareGuideTemplate[]) => guides.map(({ trade, tips, example }) => ({ trade, lines: tips, example }))

const source: TemplateSource = {
  load: () => listTemplatesApi.listCareGuides().then(asTemplates),
  replace: (lists) => listTemplatesApi.replaceCareGuides(lists.map(({ trade, lines }) => ({ trade, tips: lines }))).then(asTemplates),
  reset: () => listTemplatesApi.resetCareGuides().then(asTemplates),
}

function CareGuidesPage() {
  return (
    <TradeTemplates
      title="保養與使用須知"
      seenBy="client"
      when="驗收後出現"
      emptyText="目前沒有任何工種，業主連結不會顯示保養須知。"
      savedText="已儲存，已驗收案件的進度連結也會用新的內容。"
      deletedEffect={(trade) => `業主的進度連結不會再列出「${trade}」的須知，已驗收的案件也一樣。`}
      rules={careGuideRules}
      source={source}
    />
  )
}

export default CareGuidesPage
