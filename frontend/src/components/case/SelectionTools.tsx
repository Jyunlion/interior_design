import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { casePageApi } from '../../api/casePage.ts'
import { furnishingsPath } from '../../lib/casePlaces.ts'
import type { DesignShape } from '../../lib/designShapes.ts'
import { showroomPath } from '../../lib/shopTag.ts'
import { scheduleSummary, surfacesPath } from '../../lib/surfaces.ts'
import DesignIcon from '../DesignIcon.tsx'
import '../../styles/selection-tools.css'

type ToolProps = { to: string; shape: DesignShape; name: string; state?: string }

function Tool({ to, shape, name, state }: ToolProps) {
  return (
    <li>
      <Link className="selection-tool" to={to}>
        <DesignIcon shape={shape} />
        <strong>{name}</strong>
        {state && <span className="muted"> {state}</span>}
      </Link>
    </li>
  )
}

function useSurfacesState(caseId: number): string {
  const [state, setState] = useState('')

  useEffect(() => {
    let active = true
    casePageApi
      .getSurfaces(caseId)
      .then((schedule) => active && setState(schedule.finishes.length > 0 ? scheduleSummary(schedule) : ''))
      .catch(() => active && setState(''))
    return () => {
      active = false
    }
  }, [caseId])

  return state
}

function SelectionTools({ caseId, picking }: { caseId: number; picking: boolean }) {
  return (
    <ul className="selection-tools">
      {picking && <Tool to={showroomPath(caseId)} shape="showroom" name="今天去挑" />}
      <Tool to={surfacesPath(caseId, 'selections')} shape="surfaces" name="面材表" state={useSurfacesState(caseId)} />
      <Tool to={furnishingsPath(caseId, 'selections')} shape="furnishings" name="軟裝採購" />
    </ul>
  )
}

export default SelectionTools
