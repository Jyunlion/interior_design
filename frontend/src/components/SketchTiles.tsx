import '../styles/sketch-tiles.css'

export type SketchTile = { fill: string; name?: string; detail?: string; chosen?: boolean }

function SketchTiles({ tiles, title }: { tiles: SketchTile[]; title?: string }) {
  return (
    <>
      {title && <span className="empty-sketch__name">{title}</span>}
      <span className="sketch-tiles">
        {tiles.map(({ fill, name, detail, chosen }) => (
          <span key={`${fill}${name}`} className="sketch-tile">
            <span className={`sketch-tile__fill${chosen ? ' sketch-tile__fill--chosen' : ''}`} style={{ background: fill }} />
            {name && <span className="empty-sketch__name">{name}</span>}
            {detail && <span>{detail}</span>}
          </span>
        ))}
      </span>
    </>
  )
}

export default SketchTiles
