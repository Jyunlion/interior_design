import { useState } from 'react'
import type { StopNotice, StopNoticeResume, StopNoticeResumeCase, StopNoticeResumeCrew } from '../api/types.ts'
import { resumeClientMessage, resumeCrewMessage } from '../lib/stopNotices.ts'
import ErrorText from './ErrorText.tsx'
import ShareActions from './ShareActions.tsx'
import { casePageApi } from '../api/casePage.ts'
import { errorMessage } from '../api/request.ts'
import { formatDay } from '../lib/dateText.ts'
import { unconfirmedResumeCrews } from '../lib/stopNoticeStatus.ts'

type Props = { notice: Pick<StopNotice, 'title'> & { resume: StopNoticeResume } }

type Target = { key: string; token: string; message: string; title: string; previewLabel: string }

function ResumeCaseRow({ notice, entry }: { notice: Pick<StopNotice, 'title'>; entry: StopNoticeResumeCase }) {
  const [target, setTarget] = useState<Target | null>(null)
  const [busyKey, setBusyKey] = useState('')
  const [error, setError] = useState('')

  async function open(key: string, build: () => Promise<Target>) {
    setBusyKey(key)
    try {
      setTarget(await build())
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusyKey('')
    }
  }

  async function clientTarget(): Promise<Target> {
    const { token } = await casePageApi.progressLink(entry.caseId)
    return { key: 'client', token, message: resumeClientMessage(entry), title: `傳給${entry.clientName.trim() || '業主'}`, previewLabel: '預覽進度連結' }
  }

  async function crewTarget(crew: StopNoticeResumeCrew): Promise<Target> {
    const { token, coverHolds } = await casePageApi.crewAssignmentLink(crew.assignmentId)
    return { key: `crew-${crew.assignmentId}`, token, message: resumeCrewMessage(notice, entry, crew, coverHolds), title: `傳給${crew.crewName || crew.trade}`, previewLabel: '預覽師傅連結' }
  }

  return (
    <li>
      <strong>{entry.name}</strong>
      <p>{formatDay(entry.resumesOn)} 起復工</p>
      {entry.crews.length === 0 ? (
        <p className="hint">復工後前 7 個工作天沒有排師傅。</p>
      ) : (
        <ul className="stop-notice-cases">
          {entry.crews.map((crew) => (
            <li key={crew.assignmentId}>
              <p className="stop-notice__sent">
                <span>
                  {formatDay(crew.entersOn)} {crew.trade}・{crew.crewName || '未填師傅'}
                </span>
                <span className={`badge badge--${crew.confirmedAt ? 'confirmed' : 'warning'}`}>{crew.confirmedAt ? '已確認' : '未確認'}</span>
              </p>
              <button
                type="button"
                className="button button--secondary button--small"
                aria-label={`${entry.name}復工訊息：${crew.trade}・${crew.crewName || '未填師傅'}`}
                disabled={busyKey !== ''}
                onClick={() => void open(`crew-${crew.assignmentId}`, () => crewTarget(crew))}
              >
                復工訊息：{crew.trade}・{crew.crewName || '未填師傅'}
              </button>
            </li>
          ))}
        </ul>
      )}
      <button type="button" className="button button--secondary button--small" aria-label={`${entry.name}業主復工訊息`} disabled={busyKey !== ''} onClick={() => void open('client', clientTarget)}>
        業主復工訊息
      </button>
      {target && <ShareActions reveal key={target.key} token={target.token} message={target.message} title={target.title} previewLabel={target.previewLabel} />}
      <ErrorText message={error} />
    </li>
  )
}

function ResumeChecklist({ notice }: Props) {
  const unconfirmed = unconfirmedResumeCrews(notice).length
  return (
    <section className="stack" aria-label="復工清單">
      <h3>復工清單</h3>
      <p className="hint">{unconfirmed > 0 ? `還有 ${unconfirmed} 位師傅沒確認進場。` : '復工第一週的師傅都確認進場了。'}</p>
      {notice.resume.cases.length === 0 ? (
        <p className="muted">套用的案件都已驗收或封存，不用安排復工。</p>
      ) : (
        <ul className="stop-notice-cases">
          {notice.resume.cases.map((entry) => (
            <ResumeCaseRow key={entry.caseId} notice={notice} entry={entry} />
          ))}
        </ul>
      )}
    </section>
  )
}

export default ResumeChecklist
