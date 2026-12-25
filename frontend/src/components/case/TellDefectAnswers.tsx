import { useState } from 'react'
import { acceptanceApi } from '../../api/acceptance.ts'
import type { Case, DefectReport } from '../../api/types.ts'
import { defectAnswersMessage } from '../../lib/defectAnswers.ts'
import { useFreshLoad } from '../../lib/useFreshLoad.ts'
import ShareActions from '../ShareActions.tsx'

export type ToldCase = Pick<Case, 'id' | 'name' | 'clientName'>

type Props = { of: ToldCase; answered: DefectReport[]; waiting: number; onTold: () => Promise<boolean> }

function TellDefectAnswers({ of, answered, waiting, onTold }: Props) {
  const [told, setTold] = useState(false)
  if (answered.length > 0) {
    return <AnswersMessage of={of} answered={answered} waiting={waiting} onTold={async () => setTold(await onTold())} />
  }
  return told && waiting === 0 ? (
    <p className="saved-line" role="status">
      ✓ 回覆已傳給業主
    </p>
  ) : null
}

type MessageProps = Omit<Props, 'onTold'> & { onTold: () => Promise<void> }

function AnswersMessage({ of, answered, waiting, onTold }: MessageProps) {
  const [token, setToken] = useState<string | null>(null)
  useFreshLoad(of.id, () => acceptanceApi.record(of.id), (record) => setToken(record.token ?? ''), () => setToken(''))
  if (token === null) {
    return null
  }
  return (
    <ShareActions
      token={token}
      title={`告訴業主 ${answered.length} 處的回覆`}
      message={defectAnswersMessage(of, answered, waiting)}
      lineTone={waiting > 0 ? 'secondary' : 'primary'}
      onShared={() => void onTold()}
    />
  )
}

export default TellDefectAnswers
