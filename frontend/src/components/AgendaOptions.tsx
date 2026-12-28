import { useEffect, useRef, useState } from 'react'
import type { AgendaLine } from '../api/types.ts'
import { choosable } from '../lib/meetingAgenda.ts'
import { screenUrl } from '../lib/photoSizes.ts'
import { scrollBehavior } from '../lib/reveal.ts'
import { ownPurchaseText, priceDeltaText } from '../lib/selectionPrice.ts'
import { usePhotoViewing } from '../lib/usePhotoViewing.ts'
import { viewerPhoto } from '../lib/viewerPhoto.ts'
import PhotoViewer from './present/PhotoViewer.tsx'
import { photoUrl } from '../api/fileUrls.ts'
import { optionLetter } from '../lib/format.ts'

type Props = { line: AgendaLine; busy: boolean; onChoose: (optionId: number, chosen: boolean) => Promise<boolean> }

function AgendaOptions({ line, busy, onChoose }: Props) {
  const options = line.options ?? []
  const single = options.length === 1
  const [picked, setPicked] = useState<number | null>(null)
  const viewing = usePhotoViewing()
  const confirm = useRef<HTMLDivElement>(null)
  const open = choosable(line)
  const chosenId = options.find(({ chosen }) => chosen)?.id
  const candidate = options.find(({ id }) => id !== chosenId && (single || id === picked))
  const letterOf = (id: number) => optionLetter(options.findIndex((option) => option.id === id))
  const nameOf = (id: number) => (single ? '' : ` ${letterOf(id)}`)
  const photos = options.flatMap(({ id, spec, photoIds, priceDelta, clientBuys }) => photoIds.map((photoId) => viewerPhoto(photoId, spec, `${line.title}${nameOf(id)}`, spec, ownPurchaseText({ priceDelta, clientBuys }, '業主') || priceDeltaText(priceDelta))))
  const viewed = photos.findIndex(({ item }) => item.id === viewing.viewed)

  useEffect(() => {
    if (picked !== null) {
      confirm.current?.scrollIntoView?.({ behavior: scrollBehavior(), block: 'nearest' })
    }
  }, [picked])

  async function choose(id: number, chosen: boolean) {
    if (await onChoose(id, chosen)) {
      setPicked(null)
    }
  }

  return (
    <>
      <ul className={`agenda-options${single ? ' agenda-options--single' : ''}`} aria-label={`${line.title}的選項`}>
        {options.map(({ id, spec, note, photoIds, priceDelta, clientBuys }) => {
          const isChosen = id === chosenId
          const marked = id === candidate?.id && !single
          const text = (
            <>
              <span className="agenda-option__spec">
                {!single && <b>{letterOf(id)}</b>} {spec}
              </span>
              <span className="agenda-option__price">{ownPurchaseText({ priceDelta, clientBuys }, '業主') || priceDeltaText(priceDelta)}</span>
              {note && <span className="agenda-option__note">{note}</span>}
              {isChosen && line.inPersonAt && <span className="agenda-option__chosen">✓ 當面選定</span>}
            </>
          )
          return (
            <li key={id} className={`agenda-option${isChosen ? ' agenda-option--chosen' : ''}${marked ? ' agenda-option--marked' : ''}${chosenId && !isChosen && !marked ? ' agenda-option--passed' : ''}`}>
              {photoIds.length > 0 && (
                <button type="button" className="agenda-option__photo" aria-label={`看大圖：${spec}`} onClick={() => viewing.open(photoIds[0])}>
                  <img src={screenUrl(photoUrl(photoIds[0]))} alt="" loading="lazy" />
                  {photoIds.length > 1 && <span aria-hidden="true">{photoIds.length} 張</span>}
                </button>
              )}
              {open && !single && !isChosen ? (
                <button type="button" className="agenda-option__text" aria-pressed={marked} disabled={busy} onClick={() => setPicked(marked ? null : id)}>
                  {text}
                </button>
              ) : (
                <div className="agenda-option__text">{text}</div>
              )}
            </li>
          )
        })}
      </ul>
      {open && candidate && (
        <div ref={confirm} className="agenda-choose">
          <button type="button" className="button button--primary button--block" disabled={busy} onClick={() => void choose(candidate.id, true)}>
            {chosenId ? `改成當面選定${nameOf(candidate.id)}` : `業主當面選定${nameOf(candidate.id)}`}
          </button>
          <p className="hint">你幫業主記的，不算業主自己確認</p>
        </div>
      )}
      {open && chosenId && !candidate && (
        <button type="button" className="button button--quiet button--small agenda-options__undo" disabled={busy} onClick={() => void choose(chosenId, false)}>
          改回還沒選
        </button>
      )}
      {viewed >= 0 && <PhotoViewer photos={photos} start={viewed} photoSrc={photoUrl} onClose={viewing.close} />}
    </>
  )
}

export default AgendaOptions
