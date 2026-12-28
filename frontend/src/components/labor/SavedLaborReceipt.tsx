import { useEffect, useState } from 'react'
import type { LaborReceipt, LaborReceiptDesk } from '../../api/types.ts'
import { laborReceiptsApi } from '../../api/laborReceipts.ts'
import { errorMessage } from '../../api/request.ts'
import { formatNearDate } from '../../lib/format.ts'
import { printWithPhotos } from '../../lib/printWithPhotos.ts'
import ActionBar from '../ActionBar.tsx'
import DeleteConfirm from '../DeleteConfirm.tsx'
import ErrorText from '../ErrorText.tsx'
import Money from '../Money.tsx'
import PrintAtStore from '../PrintAtStore.tsx'
import PaperPreview from '../wall/PaperPreview.tsx'
import LaborReceiptPaper from './LaborReceiptPaper.tsx'

type Props = {
  desk: LaborReceiptDesk
  receipt: LaborReceipt
  printFirst: boolean
  onPrinted: () => void
  onChange: (desk: LaborReceiptDesk) => void
  onEdit: () => void
  onDeleted: () => void
}

function SavedLaborReceipt({ desk, receipt, printFirst, onPrinted, onChange, onEdit, onDeleted }: Props) {
  const [busy, setBusy] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState('')
  const { id, name, total, paidOn, returnedAt, changed } = receipt

  useEffect(() => {
    if (printFirst) {
      onPrinted()
      void printWithPhotos()
    }
  }, [printFirst, onPrinted])

  async function mark(request: () => Promise<LaborReceiptDesk>) {
    setBusy(true)
    setError('')
    try {
      onChange(await request())
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div className="desk__side wall-options">
        <section className="card labor-status" data-returned={returnedAt ? '' : undefined} aria-label="這張勞務報酬單">
          <p className="labor-status__who">
            <strong>{name}</strong>
            <Money amount={total} />
          </p>
          <p className="labor-status__now" role="status">
            {returnedAt ? `✓ ${formatNearDate(returnedAt)} 簽回` : '等師傅簽回'}
            {returnedAt && (
              <button type="button" className="button button--quiet button--small" aria-label="復原簽回" disabled={busy} onClick={() => void mark(() => laborReceiptsApi.markWaiting(id))}>
                復原
              </button>
            )}
          </p>
        </section>
        {changed && (
          <div className="notice notice--warning stack">
            <p>
              {desk.choices.length === 0 ? '這筆付款已經取消，這張可以刪掉。' : '這筆付款後來改過，和這張寫的不一樣。'}
              {returnedAt && desk.choices.length > 0 && '要改這張，先按「復原」。'}
            </p>
            {!returnedAt && desk.choices.length > 0 && (
              <button type="button" className="button button--secondary button--small" onClick={onEdit}>
                照現在的付款改
              </button>
            )}
          </div>
        )}
        <ErrorText message={error} reveal />
        <PrintAtStore />
        {deleting ? (
          <DeleteConfirm label="這張勞務報酬單" consequence="印出去的那張也要作廢。付款紀錄不會動，可以重新開單。" onDelete={async () => {
            await laborReceiptsApi.deleteReceipt(id)
            onDeleted()
          }} onCancel={() => setDeleting(false)} />
        ) : (
          <div className="labor-more">
            {!returnedAt && desk.choices.length > 0 && !changed && (
              <button type="button" className="button button--quiet button--small" onClick={onEdit}>
                改內容
              </button>
            )}
            <button type="button" className="button button--quiet button--small" onClick={() => setDeleting(true)}>
              刪除這張
            </button>
          </div>
        )}
      </div>
      <div className="desk__main">
        <PaperPreview>
          <LaborReceiptPaper studio={desk.studio} paidOn={paidOn} receipt={receipt} number={id} />
        </PaperPreview>
      </div>
      <ActionBar>
        {!returnedAt && (
          <button type="button" className="button button--secondary" disabled={busy} onClick={() => void mark(() => laborReceiptsApi.markReturned(id))}>
            簽回了
          </button>
        )}
        <button type="button" className="button button--primary" onClick={() => void printWithPhotos()}>
          列印或存成 PDF
        </button>
      </ActionBar>
    </>
  )
}

export default SavedLaborReceipt
