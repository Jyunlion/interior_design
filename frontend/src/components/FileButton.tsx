import '../styles/file-button.css'

type Props = { label: string; accept: string; multiple?: boolean; describedBy?: string; onPick: (files: File[]) => void }

function FileButton({ label, accept, multiple = false, describedBy, onPick }: Props) {
  return (
    <label className="button button--secondary button--block file-button">
      {label}
      <input
        className="visually-hidden"
        type="file"
        accept={accept}
        multiple={multiple}
        aria-describedby={describedBy}
        onChange={(event) => {
          const files = [...(event.target.files ?? [])]
          event.target.value = ''
          if (files.length > 0) {
            onPick(files)
          }
        }}
      />
    </label>
  )
}

export default FileButton
