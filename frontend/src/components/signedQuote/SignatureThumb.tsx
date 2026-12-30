import { useState } from 'react'
import { useDialogKeys } from '../../lib/useDialogKeys.ts'
import SignatureImage from '../SignatureImage.tsx'
import '../../styles/signature-thumb.css'

type Props = { src: string; name: string }

function SignatureSheet({ src, name, onClose }: Props & { onClose: () => void }) {
  const closeButton = useDialogKeys<HTMLButtonElement>({ Escape: onClose })
  return (
    <>
      <button type="button" className="sheet-backdrop" aria-label="關閉簽名" onClick={onClose} />
      <div className="sheet sheet--short" role="dialog" aria-modal="true" aria-label={`${name} 的簽名`}>
        <div className="sheet__header sheet__header--title">
          <h2 className="sheet__title">{name} 的簽名</h2>
          <button ref={closeButton} type="button" className="button button--secondary" onClick={onClose}>
            關閉
          </button>
        </div>
        <img className="signature-large" src={src} alt={`${name} 的簽名`} />
      </div>
    </>
  )
}

function SignatureThumb({ src, name }: Props) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" className="signature-thumb no-print" aria-label={`看大圖：${name} 的簽名`} onClick={() => setOpen(true)}>
        <img src={src} alt="" width={84} height={40} />
      </button>
      <div className="print-only">
        <SignatureImage src={src} name={name} />
      </div>
      {open && <SignatureSheet src={src} name={name} onClose={() => setOpen(false)} />}
    </>
  )
}

export default SignatureThumb
