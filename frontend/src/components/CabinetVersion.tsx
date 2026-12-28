import type { CabinetLine } from '../api/types.ts'
import CabinetSpec from './CabinetSpec.tsx'
import ListVersion from './ListVersion.tsx'

function CabinetVersion({ lines }: { lines: CabinetLine[] }) {
  return (
    <ListVersion
      lines={lines}
      show={(line) => (
        <>
          <CabinetSpec cabinet={line} />
          {line.note && <span className="muted">備註：{line.note}</span>}
        </>
      )}
    />
  )
}

export default CabinetVersion
