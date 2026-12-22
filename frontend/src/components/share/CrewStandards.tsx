import type { ShareCrewStandard } from '../../api/types.ts'
import ShareFold from './ShareFold.tsx'
import '../../styles/work-standards.css'

const titleId = 'crew-standards-title'

function StandardLines({ standards }: { standards: ShareCrewStandard[] }) {
  const added = standards.filter((standard) => standard.new).length
  return (
    <>
      {added > 0 && <p className="standards-added">你確認進場後，設計師加了或改了 {added} 條</p>}
      <ol className="standards-list">
        {standards.map((standard) => (
          <li key={standard.text}>
            {standard.new && <span className="badge badge--warning">新</span>}
            {standard.text}
          </li>
        ))}
      </ol>
    </>
  )
}

function CrewStandards({ standards, folded }: { standards: ShareCrewStandard[]; folded: boolean }) {
  if (standards.length === 0) {
    return null
  }
  if (folded) {
    return (
      <ShareFold id={titleId} title="施工要求" meta={`${standards.length} 條`}>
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
