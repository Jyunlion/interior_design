import type { PhotoListTemplate } from '../api/types.ts'
import TradeTemplates from '../components/templates/TradeTemplates.tsx'
import { photoListRules } from '../lib/photoLists.ts'
import type { TemplateSource } from '../lib/useTradeTemplates.ts'
import { casePageApi } from '../api/casePage.ts'
import { listTemplatesApi } from '../api/listTemplates.ts'

const asTemplates = (lists: PhotoListTemplate[]) => lists.map(({ trade, names, example }) => ({ trade, lines: names, example }))

const source: TemplateSource = {
  load: () => casePageApi.listPhotoLists().then(asTemplates),
  replace: (lists) => listTemplatesApi.replacePhotoLists(lists.map(({ trade, lines }) => ({ trade, names: lines }))).then(asTemplates),
  reset: () => listTemplatesApi.resetPhotoLists().then(asTemplates),
}

function PhotoListsPage() {
  return (
    <TradeTemplates
      title="封起來前要拍的照片"
      hint="排工班時依工種帶入，師傅在連結裡一項一項拍。沒列在這裡的工種不會要求拍照。"
      emptyText="目前沒有任何工種，排工班時不會帶入要拍的項目。"
      savedText="已儲存，之後排工班會用新的清單；排好的工班不會變。"
      deletedEffect={(trade) => `之後排「${trade}」不會要求師傅拍照；排好的工班不會變。`}
      rules={photoListRules}
      source={source}
    />
  )
}

export default PhotoListsPage
