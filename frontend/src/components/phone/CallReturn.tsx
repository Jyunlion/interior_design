import { Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { phoneAgreementsApi } from '../../api/phoneAgreements.ts'
import type { PhoneAgreementPlace } from '../../api/types.ts'
import { lazyPage } from '../../lib/lazyPage.ts'
import { type CallAbout, callToAskAbout, type ComingBack, forgetCall, rememberCall } from '../../lib/phoneCalls.ts'
import '../../styles/phone-agreements.css'
import { ApiError } from '../../api/request.ts'

const AgreementSheet = lazyPage(() => import('./AgreementSheet.tsx'))

const shownMs = 45_000

type Asking = { place: PhoneAgreementPlace; who: string }

function CallReturn() {
  const [asking, setAsking] = useState<Asking | null>(null)
  const [recording, setRecording] = useState(false)
  const opener = useRef<HTMLElement>(null)
  const checking = useRef(false)

  const check = useCallback((back: ComingBack) => {
    const place = checking.current ? null : callToAskAbout(back)
    if (!place) {
      return
    }
    checking.current = true
    void phoneAgreementsApi
      .draft(place)
      .then(
        ({ crewName }) => setAsking({ place, who: crewName.trim() || '師傅' }),
        (failure) => (failure instanceof ApiError && failure.status === 404 ? forgetCall() : setAsking({ place, who: '師傅' })),
      )
      .finally(() => (checking.current = false))
  }, [])

  useEffect(() => {
    const called = (event: Event) => {
      const about = event.target instanceof Element ? event.target.closest<HTMLElement>('a[data-call]')?.dataset.call : undefined
      if (about) {
        setAsking(null)
        rememberCall(about as CallAbout)
      }
    }
    const seen = () => document.visibilityState === 'visible' && check('seen')
    const focused = () => check('focused')
    check('focused')
    document.addEventListener('click', called, true)
    document.addEventListener('visibilitychange', seen)
    window.addEventListener('focus', focused)
    return () => {
      document.removeEventListener('click', called, true)
      document.removeEventListener('visibilitychange', seen)
      window.removeEventListener('focus', focused)
    }
  }, [check])

  const finish = useCallback(() => {
    forgetCall()
    setRecording(false)
    setAsking(null)
  }, [])

  useEffect(() => {
    if (!asking || recording) {
      return
    }
    const timer = setTimeout(finish, shownMs)
    return () => clearTimeout(timer)
  }, [asking, recording, finish])

  if (!asking) {
    return null
  }
  if (recording) {
    return (
      <Suspense fallback={null}>
        <AgreementSheet place={asking.place} opener={opener} onClose={finish} />
      </Suspense>
    )
  }
  return createPortal(
    <aside className="call-return" aria-label="剛打完電話">
      <button type="button" className="call-return__ask" onClick={() => setRecording(true)}>
        <span role="status">剛和{asking.who}講了什麼？</span>
        <strong>記下來</strong>
      </button>
      <button type="button" className="call-return__close" aria-label="不用記" onClick={finish}>
        ✕
      </button>
    </aside>,
    document.body,
  )
}

export default CallReturn
