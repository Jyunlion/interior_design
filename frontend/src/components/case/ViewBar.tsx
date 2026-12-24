type Props<Key extends string> = {
  label: string
  views: readonly { key: Key; label: string }[]
  shown: Key
  dot?: (view: Key) => string
  onShow: (view: Key) => void
}

function ViewBar<Key extends string>({ label, views, shown, dot, onShow }: Props<Key>) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {views.map(({ key, label: name }) => {
        const attention = dot?.(key)
        return (
          <button key={key} type="button" aria-pressed={shown === key} className={`segmented__option${shown === key ? ' segmented__option--active' : ''}`} onClick={() => onShow(key)}>
            {name}
            {attention && <span className="tabs__dot" role="img" aria-label={attention} />}
          </button>
        )
      })}
    </div>
  )
}

export default ViewBar
