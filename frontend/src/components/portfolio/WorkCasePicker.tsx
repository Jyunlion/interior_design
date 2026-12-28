import { Link } from 'react-router'
import { api } from '../../api/client.ts'
import type { Case } from '../../api/types.ts'
import { newWorkOfCasePath, newWorkPath } from '../../lib/portfolioPlaces.ts'
import { listRealCases } from '../../lib/realCases.ts'
import { useLoaded } from '../../lib/useLoaded.ts'
import ErrorText from '../ErrorText.tsx'
import { photoUrl, thumbUrl } from '../../api/fileUrls.ts'

async function everyCase(): Promise<Case[]> {
  const [open, archived] = await Promise.all([listRealCases(), api.listCases(true)])
  const cases = [...open, ...archived]
  return [...cases.filter(({ acceptedAt }) => acceptedAt).sort((a, b) => (b.acceptedAt ?? '').localeCompare(a.acceptedAt ?? '')), ...cases.filter(({ acceptedAt }) => !acceptedAt)]
}

function WorkCasePicker() {
  const cases = useLoaded('portfolio-cases', everyCase)
  return (
    <>
      <h2 className="section-title">照片從哪個案件來？</h2>
      <Link className="button button--secondary button--block" to={`${newWorkPath}?case=0`}>
        不從案件，自己選照片
      </Link>
      {cases.phase === 'loading' && <p className="muted">載入中…</p>}
      <ErrorText message={cases.error} />
      {cases.value && cases.value.length > 0 && (
        <ul className="group" aria-label="案件">
          {cases.value.map((each) => (
            <li key={each.id} className="group__item">
              <Link className="work-case" to={newWorkOfCasePath(each.id)}>
                {each.coverPhotoId ? <img src={thumbUrl(photoUrl(each.coverPhotoId))} alt="" loading="lazy" /> : <span className="work-case__blank" />}
                <span className="work-case__text">
                  <strong>{each.name}</strong>
                  {each.acceptedAt && <span className="muted">已完工</span>}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

export default WorkCasePicker
