import type { CaseDocument } from '../../api/types.ts'

type Props = { known: CaseDocument; revises: boolean | undefined; onChange: (revises: boolean) => void }

function VersionOrNew({ known, revises, onChange }: Props) {
  const choices = [
    { value: true, label: `第 ${known.version + 1} 版` },
    { value: false, label: '新的一張' },
  ]
  return (
    <div className="version-or-new">
      <p>已經有「{known.title}」，這個檔案是</p>
      <div className="segmented" role="group" aria-label={`${known.title}存成`}>
        {choices.map(({ value, label }) => (
          <button key={label} type="button" className={`segmented__option${value === revises ? ' segmented__option--active' : ''}`} aria-pressed={value === revises} onClick={() => onChange(value)}>
            {label}
          </button>
        ))}
      </div>
    </div>
  )
}

export default VersionOrNew
