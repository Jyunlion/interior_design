import ActionBar from '../ActionBar.tsx'

type Props = { text: string; onEnd: () => void; onAdd: () => void; onAddCase?: () => void }

function TrialBar({ text, onEnd, onAdd, onAddCase }: Props) {
  return (
    <ActionBar status={text}>
      <button type="button" className="button button--secondary" onClick={onEnd}>
        回到原本
      </button>
      {onAddCase && (
        <button type="button" className="button button--secondary" onClick={onAddCase}>
          再接一案
        </button>
      )}
      <button type="button" className="button button--primary" onClick={onAdd}>
        ＋ 加一筆
      </button>
    </ActionBar>
  )
}

export default TrialBar
