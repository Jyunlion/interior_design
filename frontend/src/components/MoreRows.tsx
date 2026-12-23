import '../styles/more-rows.css'

type Props = { hidden: number; open: boolean; onToggle: () => void }

function MoreRows({ hidden, open, onToggle }: Props) {
  if (hidden === 0) {
    return null
  }
  return (
    <li>
      <button type="button" className="more-rows" aria-expanded={open} onClick={onToggle}>
        {open ? '收起' : `還有 ${hidden} 件`}
        <span aria-hidden="true">{open ? ' ▴' : ' ▾'}</span>
      </button>
    </li>
  )
}

export default MoreRows
