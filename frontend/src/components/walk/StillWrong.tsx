import { useEffect, useRef, useState } from 'react'
import type { PunchItem } from '../../api/types.ts'
import { describeDefect, recheckWords } from '../../lib/defectWords.ts'
import type { MarkSpot } from '../../lib/photoMark.ts'
import { shrinkPhoto } from '../../lib/photoResize.ts'
import { useCamera } from '../../lib/useCamera.ts'
import { useUnsavedEdit } from '../../lib/unsavedEdits.ts'
import CameraBar from '../spots/CameraBar.tsx'
import CameraView from '../spots/CameraView.tsx'
import MarkStage from './MarkStage.tsx'
import ThenAndNow from './ThenAndNow.tsx'
import WordChips from './WordChips.tsx'

export type Complaint = { note: string; photo: File | null; mark?: MarkSpot }

type Props = { item: PunchItem; busy: boolean; error: string; last: boolean; onSend: (complaint: Complaint) => Promise<boolean>; onBack: () => void; onClose: () => void }

function NowCamera({ title, onShot, onClose }: { title: string; onShot: (file: File) => Promise<void>; onClose: () => void }) {
  return <CameraView camera={useCamera()} title={title} references={[]} ratio={null} blank="拍下現在的樣子" onShot={onShot} onClose={onClose} />
}

function StillWrong({ item, busy, error, last, onSend, onBack, onClose }: Props) {
  const [words, setWords] = useState<string[]>([])
  const [typed, setTyped] = useState('')
  const [shooting, setShooting] = useState(false)
  const [shot, setShot] = useState<{ file: File; url: string } | null>(null)
  const [mark, setMark] = useState<MarkSpot>()
  const element = useRef<HTMLElement>(null)
  const url = shot?.url

  useEffect(
    () => () => {
      if (url) {
        URL.revokeObjectURL(url)
      }
    },
    [url],
  )

  const send = () => onSend({ note: describeDefect(words, typed), photo: shot?.file ?? null, mark })
  const save = useUnsavedEdit({ dirty: !busy && (words.length > 0 || typed.trim() !== '' || shot !== null), what: '還要改的說明', save: send, element, notSent: true })

  if (shooting) {
    return (
      <NowCamera
        title={item.location || '缺失'}
        onShot={async (file) => {
          const small = await shrinkPhoto(file)
          setShot({ file: small, url: URL.createObjectURL(small) })
          setMark(undefined)
          setShooting(false)
        }}
        onClose={() => setShooting(false)}
      />
    )
  }
  return (
    <main ref={element} className="spot-camera walk-details">
      <CameraBar title={item.location || '缺失'} onClose={onClose} onSkip={onBack} skipLabel="返回" />
      {shot ? <MarkStage url={shot.url} mark={mark} onMark={setMark} /> : <ThenAndNow item={item} />}
      <div className="spot-camera__controls">
        <WordChips label="哪裡還沒好" words={recheckWords} picked={words} typed={typed} onPick={setWords} onType={setTyped} />
        {error && (
          <p className="spot-camera__error" role="alert">
            {error}
          </p>
        )}
        <div className="spot-camera__decide">
          <button type="button" className="button button--secondary" disabled={busy} onClick={() => setShooting(true)}>
            {shot ? '重拍' : '拍一張'}
          </button>
          <button type="button" className="button button--primary" disabled={busy} aria-busy={busy} onClick={() => void save()}>
            {last ? '還要改，看結果' : '還要改，下一項'}
          </button>
        </div>
      </div>
    </main>
  )
}

export default StillWrong
