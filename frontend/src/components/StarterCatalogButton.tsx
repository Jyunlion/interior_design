import { useState } from 'react'
import { catalogApi } from '../api/catalog.ts'
import { errorMessage } from '../api/request.ts'

type Props = {
  onAdded: (notice: string) => void
  onError: (message: string) => void
  prominent?: boolean
}

function starterNotice(added: number): string {
  return added > 0 ? `已加入 ${added} 項常用項目，都還沒定價，報價時填上單價，送出後項目庫會記住。` : '常用項目範本都已經在項目庫裡了。'
}

function StarterCatalogButton({ onAdded, onError, prominent = false }: Props) {
  const [busy, setBusy] = useState(false)

  async function add() {
    setBusy(true)
    try {
      const result = await catalogApi.addStarterCatalog()
      onAdded(starterNotice(result.added))
    } catch (failure) {
      onError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <button
      type="button"
      className={`button button--block ${prominent ? 'button--primary' : 'button--quiet'}`}
      disabled={busy}
      onClick={add}
    >
      {busy ? '加入中…' : prominent ? '加入常用項目範本（約 50 項，依工種）' : '補上常用項目範本（只加沒有的）'}
    </button>
  )
}

export default StarterCatalogButton
