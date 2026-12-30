import '../../styles/sketch-tiles.css'
import '../../styles/sheet-sketches.css'

const sheets = [
  { name: '平面圖', path: 'M8 8h84v54H8zM8 38h34M42 8v18M42 34v28M66 62V44M66 36V8M66 30h26' },
  { name: '水電圖', path: 'M8 8h84v54H8zM20 52V24h26M46 24a4 4 0 1 0 8 0 4 4 0 1 0-8 0M54 24h24v22M74 46h8v8h-8zM16 48h8v8h-8z' },
  { name: '天花板圖', path: 'M8 8h84v54H8zM20 18h60v34H20zM32 28a3 3 0 1 0 6 0 3 3 0 1 0-6 0M62 28a3 3 0 1 0 6 0 3 3 0 1 0-6 0M32 42a3 3 0 1 0 6 0 3 3 0 1 0-6 0M62 42a3 3 0 1 0 6 0 3 3 0 1 0-6 0' },
]

function SheetSketches() {
  return (
    <span className="sketch-tiles">
      {sheets.map(({ name, path }) => (
        <span key={name} className="sketch-tile">
          <svg className="sheet-sketch" viewBox="0 0 100 70">
            <path d={path} />
          </svg>
          <span className="empty-sketch__name">{name}</span>
        </span>
      ))}
    </span>
  )
}

export default SheetSketches
