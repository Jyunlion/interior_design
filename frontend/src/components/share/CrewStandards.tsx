import type { ShareCrewStandard } from '../../api/types.ts'
import CrewIcon from './CrewIcon.tsx'
import ShareFold from './ShareFold.tsx'
import '../../styles/work-standards.css'

const titleId = 'crew-standards-title'

function StandardLines({ standards }: { standards: ShareCrewStandard[] }) {
  return (
    <ol className="standards-list">
      {standards.map((standard) => (
        <li key={standard.text}>
          {standard.new && <span className="badge badge--warning">新</span>}
          {standard.text}
        </li>
      ))}
    </ol>
  )
}

function CrewStandards({ standards, folded }: { standards: ShareCrewStandard[]; folded: boolean }) {
  if (standards.length === 0) {
    return null
  }
  if (folded) {
    return (
      <ShareFold icon={<CrewIcon shape="standards" />} id={titleId} title="施工要求" meta={`${standards.length} 條`}>
        <StandardLines standards={standards} />
      </ShareFold>
    )
  }
  return (
    <section className="card crew-standards" aria-labelledby={titleId}>
      <h2 id={titleId}>施工要求</h2>
      <StandardLines standards={standards} />
    </section>
  )
}

export default CrewStandards
