import { Suspense, useRef } from 'react'
import { useBackLayer } from '../../lib/backLayer.ts'
import { lazyExtra } from '../../lib/lazyExtra.ts'
import type { ReportSheetProps } from './ReportSheet.tsx'

function ReportNotLoaded({ onClose }: ReportSheetProps) {
  return (
    <div className="sheet-backdrop">
      <p className="notice notice--warning" role="alert">
        回報沒載入，連上網路再試一次。
        <button type="button" className="button button--quiet button--small" onClick={onClose}>
          關閉
        </button>
      </p>
    </div>
  )
}

const ReportSheet = lazyExtra<ReportSheetProps>(() => import('./ReportSheet.tsx'), ReportNotLoaded)

function ReportButton({ title }: { title: string }) {
  const { open, show, close } = useBackLayer('report')
  const button = useRef<HTMLButtonElement>(null)
  return (
    <>
      <button ref={button} type="button" className="report-button no-print" aria-label="卡住了，回報這一頁" aria-haspopup="dialog" onClick={show}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.4 9.4a2.7 2.7 0 1 1 3.9 2.4c-.9.5-1.3 1-1.3 1.9M12 16.8h.1" />
        </svg>
      </button>
      {open && (
        <Suspense fallback={<div className="sheet-backdrop" />}>
          <ReportSheet title={title} opener={button} onClose={close} />
        </Suspense>
      )}
    </>
  )
}

export default ReportButton
