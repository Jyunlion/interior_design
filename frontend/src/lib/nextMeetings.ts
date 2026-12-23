import type { Appointment, ClientIntake } from '../api/types.ts'
import { appointmentWhen } from './appointments.ts'
import { intakeTitle, meetingStage, meetingText } from './clientIntakes.ts'

export type UpcomingMeeting = { key: string; startsOn: string; startsAt: string; text: string; to: string }

function intakeMeeting(intake: ClientIntake): UpcomingMeeting {
  return {
    key: `intake-${intake.id}`,
    startsOn: intake.meetingOn ?? '',
    startsAt: intake.meetingAt ?? '',
    text: `${intakeTitle(intake)} ${meetingText(intake)}`,
    to: `/intakes?open=${intake.id}`,
  }
}

function caseMeeting(visit: Appointment): UpcomingMeeting {
  return {
    key: `case-${visit.caseId}`,
    startsOn: visit.startsOn,
    startsAt: visit.startsAt,
    text: `${visit.caseName} ${appointmentWhen(visit)} ${visit.title}`,
    to: `/cases/${visit.caseId}?tab=schedule`,
  }
}

export function nextMeetings(intakes: ClientIntake[], visits: Appointment[], today: string): UpcomingMeeting[] {
  const ahead = intakes.filter((intake) => meetingStage(intake, today) === 'ahead' && intake.meetingOn !== today).map(intakeMeeting)
  const ofCases = visits.filter((visit) => visit.prospect && !visit.intakeId).map(caseMeeting)
  const sorted = [...ahead, ...ofCases].sort((a, b) => `${a.startsOn} ${a.startsAt}`.localeCompare(`${b.startsOn} ${b.startsAt}`))
  return sorted.filter((meeting, index) => sorted.findIndex((other) => other.key === meeting.key) === index)
}
