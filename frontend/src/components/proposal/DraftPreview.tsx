import { useEffect, useMemo, useRef } from 'react'
import { type DraftOption, previewOptions, proposalOptionAnchor, shownOptionName } from '../../lib/proposals.ts'
import { coverPhoto } from '../../lib/proposalSpread.ts'
import { bringIntoView, scrollBehavior } from '../../lib/reveal.ts'
import ProposalBoard from '../ProposalBoard.tsx'
import ProposalHero from '../ProposalHero.tsx'
import { photoUrl } from '../../api/fileUrls.ts'

type Props = { title: string; options: DraftOption[]; follow?: number }

function DraftPreview({ title, options, follow }: Props) {
  const previewed = useMemo(() => previewOptions({ options }).map((option) => ({ ...option, name: shownOptionName(option.name, options.length === 1) })), [options])
  const box = useRef<HTMLDivElement>(null)
  const followed = useRef(follow)

  useEffect(() => {
    const option = follow !== undefined && follow !== followed.current ? box.current?.querySelector<HTMLElement>(`#${proposalOptionAnchor({ id: follow })}`) : null
    followed.current = follow
    if (option) {
      bringIntoView(option, 'start', scrollBehavior())
    }
  }, [follow])

  return (
    <div ref={box} className="draft-preview">
      <ProposalHero title={title} options={previewed} photoSrc={photoUrl} heading="h2" />
      <ProposalBoard options={previewed} coverId={coverPhoto(previewed)?.id} photoSrc={photoUrl} />
    </div>
  )
}

export default DraftPreview
