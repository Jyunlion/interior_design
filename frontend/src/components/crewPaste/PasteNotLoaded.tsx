import ErrorText from '../ErrorText.tsx'

function PasteNotLoaded({ onClose }: { onClose: () => void }) {
  return (
    <div className="stack">
      <ErrorText message="貼上的畫面沒有下載成功，請確認網路，存好後重新整理再試。" />
      <button type="button" className="button button--secondary button--small" onClick={onClose}>
        關閉
      </button>
    </div>
  )
}

export default PasteNotLoaded
