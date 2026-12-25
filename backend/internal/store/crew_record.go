package store

import (
	"cmp"
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const maxCrewMemoRunes = 60

type CrewMemoInput struct {
	Memo string `json:"memo"`
}

type CrewMemo struct {
	Memo string `json:"memo"`
}

type CrewDateFact string

const (
	CrewKeptDates        CrewDateFact = "kept"
	CrewAskedReschedule  CrewDateFact = "asked"
	CrewDatesUnconfirmed CrewDateFact = ""
)

type CrewJobRecord struct {
	ID         int64        `json:"id"`
	Trade      string       `json:"trade"`
	StartsOn   string       `json:"startsOn"`
	EndsOn     string       `json:"endsOn"`
	Reported   bool         `json:"reported"`
	Dates      CrewDateFact `json:"dates"`
	Rework     bool         `json:"rework"`
	AgreedPay  *int64       `json:"agreedPay"`
	DayRate    *int64       `json:"dayRate"`
	WorkerDays int64        `json:"workerDays"`
	Memo       string       `json:"memo"`
}

type CrewCaseRecord struct {
	CaseID         int64           `json:"caseId"`
	CaseName       string          `json:"caseName"`
	Jobs           []CrewJobRecord `json:"jobs"`
	Defects        int             `json:"defects"`
	FailedRechecks int             `json:"failedRechecks"`
	DefectsShared  bool            `json:"defectsShared"`
}

type CrewTrack struct {
	Jobs           int    `json:"jobs"`
	Kept           int    `json:"kept"`
	Asked          int    `json:"asked"`
	Reworks        int    `json:"reworks"`
	Defects        int    `json:"defects"`
	FailedRechecks int    `json:"failedRechecks"`
	LastMemo       string `json:"lastMemo"`
	LastMemoCase   string `json:"lastMemoCase"`
}

type CrewRecord struct {
	CrewTrack
	Cases []CrewCaseRecord `json:"cases"`
}

type recordedVisit struct {
	CrewJobRecord
	caseID   int64
	caseName string
	past     bool
	contacts []int64
}

type tradeDefects struct {
	trade           string
	total, rechecks int
}

type crewWorkHistory struct {
	visits  map[int64][]recordedVisit
	defects map[int64][]tradeDefects
}

func (s *Store) crewRecord(ctx context.Context, contactID int64) (CrewRecord, error) {
	history, err := s.crewWorkHistory(ctx, ` AND %s IN (SELECT mine.case_id FROM `+crewAssignmentMatches+` own JOIN crew_assignments mine ON mine.id = own.assignment_id WHERE own.contact_id = ?)`, contactID)
	if err != nil {
		return CrewRecord{}, err
	}
	record := history.recordOf(contactID)
	if len(record.Cases) > maxCrewContactHistory {
		record.Cases = record.Cases[:maxCrewContactHistory]
	}
	return record, nil
}

func (s *Store) allCrewWork(ctx context.Context) (crewWorkHistory, error) {
	return s.crewWorkHistory(ctx, "")
}

func (h crewWorkHistory) addTracks(contacts []CrewContact) {
	byContact := h.byContact()
	for i := range contacts {
		if record := byContact[contacts[i].ID].recordOf(contacts[i].ID); record.Jobs > 0 {
			contacts[i].Track = &record.CrewTrack
		}
	}
}

func (s *Store) crewWorkHistory(ctx context.Context, caseFilter string, args ...any) (crewWorkHistory, error) {
	filterOn := func(column string) string {
		if caseFilter == "" {
			return ""
		}
		return fmt.Sprintf(caseFilter, column)
	}
	history := crewWorkHistory{visits: map[int64][]recordedVisit{}, defects: map[int64][]tradeDefects{}}
	today := s.taipeiToday()
	err := s.togetherUnlessBesideOthers(ctx,
		func(ctx context.Context) error {
			return eachRow(ctx, s.db, "crew work history",
				`SELECT a.id, a.case_id, c.name, a.trade, CAST(`+crewEntryDayOf("a")+` AS TEXT), a.ends_on, a.done_at, a.reschedule_by <> '' AND NOT a.reschedule_after_move,
				   a.rework_requested_at IS NOT NULL, a.agreed_pay, a.day_rate, COALESCE(labor.workers, 0), a.designer_memo, COALESCE(known.contacts, '[]')
				 FROM crew_assignments a JOIN `+realCases+` c ON c.id = a.case_id
				 LEFT JOIN (SELECT m.assignment_id, CAST(json_agg(m.contact_id) AS TEXT) AS contacts FROM `+crewAssignmentMatches+` m GROUP BY m.assignment_id) known ON known.assignment_id = a.id
				 LEFT JOIN (SELECT d.crew_assignment_id, SUM(d.workers) AS workers FROM crew_labor_days d GROUP BY d.crew_assignment_id) labor ON labor.crew_assignment_id = a.id
				 WHERE TRUE`+filterOn("a.case_id")+`
				 ORDER BY a.ends_on DESC, a.id DESC`, args,
				func(row rowScanner) error {
					visit, err := scanRecordedVisit(row, today)
					if err != nil {
						return err
					}
					history.visits[visit.caseID] = append(history.visits[visit.caseID], visit)
					return nil
				})
		},
		func(ctx context.Context) error {
			return eachRow(ctx, s.db, "defects by trade",
				`SELECT p.case_id, p.trade, COUNT(*), COUNT(p.recheck_at) FROM punch_items p WHERE p.trade <> '' AND `+notOfSample("p.case_id")+filterOn("p.case_id")+` GROUP BY p.case_id, p.trade`, args,
				func(row rowScanner) error {
					var caseID int64
					var defects tradeDefects
					if err := row.Scan(&caseID, &defects.trade, &defects.total, &defects.rechecks); err != nil {
						return err
					}
					history.defects[caseID] = append(history.defects[caseID], defects)
					return nil
				})
		})
	return history, err
}

func scanRecordedVisit(row rowScanner, today string) (recordedVisit, error) {
	var visit recordedVisit
	var doneAt sql.NullString
	var asked bool
	var agreedPay, dayRate sql.NullInt64
	var contacts string
	if err := row.Scan(&visit.ID, &visit.caseID, &visit.caseName, &visit.Trade, scanEntryDay(&visit.StartsOn), &visit.EndsOn, &doneAt, &asked,
		&visit.Rework, &agreedPay, &dayRate, &visit.WorkerDays, &visit.Memo, &contacts); err != nil {
		return visit, err
	}
	visit.AgreedPay, visit.DayRate = nullableID(agreedPay), nullableID(dayRate)
	reportedAt := parseTime(doneAt)
	visit.Reported = reportedAt != nil
	visit.past = visit.Reported || visit.EndsOn < today
	switch {
	case asked:
		visit.Dates = CrewAskedReschedule
	case visit.Reported && reportedAt.In(domain.Taipei).Format(time.DateOnly) <= visit.EndsOn:
		visit.Dates = CrewKeptDates
	default:
		visit.Dates = CrewDatesUnconfirmed
	}
	if err := json.Unmarshal([]byte(contacts), &visit.contacts); err != nil {
		return visit, fmt.Errorf("decode crews of a visit: %w", err)
	}
	return visit, nil
}

func (visit recordedVisit) by(contactID int64) bool {
	return slices.Contains(visit.contacts, contactID)
}

func (h crewWorkHistory) byContact() map[int64]crewWorkHistory {
	split := map[int64]crewWorkHistory{}
	for caseID, visits := range h.visits {
		for _, visit := range visits {
			for _, contactID := range visit.contacts {
				if _, started := split[contactID]; !started {
					split[contactID] = crewWorkHistory{visits: map[int64][]recordedVisit{}, defects: h.defects}
				}
				split[contactID].visits[caseID] = visits
			}
		}
	}
	return split
}

func (h crewWorkHistory) recordOf(contactID int64) CrewRecord {
	record := CrewRecord{Cases: []CrewCaseRecord{}}
	for caseID, visits := range h.visits {
		done := CrewCaseRecord{CaseID: caseID, Jobs: []CrewJobRecord{}}
		for _, visit := range visits {
			if visit.past && visit.by(contactID) {
				done.CaseName = visit.caseName
				done.Jobs = append(done.Jobs, visit.CrewJobRecord)
			}
		}
		if len(done.Jobs) == 0 {
			continue
		}
		done.countDefects(h.defects[caseID], visits, contactID)
		record.Cases = append(record.Cases, done)
	}
	slices.SortFunc(record.Cases, func(a, b CrewCaseRecord) int {
		return cmp.Or(cmp.Compare(b.Jobs[0].EndsOn, a.Jobs[0].EndsOn), cmp.Compare(b.Jobs[0].ID, a.Jobs[0].ID))
	})
	record.CrewTrack = trackOf(record.Cases)
	return record
}

func (done *CrewCaseRecord) countDefects(defects []tradeDefects, visits []recordedVisit, contactID int64) {
	for _, defect := range defects {
		if !slices.ContainsFunc(done.Jobs, func(job CrewJobRecord) bool { return domain.SameTrade(job.Trade, defect.trade) }) {
			continue
		}
		if slices.ContainsFunc(visits, func(visit recordedVisit) bool {
			return !visit.by(contactID) && domain.SameTrade(visit.Trade, defect.trade)
		}) {
			done.DefectsShared = true
			continue
		}
		done.Defects += defect.total
		done.FailedRechecks += defect.rechecks
	}
}

func trackOf(cases []CrewCaseRecord) CrewTrack {
	var track CrewTrack
	memoOn := ""
	for _, done := range cases {
		track.Defects += done.Defects
		track.FailedRechecks += done.FailedRechecks
		for _, job := range done.Jobs {
			track.Jobs++
			switch job.Dates {
			case CrewKeptDates:
				track.Kept++
			case CrewAskedReschedule:
				track.Asked++
			}
			if job.Rework {
				track.Reworks++
			}
			if job.Memo != "" && job.EndsOn > memoOn {
				memoOn, track.LastMemo, track.LastMemoCase = job.EndsOn, job.Memo, done.CaseName
			}
		}
	}
	return track
}

func (s *Store) CrewMemoOf(ctx context.Context, assignmentID int64) (CrewMemo, error) {
	var memo CrewMemo
	err := s.db.QueryRowContext(ctx, `SELECT designer_memo FROM crew_assignments WHERE id = ?`, assignmentID).Scan(&memo.Memo)
	return memo, notFoundIfNoRows(err)
}

func (s *Store) SetCrewMemo(ctx context.Context, assignmentID int64, input CrewMemoInput) (CrewMemo, error) {
	memo := CrewMemo{Memo: strings.Join(strings.Fields(input.Memo), " ")}
	if utf8.RuneCountInString(memo.Memo) > maxCrewMemoRunes {
		return CrewMemo{}, fmt.Errorf("%w: crew memo is too long", ErrInvalid)
	}
	result, err := s.db.ExecContext(ctx, `UPDATE crew_assignments SET designer_memo = ? WHERE id = ?`, memo.Memo, assignmentID)
	if err != nil {
		return CrewMemo{}, fmt.Errorf("set crew memo: %w", err)
	}
	if affected, _ := result.RowsAffected(); affected == 0 {
		return CrewMemo{}, ErrNotFound
	}
	return memo, nil
}
