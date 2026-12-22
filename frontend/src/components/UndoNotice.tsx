type Props = { removal: { removedLabel: string; undo: () => void } }

function UndoNotice({ removal: { removedLabel, undo } }: Props) {
  if (!removedLabel) {
    return null
  }
  return (
    <div className="notice notice--action" role="status">
      <span>已刪除「{removedLabel}」</span>
      <button type="button" className="button button--quiet button--small" aria-label={`復原「${removedLabel}」`} onClick={undo}>
        復原
      </button>
    </div>
  )
}

export default UndoNotice
