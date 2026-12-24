import type { PlanPinKind } from '../../api/types.ts'

export type MarkKind = PlanPinKind | 'new'

const heads: Record<MarkKind, string> = {
  new: 'M15 2a12 12 0 1 0 0 24a12 12 0 1 0 0-24zM15 8v12M9 14h12',
  outlet: 'M15 2a12 12 0 1 0 0 24a12 12 0 1 0 0-24z',
  cabinet: 'M4 3h22v22H4z',
  selection: 'M15 .5L28.5 14L15 27.5L1.5 14z',
  punch: 'M10 2h10l7 7v10l-7 7H10l-7-7V9z',
  photo: 'M8 2.5h14L29 14l-7 11.5H8L1 14z',
  note: 'M3 4h24l-5 9.5L27 23H3z',
}

type Props = { kind: MarkKind; number?: number; stem?: boolean }

function PlanMark({ kind, number, stem = false }: Props) {
  return (
    <svg className={`plan-mark plan-mark--${kind}`} viewBox={stem ? '-1 -1 32 42' : '-1 -1 32 30'} aria-hidden="true" focusable="false">
      {stem && <path className="plan-mark__stem" d="M15 24V38" />}
      {stem && <circle className="plan-mark__tip" cx="15" cy="38" r="2" />}
      <path className="plan-mark__head" d={heads[kind]} />
      {number !== undefined && (
        <text className="plan-mark__number" x={kind === 'note' ? 13 : 15} y="18.5" textAnchor="middle" fontSize={number > 99 ? 10 : 13}>
          {number}
        </text>
      )}
    </svg>
  )
}

export default PlanMark
