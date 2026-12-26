import { useMemo } from 'react'
import { qrPath } from '../../lib/qrPath.ts'

function WallQr({ url, label }: { url: string; label: string }) {
  const { size, path } = useMemo(() => qrPath(url), [url])
  return (
    <svg className="wall-qr" viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label} shapeRendering="crispEdges">
      <path fill="#fff" d={`M0 0h${size}v${size}H0z`} />
      <path fill="#000" d={path} />
    </svg>
  )
}

export default WallQr
