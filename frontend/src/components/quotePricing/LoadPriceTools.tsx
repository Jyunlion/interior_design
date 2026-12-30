import { Suspense, useEffect } from 'react'
import { lazyExtra } from '../../lib/lazyExtra.ts'
import type { QuotePriceToolsProps } from './QuotePriceTools.tsx'

function ToolsNotLoaded({ tool, onClose }: QuotePriceToolsProps) {
  return (
    tool && (
      <div className="notice notice--action notice--warning" role="alert">
        <span>調價的畫面沒有下載成功，請確認網路，重新整理後再試。</span>
        <button type="button" className="button button--secondary button--small" onClick={onClose}>
          知道了
        </button>
      </div>
    )
  )
}

const QuotePriceTools = lazyExtra<QuotePriceToolsProps>(() => import('./QuotePriceTools.tsx'), ToolsNotLoaded)

function LoadPriceTools(props: QuotePriceToolsProps) {
  useEffect(() => void QuotePriceTools.preload(), [])
  return (
    <Suspense fallback={null}>
      <QuotePriceTools {...props} />
    </Suspense>
  )
}

export default LoadPriceTools
