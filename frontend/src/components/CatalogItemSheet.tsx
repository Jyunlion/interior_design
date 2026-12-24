import { useEffect, useRef } from 'react'
import type { CatalogInput, CatalogItem } from '../api/types.ts'
import { useGuardedClose } from '../lib/unsavedEdits.ts'
import CatalogItemForm from './CatalogItemForm.tsx'
import ErrorText from './ErrorText.tsx'

type Props = {
  item: CatalogItem | null
  error: string
  onSubmit: (input: CatalogInput) => Promise<boolean>
  onDelete: () => void
  onClose: () => void
}

function CatalogItemSheet({ item, error, onSubmit, onDelete, onClose }: Props) {
  const sheet = useRef<HTMLDivElement>(null)
  const close = useGuardedClose(sheet, onClose)
  const title = item ? '編輯項目' : '新增項目'

  useEffect(() => sheet.current?.focus(), [])

  return (
    <>
      <button type="button" className="sheet-backdrop" aria-label={`關閉${title}`} onClick={() => close()} />
      <div ref={sheet} className="sheet catalog-sheet" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} onKeyDown={(event) => event.key === 'Escape' && close()}>
        <h2 className="sheet__title">{title}</h2>
        <ErrorText message={error} />
        <CatalogItemForm
          initial={item ?? undefined}
          framed={false}
          submitLabel={item ? '儲存' : '加入項目庫'}
          onSubmit={onSubmit}
          onCancel={onClose}
          onDelete={item ? onDelete : undefined}
        />
      </div>
    </>
  )
}

export default CatalogItemSheet
