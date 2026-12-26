import { useState } from 'react'
import { mostColors, mostPieces } from '../../lib/boardLayout.ts'
import { isFull, pieceWords, type ShownBoard, type SourceColor, type SourcePiece } from '../../lib/materialBoard.ts'
import { thumbUrl } from '../../api/fileUrls.ts'

type Props = { shown: ShownBoard; listId: string; selected: string; onSelect: (key: string) => void; onPutBack: (key: string) => void }

const fewEnough = 16

function PieceFace({ url, title, place }: SourcePiece) {
  return (
    <>
      <img src={thumbUrl(url)} alt="" loading="lazy" draggable={false} />
      <span className="board-piece__name">{title || place || '照片'}</span>
    </>
  )
}

function ColorFace({ name, hex }: SourceColor) {
  return (
    <>
      <span className="board-piece__color" style={{ backgroundColor: hex }} />
      <span className="board-piece__name">{name || hex}</span>
    </>
  )
}

const plain = (text: string) => text.normalize('NFKC').toLowerCase().replace(/\s+/g, '')

function BoardPieces({ shown, listId, selected, onSelect, onPutBack }: Props) {
  const [query, setQuery] = useState('')
  const { lead, pieces, colors, restPieces, restColors } = shown
  const on = [...(lead ? [lead] : []), ...pieces]
  const found = restPieces.filter((piece) => plain(pieceWords(piece)).includes(plain(query)))
  const listed = query ? found : found.slice(0, fewEnough)
  return (
    <>
      <section className="board-pieces" aria-labelledby="board-on">
        <h2 id="board-on">
          板上 <span className="muted">{on.length}／{mostPieces}</span>
        </h2>
        <ul id={listId} aria-labelledby="board-on">
          {on.map((piece) => (
            <li key={piece.key}>
              <button type="button" className="board-piece" aria-pressed={selected === piece.key} aria-label={piece === lead ? `主照：${pieceWords(piece)}` : pieceWords(piece)} onClick={() => onSelect(selected === piece.key ? '' : piece.key)}>
                <PieceFace {...piece} />
              </button>
              {piece === lead && (
                <span className="board-piece__lead" aria-hidden="true">
                  主照
                </span>
              )}
            </li>
          ))}
        </ul>
      </section>
      {colors.length > 0 && (
        <section className="board-pieces" aria-labelledby="board-colors">
          <h2 id="board-colors">
            配色 <span className="muted">{colors.length}／{mostColors}</span>
          </h2>
          <ul aria-labelledby="board-colors">
            {colors.map((color) => (
              <li key={color.key}>
                <button type="button" className="board-piece" aria-pressed={selected === color.key} aria-label={color.name || color.hex} onClick={() => onSelect(selected === color.key ? '' : color.key)}>
                  <ColorFace {...color} />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {restPieces.length + restColors.length > 0 && (
        <section className="board-pieces board-pieces--rest" aria-labelledby="board-rest">
          <h2 id="board-rest">沒放進去</h2>
          {restPieces.length > fewEnough && <input className="input" type="search" aria-label="找材料" placeholder="找材料" value={query} onChange={(event) => setQuery(event.target.value)} />}
          {query && listed.length === 0 && <p className="muted">找不到符合的材料。</p>}
          <ul aria-labelledby="board-rest">
            {listed.map((piece) => (
              <li key={piece.key}>
                <button type="button" className="board-piece" aria-label={`放進去：${pieceWords(piece)}`} disabled={isFull(shown, piece.key)} onClick={() => onPutBack(piece.key)}>
                  <PieceFace {...piece} />
                </button>
              </li>
            ))}
            {!query &&
              restColors.map((color) => (
                <li key={color.key}>
                  <button type="button" className="board-piece" aria-label={`放進去：${color.name || color.hex}`} disabled={isFull(shown, color.key)} onClick={() => onPutBack(color.key)}>
                    <ColorFace {...color} />
                  </button>
                </li>
              ))}
          </ul>
        </section>
      )}
    </>
  )
}

export default BoardPieces
