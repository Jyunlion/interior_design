import type { LightLine } from '../api/types.ts'
import { isRequestedLight, requestedLight } from '../lib/lights.ts'
import LightSpec from './LightSpec.tsx'
import ListVersion from './ListVersion.tsx'

function LightVersion({ lines }: { lines: LightLine[] }) {
  return <ListVersion lines={lines} show={(line) => (isRequestedLight(line) ? `${requestedLight}：${line.purpose}` : <LightSpec light={line} />)} />
}

export default LightVersion
