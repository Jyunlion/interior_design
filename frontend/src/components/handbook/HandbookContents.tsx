import { blockCount, type BookRoom } from '../../lib/handbook.ts'
import { fittingScale } from '../../lib/roomOutline.ts'
import RoomOutline from '../spaces/RoomOutline.tsx'

const box = { width: 170, height: 120 }

function HandbookContents({ rooms }: { rooms: BookRoom[] }) {
  const sizes = rooms.flatMap(({ size }) => size ?? [])
  const scale = Math.min(...sizes.map((size) => fittingScale(size, box)))
  return (
    <article className="book-sheet book-contents" aria-label="這本裡有">
      <h2>這本裡有</h2>
      <ol>
        {rooms.map(({ key, name, facts, size, blocks }) => (
          <li key={key}>
            {sizes.length > 0 && <div className="book-contents__plan">{size && <RoomOutline {...size} box={box} scale={scale} />}</div>}
            <strong>{name}</strong>
            {facts && <span>{facts}</span>}
            <span>
              {blocks.map((block, index) => (
                <span key={block.part} className="book-contents__count">
                  {`${block.name} ${blockCount(block)}${index < blocks.length - 1 ? '、' : ''}`}
                </span>
              ))}
            </span>
          </li>
        ))}
      </ol>
      {sizes.length > 1 && <p className="book-contents__note">外框照同一個比例畫。</p>}
    </article>
  )
}

export default HandbookContents
