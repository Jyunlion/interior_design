import ErrorText from './ErrorText.tsx'

function CrewPriceNotLoaded({ onClose }: { onClose?: () => void }) {
  return (
    <div className="stack">
      <ErrorText message="師傅報價的畫面沒有下載成功，請確認網路，存好後重新整理再試。" />
      {onClose && (
        <button type="button" className="button button--secondary button--small" onClick={onClose}>
          關閉
        </button>
      )}
    </div>
  )
}

export default CrewPriceNotLoaded
