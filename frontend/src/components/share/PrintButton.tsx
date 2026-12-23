import type { ReactNode } from 'react'
import { isLineInAppBrowser } from '../../lib/lineBrowser.ts'
import LineBrowserHint from './LineBrowserHint.tsx'

type Props = { onPrint: () => void; variant?: 'primary' | 'quiet'; children: ReactNode }

function PrintButton({ onPrint, variant = 'quiet', children }: Props) {
  if (isLineInAppBrowser(navigator.userAgent)) {
    return <LineBrowserHint action="列印或存成 PDF" />
  }
  return (
    <button type="button" className={`button button--${variant} no-print`} onClick={onPrint}>
      {children}
    </button>
  )
}

export default PrintButton
