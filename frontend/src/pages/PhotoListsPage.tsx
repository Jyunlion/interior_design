import { api } from '../api/client.ts'
import TradeLinesEditor from '../components/TradeLinesEditor.tsx'
import { maxPhotoListNames, parsePhotoLists, photoListDrafts } from '../lib/photoLists.ts'
import type { TradeLinesDraft } from '../lib/tradeLists.ts'

const load = () => api.listPhotoLists().then(photoListDrafts)

async function save(drafts: TradeLinesDraft[]) {
  const parsed = parsePhotoLists(drafts)
  return 'error' in parsed ? parsed : photoListDrafts(await api.replacePhotoLists(parsed.lists))
}

const restore = () => api.resetPhotoLists().then(photoListDrafts)

function PhotoListsPage() {
  return (
    <TradeLinesEditor
      title="封起來前要拍的照片"
      hint="排工班時依工種帶入，師傅在連結裡一項一項拍。沒列在這裡的工種不會要求拍照。工種可用「/」寫多個，例如「防水/泥作」。"
      emptyText="目前沒有任何工種，排工班時不會帶入要拍的項目。"
      linesLabel={`要拍的項目（一行一項，最多 ${maxPhotoListNames} 項）`}
      rows={5}
      load={load}
      save={save}
      restore={restore}
    />
  )
}

export default PhotoListsPage
