import { shareText } from '../../lib/quoteBook.ts'

function TapeCut({ share }: { share: number }) {
  if (share === 0) {
    return null
  }
  return (
    <div className="tape-cut" aria-hidden="true">
      <div className="tape__track">
        <div className="tape__fill" style={{ width: `${share * 100}%` }} />
      </div>
      <span className="tape-cut__share">{shareText(share)}</span>
    </div>
  )
}

export default TapeCut
