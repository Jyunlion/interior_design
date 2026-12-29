import { useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router'
import { intakeApi } from '../../api/intakes.ts'
import { intakeMessage } from '../../lib/clientIntakes.ts'
import { recordTodoReminder } from '../../lib/clientTodoReminders.ts'
import { leadAction, newCasePath, type LeadActionView } from '../../lib/leadActions.ts'
import type { Prospect } from '../../lib/prospects.ts'
import { copyText, lineShareUrl, shareUrl } from '../../lib/share.ts'
import ErrorText from '../ErrorText.tsx'
import ItemActionsMenu, { type ItemAction } from '../ItemActionsMenu.tsx'
import { ProspectNameForm } from './IntakeTextForm.tsx'
import MeetingForm from './MeetingForm.tsx'
import PauseForm from './PauseForm.tsx'
import { leadApi } from '../../api/leads.ts'
import { errorMessage } from '../../api/request.ts'
import { estimatePath } from '../../lib/casePlaces.ts'

type Form = 'meeting' | 'pause' | 'name'

type Props = { prospect: Prospect; compact?: boolean; leads?: boolean; onChanged: () => void }

export type ProspectActions = { step: LeadActionView | null; main: ReactNode; menu: ReactNode; form: ReactNode; message: ReactNode; openMeeting: () => void }

const portfolioLinkOf = ({ intake }: Prospect) => (intake?.portfolio ? shareUrl(intake.portfolio.token) : '')

export function useProspectActions({ prospect, compact = false, leads = true, onChanged }: Props): ProspectActions {
  const { name, lead, paused, intake } = prospect
  const [form, setForm] = useState<Form | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const navigate = useNavigate()
  const size = compact ? ' button--small' : ''
  const step = lead ? leadAction(lead, portfolioLinkOf(prospect)) : null
  const goTo = (label: string, to: string): ItemAction[] => (step && 'to' in step && step.to === to ? [] : [{ label, onSelect: () => void navigate(to) }])

  async function run(action: () => Promise<unknown>) {
    setBusy(true)
    try {
      await action()
      setError('')
      onChanged()
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  function mainStep(): ReactNode {
    if (step && lead) {
      if ('to' in step) {
        return (
          <Link className={`button${size} ${leads && lead.waitingFor === 'designer' ? 'button--primary' : 'button--secondary'}`} to={step.to} aria-label={`${step.label}：${name}`}>
            {step.label}
          </Link>
        )
      }
      const record = () => void run(() => (lead.reminder ? recordTodoReminder(lead.id, lead.reminder) : intakeApi.recordReminder(lead.id)))
      return (
        <a className={`button${size} ${leads ? 'button--line' : 'button--secondary button--line-next'}`} href={lineShareUrl(step.message)} target="_blank" rel="noreferrer" aria-label={`${step.label}：${name}`} onClick={step.records ? record : undefined}>
          {step.label}
        </a>
      )
    }
    if (paused) {
      return (
        <button type="button" className={`button${size} button--secondary`} aria-label={`恢復洽談：${name}`} disabled={busy} onClick={() => void run(() => leadApi.resume(paused.kind, paused.id))}>
          恢復洽談
        </button>
      )
    }
    if (intake?.caseId) {
      return (
        <Link className={`button${size} button--secondary`} to={`/cases/${intake.caseId}`} aria-label={`看案件：${name}`}>
          看案件
        </Link>
      )
    }
    return (
      intake?.status === 'disabled' && (
        <button type="button" className={`button${size} button--secondary`} aria-label={`重新啟用連結：${name}`} disabled={busy} onClick={() => void run(() => intakeApi.enable(intake.id))}>
          重新啟用連結
        </button>
      )
    )
  }

  function otherActions(): ItemAction[] {
    if (!lead) {
      return []
    }
    const pause = { label: '暫不進行', onSelect: () => setForm('pause') }
    if (lead.kind === 'case') {
      return [...goTo('看案件', `/cases/${lead.id}`), ...goTo('抓概算', estimatePath(lead.id)), ...goTo('編輯案件', `/cases/${lead.id}/edit`), pause]
    }
    const copyLink = {
      label: '複製調查連結',
      onSelect: () => {
        const link = shareUrl(lead.token ?? '')
        void copyText(intakeMessage(lead.clientName ?? '', link, portfolioLinkOf(prospect))).then((done) => {
          setCopied(done)
          setError(done ? '' : `複製不了，請長按選取：${link}`)
        })
      },
    }
    if (lead.step === 'intake_waiting') {
      return [copyLink, ...(intake ? [{ label: '改稱呼', onSelect: () => setForm('name') }] : []), pause]
    }
    const arranged = Boolean(lead.nextAppointment || lead.metOn)
    return [
      ...(intake ? [{ label: arranged ? '改見面時間' : '約好了，記時間', onSelect: () => setForm('meeting') }] : []),
      ...goTo('建立案件', newCasePath(lead.id)),
      ...goTo('建案抓概算', newCasePath(lead.id, 'estimate')),
      copyLink,
      pause,
    ]
  }

  function openedForm(): ReactNode {
    const close = () => setForm(null)
    const saved = () => {
      close()
      onChanged()
    }
    if (form === 'pause' && lead) {
      return <PauseForm lead={lead} onPaused={saved} onCancel={close} />
    }
    if (form === 'meeting' && intake) {
      return <MeetingForm intake={intake} onSaved={saved} onCancel={close} />
    }
    return form === 'name' && intake && <ProspectNameForm intake={intake} onSaved={saved} onCancel={close} />
  }

  const others = otherActions()
  return {
    step,
    main: mainStep(),
    menu: others.length > 0 && <ItemActionsMenu label={`更多：${name}`} text={compact ? undefined : '更多'} bare={compact} actions={others} />,
    form: openedForm(),
    message: (
      <>
        <ErrorText message={error} />
        {copied && !error && (
          <p className="hint" role="status">
            ✓ 已複製，貼到 LINE 給對方
          </p>
        )}
      </>
    ),
    openMeeting: () => setForm('meeting'),
  }
}
