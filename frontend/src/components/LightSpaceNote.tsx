import { Link } from 'react-router'
import type { LightList } from '../api/types.ts'
import { brightnessBasis, brightnessLabels, brightnessMethod, brightnessOf, lightsIn, placeOnScale, spaceOf } from '../lib/brightness.ts'
import { wiringGap } from '../lib/lightWiring.ts'
import HelpFold from './HelpFold.tsx'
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
    <div className="light-scale" role="img" aria-label={`亮度${brightnessLabels[found.state]}`}>
      <span className="light-scale__bar">
        <span className="light-scale__mark" style={{ left: `${placeOnScale(found)}%` }} />
      </span>
      {(['dim', 'enough', 'bright'] as const).map((state) => (
        <span key={state} className={`light-scale__word${state === found.state ? ` light-scale__word--${state}` : ''}`}>
          {brightnessLabels[state]}
        </span>
      ))}
    </div>
  )
}

export function BrightnessHelp({ list }: Pick<Props, 'list'>) {
  const judged = list.spaces.flatMap((place) => {
    const found = brightnessOf(place.name, place.areaCm2, lightsIn(place, list.lights))
    return found && 'lux' in found ? [brightnessBasis(place.name, found)] : []
  })
  if (judged.length === 0) {
    return null
  }
  return (
    <HelpFold topic="亮度怎麼算">
      {[...brightnessMethod, ...judged].map((line) => (
        <span key={line} className="light-basis">
          {line}
        </span>
      ))}
    </HelpFold>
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
