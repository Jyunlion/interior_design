import { Link } from 'react-router'
import type { LightList } from '../api/types.ts'
import { brightnessBasis, brightnessLabels, brightnessOf, lightsIn, spaceOf } from '../lib/brightness.ts'
import { wiringGap } from '../lib/lightWiring.ts'
import '../styles/lights.css'

type Props = { caseId: number; space: string; list: Pick<LightList, 'lights' | 'spaces' | 'wiringListed'> }

function BrightnessLine({ caseId, space, list }: Props) {
  const place = spaceOf(list.spaces, space)
  const found = place && brightnessOf(place.name, place.areaCm2, lightsIn(place, list.lights))
  if (!place || !found) {
    return null
  }
  if (found.state === 'noArea') {
    return (
      <Link className="light-verdict__ask" to={`/cases/${caseId}/measurements`}>
        還沒量{place.name}的長寬，量了才能估亮度
        <span className="chevron" aria-hidden="true">
          ›
        </span>
      </Link>
    )
  }
  if (found.state === 'noWatts') {
    return <p className="light-verdict__ask muted">{found.names.join('、')}還沒填瓦數或長度，填了才能估亮度</p>
  }
  return (
    <details className="light-verdict">
      <summary>
        <span className={`light-verdict__word light-verdict__word--${found.state}`}>{brightnessLabels[found.state]}</span>
        <span className="light-verdict__number">約 {found.lux} lux</span>
        <span className="light-verdict__why">怎麼算的</span>
      </summary>
      <ul>
        {brightnessBasis(place.name, found).map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </details>
  )
}

function LightSpaceNote({ caseId, space, list }: Props) {
  const place = spaceOf(list.spaces, space)
  const [first] = place ? lightsIn(place, list.lights) : []
  if (!place || first?.space !== space) {
    return null
  }
  const gap = list.wiringListed ? wiringGap(place, list.lights) : ''
  return (
    <>
      <BrightnessLine caseId={caseId} space={space} list={list} />
      {gap && <p className="light-wiring text-warning">{gap}</p>}
    </>
  )
}

export default LightSpaceNote
