package store

import (
	"encoding/json"
	"fmt"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const coveredDayReason = "別人代班"

type coveredDays []CrewDates

func coveredDaysOf(assignments string) string {
	return `(SELECT json_agg(json_build_object('startsOn', cover.starts_on, 'endsOn', cover.ends_on) ORDER BY cover.starts_on, cover.id)
		FROM crew_assignments cover WHERE cover.covers_days AND cover.continues_visit_id = ` + assignments + `.id AND cover.called_off_at IS NULL)`
}

func (days coveredDays) offDays() []domain.OffDay {
	var off []domain.OffDay
	for _, dates := range days {
		off = append(off, domain.OffDaysInRange(dates.StartsOn, dates.EndsOn, coveredDayReason)...)
	}
	return off
}

func (days *coveredDays) Scan(value any) error {
	switch raw := value.(type) {
	case nil:
		*days = nil
		return nil
	case string:
		return json.Unmarshal([]byte(raw), (*[]CrewDates)(days))
	case []byte:
		return json.Unmarshal(raw, (*[]CrewDates)(days))
	default:
		return fmt.Errorf("scan covered days: unexpected %T", value)
	}
}

func (a CrewAssignment) CalendarWith(calendar domain.WorkCalendar) domain.WorkCalendar {
	return calendar.WithOffDates(a.CoveredDays)
}
