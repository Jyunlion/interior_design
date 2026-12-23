import { useEffect, useRef, useState } from 'react'
import type { ChangeOrderRecovery } from '../lib/changeOrderRecovery.ts'
import { revealMessage } from '../lib/reveal.ts'

type Props = {
  deleted: boolean
  recovery: Pick<ChangeOrderRecovery, 'takenBack' | 'keptByHand'>
  onSave: () => Promise<void>
}

function ChangeOrderRecoveryNotice({ deleted, recovery, onSave }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const [busy, setBusy] = useState(false)
  const takenBack = recovery.takenBack.map((title) => `「${title}」`).join('、')

  useEffect(() => revealMessage(box.current), [])

  async function handleSave() {
    setBusy(true)
    await onSave()
    setBusy(false)
  }

  return (
    <div ref={box} className="notice notice--warning stack" role="alert">
      <p>
        <strong>沒有存進去，你打的內容都還在這一頁。</strong>
      </p>
      {takenBack && <p>{takenBack}業主已收回，或已開在別張變更單，存的時候會拿掉那一行。</p>}
      {recovery.keptByHand.length > 0 && <p>你改過的「{recovery.keptByHand.join('、')}」會留著，不收這筆就自己刪掉。</p>}
      {deleted && <p>這張草稿已經被刪除，要留著就存成新的一張。</p>}
      <button type="button" className="button button--primary button--small" disabled={busy} onClick={() => void handleSave()}>
        {deleted ? '存成新的草稿' : '留著我打的，再存一次'}
      </button>
    </div>
  )
}

export default ChangeOrderRecoveryNotice
