import type { ReactNode } from 'react'
import { isStripKind, kelvinText, kelvinTone, lightTotals, lightsTotalText, requestedLight, stripKind, type TotalledLight } from '../../lib/lights.ts'
import { countOutlets, outletCount, outletsTotalText, requestedKind, type CountedOutlet } from '../../lib/outlets.ts'
import '../../styles/equipment-symbols.css'

function Symbol({ name, className = '', children }: { name: string; className?: string; children: ReactNode }) {
  return (
    <svg className={`equipment-symbol${className}`} data-symbol={name} viewBox="0 0 32 32" aria-hidden="true">
      {children}
    </svg>
  )
}

function Plate({ children }: { children?: ReactNode }) {
  return (
    <>
      <rect className="equipment-symbol__body" x="3" y="6" width="26" height="20" rx="3" />
      {children}
    </>
  )
}

const ceiling = <path d="M3 5H29" />

const asking = (
  <>
    <rect className="equipment-symbol__open" x="3" y="6" width="26" height="20" rx="3" />
    <text className="equipment-symbol__unknown" x="16" y="21">
      ？
    </text>
  </>
)

const outletShapes = new Map<string, ReactNode>(Object.entries({
  雙插: (
    <Plate>
      <path d="M8 12v7M12 12v7M20 12v7M24 12v7" />
    </Plate>
  ),
  單插: (
    <Plate>
      <path d="M13 12v7M19 12v7" />
    </Plate>
  ),
  專用迴路: (
    <Plate>
      <path className="equipment-symbol__solid" d="M18 8.5l-7 8.5h4.5l-1.5 6.5 7-8.5h-4.5z" />
    </Plate>
  ),
  'USB 插座': (
    <Plate>
      <rect x="7" y="10" width="18" height="4.5" rx="2.2" />
      <rect x="7" y="17.5" width="18" height="4.5" rx="2.2" />
    </Plate>
  ),
  網路: (
    <Plate>
      <path d="M10 21v-7h3v-3h6v3h3v7zM13.5 21v-3M16 21v-3M18.5 21v-3" />
    </Plate>
  ),
  電視: (
    <>
      <rect className="equipment-symbol__body" x="3" y="7" width="26" height="16" rx="2" />
      <path d="M11 27H21" />
    </>
  ),
  單切開關: (
    <Plate>
      <rect className="equipment-symbol__key" x="11" y="9.5" width="10" height="13" rx="1" />
      <path d="M11 16H21" />
    </Plate>
  ),
  雙切開關: (
    <>
      <rect className="equipment-symbol__body" x="3" y="12" width="10" height="15" rx="2" />
      <rect className="equipment-symbol__body" x="19" y="12" width="10" height="15" rx="2" />
      <path d="M5.5 19.5h5M21.5 19.5h5M8 9C10 4 22 4 24 9" />
    </>
  ),
  燈具出線: (
    <>
      {ceiling}
      <path d="M16 5v7c0 5-6 4-6 8s8 4 8 0" />
      <circle className="equipment-symbol__solid" cx="16" cy="5" r="2.5" />
    </>
  ),
  [requestedKind]: asking,
}))

const lightShapes = new Map<string, ReactNode>(Object.entries({
  嵌燈: (
    <>
      <path d="M3 9H9M23 9H29" />
      <path className="equipment-symbol__body" d="M9 4H23V11H9z" />
      <path className="equipment-symbol__beam" d="M9 15L4 27M16 15V27M23 15L28 27" />
    </>
  ),
  [stripKind]: (
    <>
      <rect className="equipment-symbol__body" x="3" y="8" width="26" height="6" rx="3" />
      <path className="equipment-symbol__beam" d="M7 19v5M13 19v5M19 19v5M25 19v5" />
    </>
  ),
  軌道燈: (
    <>
      {ceiling}
      <path d="M13 5v6" />
      <path className="equipment-symbol__body" d="M10 9l9 5-4 7-9-5z" />
      <path className="equipment-symbol__beam" d="M20 20l3 5M22.5 16l5.5 3" />
    </>
  ),
  吊燈: (
    <>
      {ceiling}
      <path d="M16 5v8" />
      <path className="equipment-symbol__body" d="M16 13c6 0 9 4 9 9H7c0-5 3-9 9-9z" />
      <path className="equipment-symbol__beam" d="M13 26h6" />
    </>
  ),
  吸頂燈: (
    <>
      {ceiling}
      <path className="equipment-symbol__body" d="M5 8H27c0 6-5 8-11 8S5 14 5 8z" />
      <path className="equipment-symbol__beam" d="M9 20l-2 6M16 21v6M23 20l2 6" />
    </>
  ),
  壁燈: (
    <>
      <path d="M5 3V29M5 20h11v-4" />
      <path className="equipment-symbol__body" d="M12 6h8l4 10H8z" />
      <path className="equipment-symbol__beam" d="M22 21l3 5" />
    </>
  ),
  [requestedLight]: asking,
}))

