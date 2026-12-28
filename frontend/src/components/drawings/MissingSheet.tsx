import { useState } from 'react'
import { designApi } from '../../api/design.ts'
import { errorMessage } from '../../api/request.ts'
import type { DrawingSetSheet } from '../../api/types.ts'
import type { DocumentGroup } from '../../lib/documents.ts'
import { drawingFileTypes } from '../../lib/drawingFileTypes.ts'
import { neededText, sheetUpload } from '../../lib/drawingSet.ts'
import ErrorText from '../ErrorText.tsx'
import { useRowMenu } from '../useRowMenu.tsx'
import '../../styles/file-button.css'

type Props = {
  caseId: number
  sheet: DrawingSetSheet
  drawings: DocumentGroup[]
  today: string
  onUploaded: () => void
  onPick: (groupId: number) => Promise<unknown>
  onSkip: () => Promise<unknown>
}

function MissingSheet({ caseId, sheet, drawings, today, onUploaded, onPick, onSkip }: Props) {
  const [progress, setProgress] = useState('')
  const [picking, setPicking] = useState(false)
  const [error, setError] = useState('')
  const needed = neededText(sheet, today)

  async function run(work: () => Promise<unknown>) {
    setError('')
    try {
      await work()
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setProgress('')
    }
  }

  async function upload(files: File[]) {
    let sent = 0
    await run(async () => {
      for (const file of files) {
        setProgress(files.length > 1 ? `上傳中 ${sent + 1}／${files.length}` : '上傳中…')
        await designApi.uploadDocument(caseId, file, sheetUpload(sheet, file, files.length === 1))
        sent += 1
      }
    })
    if (sent > 0) {
      onUploaded()
    }
  }

  const { menu } = useRowMenu({
    subject: sheet.name,
    bare: true,
    actions: [
      ...(drawings.length > 0 ? [{ label: '已經上傳過，選是哪一張', onSelect: () => setPicking(true) }] : []),
      { label: '這案不需要', onSelect: () => void run(onSkip) },
    ],
  })

  return (
    <li className="set-sheet">
      <div className="set-sheet__line">
        <div className="group__main">
          <span className="group__title">{sheet.name}</span>
          <span className={needed.urgent ? 'set-sheet__needed set-sheet__needed--soon' : 'set-sheet__needed'}>{needed.text}</span>
        </div>
        <label className={`button button--secondary button--small file-button${progress ? ' set-sheet__busy' : ''}`}>
          {progress || '上傳'}
          <input
            className="visually-hidden"
            type="file"
            accept={drawingFileTypes}
            multiple
            disabled={progress !== ''}
            aria-label={`上傳${sheet.name}`}
            onChange={(event) => {
              const files = [...(event.target.files ?? [])]
              event.target.value = ''
              if (files.length > 0) {
                void upload(files)
              }
            }}
          />
        </label>
        {menu}
      </div>
      {picking && (
        <div className="set-sheet__pick" role="group" aria-label={`哪一張是${sheet.name}`}>
          <span className="muted">哪一張是{sheet.name}？</span>
          <div className="chip-row">
            {drawings.map(({ latest }) => (
              <button key={latest.groupId} type="button" className="chip-link" onClick={() => void run(() => onPick(latest.groupId))}>
                {latest.title}
              </button>
            ))}
            <button type="button" className="button button--quiet button--small" onClick={() => setPicking(false)}>
              取消
            </button>
          </div>
        </div>
      )}
      <ErrorText message={error} />
    </li>
  )
}

export default MissingSheet
