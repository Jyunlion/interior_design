import { useState } from 'react'
import { Link } from 'react-router'
import type { CrewCaseRecord, CrewJobRecord, CrewRecord } from '../../api/types.ts'
import { caseLine, jobLine, recordLines } from '../../lib/crewRecord.ts'
import MoreRows from '../MoreRows.tsx'
import CrewMemoForm from './CrewMemoForm.tsx'
import '../../styles/crew-record.css'
import { schedulePath } from '../../lib/casePlaces.ts'

type Props = { name: string; record: CrewRecord; today: string; onChanged: () => void }

const shownCases = 3

function JobMemo({ job, name, caseName, alone, onChanged }: { job: CrewJobRecord; name: string; caseName: string; alone: boolean; onChanged: () => void }) {
  const [writing, setWriting] = useState(false)
  if (writing) {
    return (
      <CrewMemoForm
        assignmentId={job.id}
        crewName={name}
        initial={job.memo}
        skipLabel="取消"
        onSaved={() => {
          setWriting(false)
          onChanged()
        }}
        onSkip={() => setWriting(false)}
      />
    )
  }
  const which = `${caseName} ${job.trade}`
  return (
    <div className="crew-record__memo">
      {job.memo && (
        <p>
          {!alone && <span className="muted">{job.trade}　</span>}「{job.memo}」
        </p>
      )}
      <button type="button" className="button button--quiet button--small" aria-label={job.memo ? `改這句：${which}` : `＋ 記一句${alone ? '' : ` ${job.trade}`}：${which}`} onClick={() => setWriting(true)}>
        {job.memo ? '改' : `＋ 記一句${alone ? '' : ` ${job.trade}`}`}
      </button>
    </div>
  )
}

function CaseRecord({ done, name, today, onChanged }: { done: CrewCaseRecord; name: string; today: string; onChanged: () => void }) {
  const facts = caseLine(done)
  return (
    <li>
      <Link className="group__link" to={schedulePath(done.caseId, done.jobs[0].id)}>
        <span className="group__main">
          <span className="group__title">{done.caseName}</span>
          {done.jobs.map((job) => (
            <span key={job.id} className="muted">
              {jobLine(job, today)}
            </span>
          ))}
          {facts && <span className="muted">{facts}</span>}
        </span>
      </Link>
      {done.jobs.map((job) => (
        <JobMemo key={job.id} job={job} name={name} caseName={done.caseName} alone={done.jobs.length === 1} onChanged={onChanged} />
      ))}
    </li>
  )
}

function CrewRecordPanel({ name, record, today, onChanged }: Props) {
  const [all, setAll] = useState(false)
  if (record.cases.length === 0) {
    return null
  }
  return (
    <section className="crew-part" aria-label="合作紀錄">
      <h3 className="section-title">合作紀錄</h3>
      <div className="group">
        <div className="crew-record__sum">
          {recordLines(record).map((line) => (
            <p key={line}>{line}</p>
          ))}
        </div>
        <ul className="crew-record__cases">
          {(all ? record.cases : record.cases.slice(0, shownCases)).map((done) => (
            <CaseRecord key={done.caseId} done={done} name={name} today={today} onChanged={onChanged} />
          ))}
          <MoreRows hidden={Math.max(0, record.cases.length - shownCases)} open={all} onToggle={() => setAll(!all)} unit="案" />
        </ul>
      </div>
    </section>
  )
}

export default CrewRecordPanel
