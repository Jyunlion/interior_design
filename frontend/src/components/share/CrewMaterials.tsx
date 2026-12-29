import type { ShareCrewMaterial } from '../../api/types.ts'
import { crewMaterialStatus } from '../../lib/crewMaterials.ts'
import CrewIcon from './CrewIcon.tsx'
import ShareFold from './ShareFold.tsx'

function badgeTone(material: ShareCrewMaterial): string {
  if (material.arrivedOn) {
    return 'confirmed'
  }
  return material.lateForCrew ? 'warning' : 'requested'
}

function foldMeta(materials: ShareCrewMaterial[]): string {
  const late = materials.filter((material) => material.lateForCrew).length
  if (late > 0) {
    return `${late} 項晚於您進場`
  }
  const pending = materials.filter((material) => !material.arrivedOn).length
  return pending > 0 ? `${pending} 項未到` : '都已到貨'
}

function CrewMaterials({ materials }: { materials: ShareCrewMaterial[] }) {
  if (materials.length === 0) {
    return null
  }
  const anyLate = materials.some((material) => material.lateForCrew)
  return (
    <ShareFold icon={<CrewIcon shape="materials" />} id="crew-materials-title" title="材料" meta={foldMeta(materials)} metaTone={anyLate ? 'part' : undefined} className="crew-materials">
      <ul className="group">
        {materials.map((material, index) => (
          <li key={index} className="group__item">
            <div className="row">
              <span className="group__title">{material.item}</span>
              <span className={`badge badge--${badgeTone(material)}`}>{crewMaterialStatus(material)}</span>
            </div>
            {material.note && <span className="muted">{material.note}</span>}
            {material.lateForCrew && <p className="text-danger">預計到貨晚於您進場日</p>}
          </li>
        ))}
      </ul>
      <p className="hint">料沒到請直接 LINE 設計師。</p>
    </ShareFold>
  )
}

export default CrewMaterials
