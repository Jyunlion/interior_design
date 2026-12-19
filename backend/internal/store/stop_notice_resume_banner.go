package store

import (
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const StopNoticeResumeBannerDays = 7

type crewScheduleNotice struct {
	notice    ShareStopNotice
	resumesOn string
}

func resumeSearchEnd(endsOn string) string {
	end, err := time.Parse(time.DateOnly, endsOn)
	if err != nil {
		return endsOn
	}
	return end.AddDate(0, 0, StopNoticeResumeBannerDays).Format(time.DateOnly)
}

func crewResumeBanner(notice ShareStopNotice, calendar domain.WorkCalendar, sundayWork bool, today string) (ShareStopNotice, bool) {
	resumesOn, _ := calendar.FirstCrewWorkingDay(nextDay(notice.EndsOn), resumeSearchEnd(notice.EndsOn), sundayWork)
	return resumeBannerFor(notice, resumesOn, today)
}

func resumeBannerFor(notice ShareStopNotice, resumesOn, today string) (ShareStopNotice, bool) {
	if today < notice.EndsOn {
		return notice, true
	}
	if resumesOn == "" || today >= resumesOn {
		return ShareStopNotice{}, false
	}
	return ShareStopNotice{Title: notice.Title, StartsOn: notice.StartsOn, EndsOn: notice.EndsOn, CaseNames: notice.CaseNames, ResumesOn: resumesOn}, true
}