export function OutletSymbol({ kind }: { kind: string }) {
  const shape = outletShapes.get(kind.trim())
  return (
    <Symbol name={shape ? kind.trim() : 'other'}>
      {shape ?? (
        <Plate>
          <circle cx="16" cy="16" r="3" />
        </Plate>
      )}
    </Symbol>
  )
}

export function LightSymbol({ kind }: { kind: string }) {
  const known = isStripKind(kind) ? stripKind : kind.trim()
  const shape = lightShapes.get(known)
  return (
    <Symbol name={shape ? known : 'other'}>
      {shape ?? (
        <>
          <path className="equipment-symbol__body" d="M12 21c0-3-4-4-4-9a8 8 0 0 1 16 0c0 5-4 6-4 9z" />
          <path d="M13 25h6" />
        </>
      )}
    </Symbol>
  )
}

const kelvinColors: [upTo: number, color: string][] = [
  [2850, '#ffb55c'],
  [3250, '#ffcb80'],
  [3750, '#ffe0ae'],
  [4500, '#fff3dc'],
  [5750, '#eef3ff'],
  [Infinity, '#c9dcff'],
]

export function KelvinSwatch({ kelvin, named = false }: { kelvin: number; named?: boolean }) {
  return (
    <span className="kelvin">
      <span className="kelvin__swatch" style={{ background: kelvinColors.find(([upTo]) => kelvin <= upTo)?.[1] }} aria-hidden="true" />
      {named ? `${kelvinText(kelvin)} ${kelvinTone(kelvin)}` : kelvinText(kelvin)}
    </span>
  )
}

export function SymbolLine({ symbol, as: Box = 'div', children }: { symbol: ReactNode; as?: 'div' | 'span'; children: ReactNode }) {
  return (
    <Box className="symbol-line">
      {symbol}
      <Box className="symbol-line__text">{children}</Box>
    </Box>
  )
}

function Totals({ text, count, children }: { text: string; count: string; children: ReactNode }) {
  return (
    <span className="symbol-totals" role="img" aria-label={text}>
      {count && <span>{count}</span>}
      {children}
    </span>
  )
}

function Total({ name, amount, symbol }: { name: string; amount: string; symbol: ReactNode }) {
  return (
    <span className="symbol-totals__part" title={name}>
      {symbol}
      <strong>{amount}</strong>
    </span>
  )
}

export function OutletTotals({ lines }: { lines: CountedOutlet[] }) {
  return (
    <Totals text={outletsTotalText(lines)} count={`共 ${outletCount(lines)} 個`}>
      {countOutlets(lines).map(({ kind, count }) => (
        <Total key={kind} name={kind} amount={String(count)} symbol={<OutletSymbol kind={kind} />} />
      ))}
    </Totals>
  )
}

export function LightTotals({ lines }: { lines: TotalledLight[] }) {
  const { count, kinds, stripCm } = lightTotals(lines)
  return (
    <Totals text={lightsTotalText(lines)} count={count > 0 ? `共 ${count} 盞` : ''}>
      {kinds.map((each) => (
        <Total key={each.kind} name={each.kind} amount={String(each.count)} symbol={<LightSymbol kind={each.kind} />} />
      ))}
      {stripCm > 0 && <Total name={stripKind} amount={`${stripCm} cm`} symbol={<LightSymbol kind={stripKind} />} />}
    </Totals>
  )
}
