import type { ProposalColor, ProposalSince } from '../../api/types.ts'
import { choiceText } from '../../lib/proposals.ts'

function quoted(names: string[] = []): string {
  return names.map((name) => `「${name}」`).join('')
}

function colorNames(colors: ProposalColor[] = []): string[] {
  return colors.map(({ name, hex }) => name || hex)
}

function changesText({ addedPhotos, removedPhotos, addedColors, removedColors, addedOptions, removedOptions }: ProposalSince): string {
  return [
    addedOptions?.length && `多了${quoted(addedOptions)}`,
    removedOptions?.length && `拿掉${quoted(removedOptions)}`,
    addedPhotos && `新增 ${addedPhotos} 張照片`,
    removedPhotos && `拿掉 ${removedPhotos} 張照片`,
    addedColors?.length && `加了顏色${quoted(colorNames(addedColors))}`,
    removedColors?.length && `拿掉顏色${quoted(colorNames(removedColors))}`,
  ]
    .filter(Boolean)
    .join('、')
}

function ProposalSinceNote({ since }: { since: ProposalSince }) {
  const changes = changesText(since)
  if (!since.answeredAt && !changes) {
    return null
  }
  return (
    <section className="card stack" aria-label={`和第 ${since.version} 版比`}>
      {since.answeredAt && (
        <div>
          <strong>{since.option ? `第 ${since.version} 版您${choiceText(since.option, Boolean(since.single))}` : `第 ${since.version} 版您想再調整`}</strong>
          {since.comment && <p className="pre-wrap">{since.comment}</p>}
          {(since.disliked ?? 0) > 0 && <p>標了不要 {since.disliked} 張</p>}
        </div>
      )}
      {changes && (
        <p>
          <strong>這一版</strong>　{changes}
        </p>
      )}
    </section>
  )
}

export default ProposalSinceNote
