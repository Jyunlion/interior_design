package store

import (
	"database/sql"
	"encoding/json"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const DelayRiskFinishWithinWorkdays = 7

const (
	DelayFinishSoon  = "finishSoon"
	DelayAfterFinish = "afterFinish"
	DelayUnreported  = "unreported"
)

type DelayRisk struct {
	Kind         string `json:"kind"`
	AssignmentID int64  `json:"assignmentId,omitempty"`
	Trade        string `json:"trade,omitempty"`
	CrewName     string `json:"crewName,omitempty"`
	EndsOn       string `json:"endsOn,omitempty"`
	FinishOn     string `json:"finishOn,omitempty"`
	WorkdaysLeft int    `json:"workdaysLeft,omitempty"`
	Unfinished   int    `json:"unfinished,omitempty"`
}

type openCrewEntry struct {
	ID       int64  `json:"id"`
	Trade    string `json:"trade"`
	CrewName string `json:"crewName"`
	EndsOn   string `json:"endsOn"`
	Linked   bool   `json:"linked"`
}

const delayRiskColumn = `
	CASE WHEN archived_at IS NULL AND accepted_at IS NULL THEN
		(SELECT json_agg(json_build_object('id', ka.id, 'trade', ka.trade, 'crewName', ka.crew_name, 'endsOn', ka.ends_on,
			'linked', EXISTS (SELECT 1 FROM share_links l WHERE l.kind = ? AND l.target_id = ka.id AND l.revoked_at IS NULL))
			ORDER BY ka.ends_on, ka.id)
		FROM ` + siteVisits + ` ka WHERE ka.case_id = cases.id AND ka.done_at IS NULL AND ka.ends_on >= ?)
	END`

func delayRiskArgs(now time.Time) []any {
	return []any{ShareCrew, overdueCrewReportSince(now)}
}

func parseOpenCrewEntries(raw sql.NullString) []openCrewEntry {
	if !raw.Valid || raw.String == "" {
		return nil
	}
	var entries []openCrewEntry
	if err := json.Unmarshal([]byte(raw.String), &entries); err != nil {
		return nil
	}
	return entries
}

func delayRisks(c Case, entries []openCrewEntry, today string) []DelayRisk {
	if len(entries) == 0 {
		return nil
	}
	calendar := c.Calendar()
	risks := []DelayRisk{}
	unfinished := 0
	for _, entry := range entries {
		switch {
		case entry.EndsOn >= today:
			unfinished++
			if c.FinishOn != "" && entry.EndsOn > c.FinishOn {
				risks = append(risks, entryRisk(DelayAfterFinish, entry, c.FinishOn))
			}
		case entry.Linked && workdayPassedSince(calendar, entry.EndsOn, today):
			unfinished++
			risks = append(risks, entryRisk(DelayUnreported, entry, ""))
		}
	}
	if c.FinishOn != "" && unfinished > 0 {
		left := workdaysLeft(calendar, today, c.FinishOn)
		if left <= DelayRiskFinishWithinWorkdays {
			risks = append([]DelayRisk{{Kind: DelayFinishSoon, FinishOn: c.FinishOn, WorkdaysLeft: left, Unfinished: unfinished}}, risks...)
		}
	}
	if len(risks) == 0 {
		return nil
	}
	return risks
}

func entryRisk(kind string, entry openCrewEntry, finishOn string) DelayRisk {
	return DelayRisk{Kind: kind, AssignmentID: entry.ID, Trade: entry.Trade, CrewName: entry.CrewName, EndsOn: entry.EndsOn, FinishOn: finishOn}
}

func workdaysLeft(calendar domain.WorkCalendar, today, finishOn string) int {
	if finishOn < today {
		return 0
	}
	return calendar.WorkingDaysBetween(today, finishOn)
}

func workdayPassedSince(calendar domain.WorkCalendar, endsOn, today string) bool {
	return calendar.WorkingDaysBetween(shiftDate(endsOn, 1), shiftDate(today, -1)) >= 1
}

func shiftDate(day string, offset int) string {
	parsed, err := time.Parse(time.DateOnly, day)
	if err != nil {
		return day
	}
	return parsed.AddDate(0, 0, offset).Format(time.DateOnly)
}
