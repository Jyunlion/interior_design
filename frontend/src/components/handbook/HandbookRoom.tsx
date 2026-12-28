import { photoUrl, thumbUrl } from '../../api/fileUrls.ts'
import { textOn } from '../../lib/colorMath.ts'
import type { BookBlock, BookRoom } from '../../lib/handbook.ts'
import { screenUrl } from '../../lib/photoSizes.ts'
import RoomOutline from '../spaces/RoomOutline.tsx'

const outlineBox = { width: 190, height: 130 }
const shortList = 6

function Block({ block: { name, swatches, lines } }: { block: BookBlock }) {
  return (
    <section className={`book-block${lines.length <= shortList ? ' book-block--whole' : ''}`} aria-label={name}>
      <h3>{name}</h3>
      <div>
        {swatches.length > 0 && (
          <ul className="book-swatches">
            {swatches.map(({ photoId, place, title, spec }, index) => (
              <li key={index}>
                <img src={thumbUrl(photoUrl(photoId))} alt="" loading="lazy" />
                {place && <span className="book-swatches__place">{place}</span>}
                <strong>{title}</strong>
                {spec && <span>{spec}</span>}
              </li>
            ))}
          </ul>
        )}
        {lines.length > 0 && (
          <ul className="book-lines">
            {lines.map(({ title, detail, value }, index) => (
              <li key={index}>
                <strong>{title}</strong>
                {value && <span className="book-lines__value">{value}</span>}
                {detail && <span className="book-lines__detail">{detail}</span>}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}

function HandbookRoom({ room: { name, facts, size, photos, colors, blocks } }: { room: BookRoom }) {
  return (
    <article className="book-sheet book-room" aria-label={name}>
      <header>
        <div>
          <h2>{name}</h2>
          {facts && <p>{facts}</p>}
        </div>
        {size && <RoomOutline {...size} box={outlineBox} labelled />}
      </header>
      {photos.length > 0 && (
        <div className={`book-photos book-photos--${photos.length}`}>
          {photos.map(({ id, caption }) => (
            <figure key={id}>
              <img src={screenUrl(photoUrl(id))} alt={caption || `${name}示意`} loading="lazy" />
              {caption && <figcaption>{caption}</figcaption>}
            </figure>
          ))}
        </div>
      )}
      {colors.length > 0 && (
        <ul className="book-colors" aria-label="配色">
          {colors.map(({ name: color, hex }) => (
            <li key={hex} style={{ backgroundColor: hex, color: textOn(hex) }}>
              {color || hex}
            </li>
          ))}
        </ul>
      )}
      {blocks.map((block) => (
        <Block key={block.part} block={block} />
      ))}
    </article>
  )
}

export default HandbookRoom
