import '../styles/more-rows.css'

type Props = { hidden: number; open: boolean; onToggle: () => void; unit?: string }

function MoreRows({ hidden, open, onToggle, unit = '件' }: Props) {
  if (hidden === 0) {
    return null
  }
  return (
    <li>
      <button type="button" className="more-rows" aria-expanded={open} onClick={onToggle}>
        {open ? '收起' : `還有 ${hidden} ${unit}`}
        <span aria-hidden="true">{open ? ' ▴' : ' ▾'}</span>
      </button>
    </li>
  )
}

export default MoreRows
