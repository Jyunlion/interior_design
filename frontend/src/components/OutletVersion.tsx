import type { OutletLine } from '../api/types.ts'
import { requestedKind } from '../lib/outlets.ts'
import ListVersion from './ListVersion.tsx'
import OutletSpec from './OutletSpec.tsx'

function OutletVersion({ lines }: { lines: OutletLine[] }) {
  return (
    <ListVersion
      lines={lines}
      show={(line) => (
        <>
          {line.kind === requestedKind ? `${requestedKind}：${line.purpose}` : <OutletSpec outlet={line} />}
          {line.note && <span className="muted">備註：{line.note}</span>}
        </>
      )}
    />
  )
}

export default OutletVersion
