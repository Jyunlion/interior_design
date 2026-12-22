package store

import (
	"cmp"
	"slices"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const (
	StopNoticeResumeLeadDays  = 3
	StopNoticeResumeTrailDays = 7
	StopNoticeResumeWorkdays  = 7
)

type resumeSite struct {
	address   string
	workHours string
	active    bool
	calendar  domain.WorkCalendar
}

type StopNoticeResumeCrew struct {
	AssignmentID int64      `json:"assignmentId"`
	Trade        string     `json:"trade"`
	CrewName     string     `json:"crewName"`
	EntersOn     string     `json:"entersOn"`
	StartsOn     string     `json:"startsOn"`
	EndsOn       string     `json:"endsOn"`
	ConfirmedAt  *time.Time `json:"confirmedAt"`
}

type StopNoticeResumeCase struct {
	CaseID          int64                  `json:"caseId"`
	Name            string                 `json:"name"`
	ClientName      string                 `json:"clientName"`
	Address         string                 `json:"address"`
	WorkHours       string                 `json:"workHours"`
	ResumesOn       string                 `json:"resumesOn"`
	FirstWeekEndsOn string                 `json:"firstWeekEndsOn"`
	Crews           []StopNoticeResumeCrew `json:"crews"`
}

type StopNoticeResume struct {
	Cases []StopNoticeResumeCase `json:"cases"`
}

func resumeWindowOpen(endsOn, today string) bool {
	end, err := time.Parse(time.DateOnly, endsOn)
	if err != nil {
		return false
	}
	opens := end.AddDate(0, 0, -StopNoticeResumeLeadDays).Format(time.DateOnly)
	closes := end.AddDate(0, 0, StopNoticeResumeTrailDays).Format(time.DateOnly)
	return opens <= today && today <= closes
}

func withStopNoticeResume(notices []StopNotice, today string) {
	for i := range notices {
		if resumeWindowOpen(notices[i].EndsOn, today) {
			notices[i].Resume = stopNoticeResume(notices[i])
		}
	}
}

func stopNoticeResume(notice StopNotice) *StopNoticeResume {
	resume := &StopNoticeResume{Cases: []StopNoticeResumeCase{}}
	for _, linked := range notice.Cases {
		if !linked.site.active {
			continue
		}
		if entry, ok := resumeCase(notice.EndsOn, linked); ok {
			resume.Cases = append(resume.Cases, entry)
		}
	}
	return resume
}

func resumeCase(noticeEndsOn string, linked StopNoticeCase) (StopNoticeResumeCase, bool) {
	calendar := linked.site.calendar
	resumesOn, err := calendar.AddWorkingDays(noticeEndsOn, 1)
	if err != nil {
		return StopNoticeResumeCase{}, false
	}
	weekEnd, err := calendar.EndAfterWorkingDays(resumesOn, StopNoticeResumeWorkdays)
	if err != nil {
		return StopNoticeResumeCase{}, false
	}
	entry := StopNoticeResumeCase{
		CaseID: linked.CaseID, Name: linked.Name, ClientName: linked.ClientName,
		Address: linked.site.address, WorkHours: linked.site.workHours,
		ResumesOn: resumesOn, FirstWeekEndsOn: weekEnd, Crews: []StopNoticeResumeCrew{},
	}
	dayAfterNotice := nextDay(noticeEndsOn)
	for _, crew := range linked.Crews {
		earliest := resumesOn
		if crew.sundayWork {
			earliest = dayAfterNotice
		}
		if crew.StartsOn > weekEnd || crew.EndsOn < earliest {
			continue
		}
		entry.Crews = append(entry.Crews, StopNoticeResumeCrew{
			AssignmentID: crew.AssignmentID, Trade: crew.Trade, CrewName: crew.CrewName,
			EntersOn: crewEntersOn(calendar, max(crew.StartsOn, earliest), crew.EndsOn, crew.sundayWork),
			StartsOn: crew.StartsOn, EndsOn: crew.EndsOn, ConfirmedAt: crew.ConfirmedAt,
		})
	}
	slices.SortStableFunc(entry.Crews, func(a, b StopNoticeResumeCrew) int { return cmp.Compare(a.EntersOn, b.EntersOn) })
	return entry, true
}

func crewEntersOn(calendar domain.WorkCalendar, from, until string, sundayWork bool) string {
	if day, ok := calendar.FirstCrewWorkingDay(from, until, sundayWork); ok {
		return day
	}
	return from
}

func nextDay(isoDate string) string {
	day, err := time.Parse(time.DateOnly, isoDate)
	if err != nil {
		return isoDate
	}
	return day.AddDate(0, 0, 1).Format(time.DateOnly)
}
