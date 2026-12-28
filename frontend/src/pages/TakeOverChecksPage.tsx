import TradeTemplates from '../components/templates/TradeTemplates.tsx'
import { takeOverRules } from '../lib/takeOverChecks.ts'
import type { TemplateSource } from '../lib/useTradeTemplates.ts'
import { listTemplatesApi } from '../api/listTemplates.ts'

const source: TemplateSource = { load: listTemplatesApi.listTakeOverChecks, replace: listTemplatesApi.replaceTakeOverChecks, reset: listTemplatesApi.resetTakeOverChecks }

function TakeOverChecksPage() {
  return (
    <TradeTemplates
      title="接手前要看的地方"
      hint="師傅進場那天，在連結上先看前一個工種做好的地方，沒問題按一下，有問題拍照回報。寫成「沒問題時的樣子」，師傅才好回答。"
      emptyText="目前沒有任何工種，師傅進場時不會請他先看。"
      savedText="已儲存，還沒回覆的師傅會看到新的內容。"
      deletedEffect={(trade) => `之後「${trade}」進場時不會請他先看；已經回覆的不會變。`}
      rules={takeOverRules}
      source={source}
    />
  )
}

export default TakeOverChecksPage
