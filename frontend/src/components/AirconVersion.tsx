import type { AirconLine } from '../api/types.ts'
import { isRequestedAircon, requestedAircon } from '../lib/airconUnits.ts'
import AirconSpec from './AirconSpec.tsx'
import ListVersion from './ListVersion.tsx'

function AirconVersion({ lines }: { lines: AirconLine[] }) {
  return <ListVersion lines={lines} show={(line) => (isRequestedAircon(line) ? `${requestedAircon}：${line.place}` : <AirconSpec aircon={line} />)} />
}

export default AirconVersion
