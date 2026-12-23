import { maxSignerNameLength, type SignerField } from '../../lib/signerName.ts'

function SignerNameField({ field, id }: { field: SignerField; id?: string }) {
  if (field.shared) {
    return null
  }
  if (!field.editing) {
    return (
      <p className="signer-name">
        <span className="muted">署名</span> <strong>{field.name}</strong>
        <button type="button" className="button button--quiet button--small" onClick={field.edit}>
          不是我，改名
        </button>
      </p>
    )
  }
  return (
    <label className="field">
      <span>您的姓名</span>
      <input id={id} className="input" value={field.name} onChange={(e) => field.setName(e.target.value)} maxLength={maxSignerNameLength} autoComplete="name" />
    </label>
  )
}

export default SignerNameField
