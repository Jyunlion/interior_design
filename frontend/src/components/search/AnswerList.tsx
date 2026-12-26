import { useState } from 'react'
import { Link } from 'react-router'
import type { SearchAnswer } from '../../api/types.ts'
import { telHref } from '../../lib/contactLinks.ts'
import { viewAnswer } from '../../lib/searchAnswers.ts'
import LineShareLink from '../LineShareLink.tsx'
import MoreRows from '../MoreRows.tsx'

const rowsBeforeFolding = 6

function AnswerRow({ answer }: { answer: SearchAnswer }) {
  const { to, title, client, ended, lines, crew, progress } = viewAnswer(answer)
  return (
    <li className={crew || progress ? 'crew-row' : undefined}>
      <Link className="group__link" to={to}>
        <span className="group__main">
          <span className="group__title">
            {title}
            {client && <span className="search-answers__client">{client}</span>}
            {ended && <span className="badge search-hits__badge">{ended}</span>}
          </span>
          {lines.map((line) => (
            <span key={line} className="search-answers__line">
              {line}
            </span>
          ))}
        </span>
        {!crew && !progress && (
          <span className="chevron" aria-hidden="true">
            ›
          </span>
        )}
      </Link>
      {crew && (
        <span className="crew-row__actions">
          <a className="button button--secondary button--small" href={telHref(crew.phone)} data-call={`visit:${crew.visitId}`} aria-label={`撥打給${crew.name || title}`}>
            撥打
          </a>
        </span>
      )}
      {progress && (
        <span className="crew-row__actions">
          <a className="button button--quiet button--small" href={progress.url} target="_blank" rel="noreferrer" aria-label={`打開：${title}`}>
            打開
          </a>
          <LineShareLink className="button button--line button--small" message={progress.message} label={`傳 LINE：${title}`}>
            傳 LINE
          </LineShareLink>
        </span>
      )}
    </li>
  )
}

function AnswerList({ answers }: { answers: SearchAnswer[] }) {
  const [open, setOpen] = useState(false)
  const shown = open ? answers : answers.slice(0, rowsBeforeFolding)
  return (
    <section className="stack" aria-label="答案">
      <ul className="group search-answers">
        {shown.map((answer) => (
          <AnswerRow key={viewAnswer(answer).key} answer={answer} />
        ))}
        <MoreRows hidden={Math.max(0, answers.length - rowsBeforeFolding)} open={open} onToggle={() => setOpen(!open)} unit="筆" />
      </ul>
    </section>
  )
}

export default AnswerList
