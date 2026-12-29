import Segmented from '../Segmented.tsx'

type Props = { onlyMe: boolean; onChange: (onlyMe: boolean) => void }

const choices = [
  { value: false, label: '業主看得到' },
  { value: true, label: '只給自己看' },
]

function LogAudience({ onlyMe, onChange }: Props) {
  return <Segmented label="這篇日誌給誰看" choices={choices} value={onlyMe} onChoose={onChange} />
}

export default LogAudience
