import '../styles/family.css'

function FamilyNames({ text }: { text: string }) {
  return text ? <span className="family-names">{text}</span> : null
}

export default FamilyNames
