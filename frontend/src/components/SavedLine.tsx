import '../styles/list-cards.css'

function SavedLine({ text }: { text: string }) {
  return text ? (
    <p className="saved-line" role="status">
      ✓ {text}
    </p>
  ) : null
}

export default SavedLine
