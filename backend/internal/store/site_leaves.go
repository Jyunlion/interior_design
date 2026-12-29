package store

import (
	"context"
	"encoding/json"
	"fmt"
	"slices"
	"strings"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type SiteLeave struct {
	By    string    `json:"by"`
	At    time.Time `json:"at"`
	Last  bool      `json:"last"`
	Lines []string  `json:"lines"`
}

type VisitLeave struct {
	WorkOn string `json:"workOn"`
	SiteLeave
}

type LeaveOffer struct {
	Lines     []string `json:"lines"`
	LastLines []string `json:"lastLines"`
	Seen      string   `json:"seen"`
}

type LeaveInput struct {
	Name string `json:"name"`
	Last bool   `json:"last"`
	Seen string `json:"seen"`
}

type CrewLeaveState struct {
	Checks []WorkStandardList
	Own    *SiteLeave
	Left   []int64
}

type WrapUpLeave struct {
	CaseID int64     `json:"caseId"`
	Crew   string    `json:"crew"`
	At     time.Time `json:"at"`
	Last   bool      `json:"last"`
}

const siteLeaveJSON = `CAST(json_build_object('by', v.checked_by, 'at', v.checked_at, 'last', v.was_last, 'lines', CAST(v.lines AS JSON)) AS TEXT)`

const visitLeaves = `COALESCE((SELECT CAST(json_agg(json_build_object('workOn', v.work_on, 'by', v.checked_by, 'at', v.checked_at, 'last', v.was_last, 'lines', CAST(v.lines AS JSON)) ORDER BY v.work_on DESC) AS TEXT)
	FROM site_leave_checks v WHERE v.crew_assignment_id = a.id AND NOT EXISTS (SELECT 1 FROM crew_labor_days d WHERE d.crew_assignment_id = a.id AND d.work_on = v.work_on)), '')`

func decodeVisitLeaves(raw string) ([]VisitLeave, error) {
	if raw == "" {
		return nil, nil
	}
	var leaves []VisitLeave
	if err := json.Unmarshal([]byte(raw), &leaves); err != nil {
		return nil, fmt.Errorf("decode visit leaves: %w", err)
	}
	return leaves, nil
}

func decodeSiteLeave(raw string) (*SiteLeave, error) {
	if raw == "" {
		return nil, nil
	}
	var leave SiteLeave
	if err := json.Unmarshal([]byte(raw), &leave); err != nil {
		return nil, fmt.Errorf("decode site leave: %w", err)
	}
	return &leave, nil
}

func NewLeaveOffer(lists []WorkStandardList, trade string) *LeaveOffer {
	offer := LeaveOffer{Lines: leaveLinesFor(lists, trade), LastLines: leaveLinesOf(lists, LastOneLeaves)}
	if len(offer.Lines)+len(offer.LastLines) == 0 {
		return nil
	}
	offer.Seen = textFingerprint(strings.Join(offer.Lines, "\n") + "\n\n" + strings.Join(offer.LastLines, "\n"))
	return &offer
}

func (s *Store) shiftDay() string {
	return domain.ShiftDay(s.Now())
}

func (a CrewAssignment) AsksLeaveOn(day string) bool {
	if a.CalledOffAt != nil {
		return false
	}
	if a.DoneAt != nil {
		return domain.ShiftDay(*a.DoneAt) == day || a.reportedLaborOn(day)
	}
	if a.DayRate != nil {
		return a.reportedLaborOn(day)
	}
	return a.ConfirmedAt != nil && a.StartsOn < a.EndsOn && a.OnSiteOn(day)
}

func (a CrewAssignment) reportedLaborOn(day string) bool {
	return a.DayRate != nil && slices.ContainsFunc(a.LaborDays, func(labor CrewLaborDay) bool { return labor.WorkOn == day })
}

func (a CrewAssignment) OnSiteOn(day string) bool {
	if a.CalledOffAt != nil || a.StartsOn > day || a.EndsOn < day || (a.DoneAt != nil && domain.ShiftDay(*a.DoneAt) < day) {
		return false
	}
	return !slices.ContainsFunc(a.OffDays, func(off domain.OffDay) bool { return off.Date == day })
}

func (s *Store) CrewLeaveState(ctx context.Context, visit CrewAssignment, day string) (CrewLeaveState, error) {
	var lists, own, left string
	err := s.db.QueryRowContext(ctx, `SELECT COALESCE((SELECT lists FROM studio_leave_checks WHERE id = 1), ''),
		COALESCE((SELECT `+siteLeaveJSON+` FROM site_leave_checks v WHERE v.crew_assignment_id = ? AND v.work_on = ?), ''),
		COALESCE((SELECT CAST(json_agg(v.crew_assignment_id) AS TEXT) FROM site_leave_checks v WHERE v.case_id = ? AND v.work_on = ? AND v.crew_assignment_id IS NOT NULL), '[]')`,
		visit.ID, day, visit.CaseID, day).Scan(&lists, &own, &left)
	if err != nil {
		return CrewLeaveState{}, fmt.Errorf("get site leave: %w", err)
	}
	var state CrewLeaveState
	if state.Checks, err = decodeTradeLines(leaveBook, lists); err != nil {
		return state, err
	}
	if state.Own, err = decodeSiteLeave(own); err != nil {
		return state, err
	}
	if err := json.Unmarshal([]byte(left), &state.Left); err != nil {
		return state, fmt.Errorf("decode crews that left: %w", err)
	}
	return state, nil
}

func (s *Store) LeaveSite(ctx context.Context, visit CrewAssignment, input LeaveInput) error {
	name, err := signerName(input.Name)
	if err != nil {
		return err
	}
	day := s.shiftDay()
	if !visit.AsksLeaveOn(day) {
		return fmt.Errorf("%w: nothing to check before leaving the site", ErrWrongState)
	}
	lists, err := s.ListLeaveChecks(ctx)
	if err != nil {
		return err
	}
	offer := NewLeaveOffer(lists, visit.Trade)
	if offer == nil || strings.TrimSpace(input.Seen) != offer.Seen {
		return fmt.Errorf("%w: the leave checks changed since the page was opened", ErrContentChanged)
	}
	checked := offer.Lines
	if input.Last {
		checked = slices.Concat(offer.Lines, offer.LastLines)
	}
	if len(checked) == 0 || (input.Last && len(offer.LastLines) == 0) {
		return fmt.Errorf("%w: nothing was checked before leaving", ErrInvalid)
	}
	lines, err := json.Marshal(checked)
	if err != nil {
		return fmt.Errorf("encode leave checks: %w", err)
	}
	if _, err := s.db.ExecContext(ctx, `INSERT INTO site_leave_checks (case_id, crew_assignment_id, work_on, lines, was_last, checked_by, checked_at) VALUES (?, ?, ?, ?, ?, ?, ?)
		ON CONFLICT (crew_assignment_id, work_on) WHERE crew_assignment_id IS NOT NULL
		DO UPDATE SET lines = EXCLUDED.lines, was_last = TRUE, checked_by = EXCLUDED.checked_by, checked_at = EXCLUDED.checked_at
		WHERE EXCLUDED.was_last AND NOT site_leave_checks.was_last`,
		visit.CaseID, visit.ID, day, string(lines), input.Last, name, s.timestamp()); err != nil {
		return fmt.Errorf("save site leave: %w", err)
	}
	return nil
}

func (s *Store) LeaveSiteFromSchedule(ctx context.Context, token string, assignmentID int64, input LeaveInput) error {
	id, err := s.crewScheduleAssignmentID(ctx, token, assignmentID, `a.day_rate IS NOT NULL AND a.starts_on <= ?`, s.taipeiToday())
	if err != nil {
		return err
	}
	visit, err := s.GetCrewAssignment(ctx, id)
	if err != nil {
		return err
	}
	return s.LeaveSite(ctx, visit, input)
}

func (s *Store) CheckSiteMyself(ctx context.Context, caseID int64) error {
	result, err := s.db.ExecContext(ctx, `INSERT INTO site_leave_checks (case_id, work_on, lines, was_last, checked_by, checked_at)
		SELECT c.id, ?, '[]', TRUE, '', ? FROM cases c WHERE c.id = ?
		ON CONFLICT (case_id, work_on) WHERE crew_assignment_id IS NULL DO UPDATE SET checked_at = EXCLUDED.checked_at`, s.shiftDay(), s.timestamp(), caseID)
	if err != nil {
		return fmt.Errorf("save the designer's site check: %w", err)
	}
	if affected, _ := result.RowsAffected(); affected == 0 {
		return ErrNotFound
	}
	return nil
}

func (s *Store) ForgetMySiteCheck(ctx context.Context, caseID int64) error {
	if _, err := s.db.ExecContext(ctx, `DELETE FROM site_leave_checks WHERE case_id = ? AND work_on = ? AND crew_assignment_id IS NULL`, caseID, s.shiftDay()); err != nil {
		return fmt.Errorf("forget the designer's site check: %w", err)
	}
	return nil
}

const leavingStartsAtHour = 16

func (s *Store) leavesOfDay(ctx context.Context, day string) ([]WrapUpLeave, error) {
	leaves := []WrapUpLeave{}
	err := eachRow(ctx, s.db, "leaves of the day",
		`SELECT v.case_id, concat_ws(' ', a.trade, NULLIF(v.checked_by, '')), v.checked_at, v.was_last
		 FROM site_leave_checks v JOIN `+realCases+` c ON c.id = v.case_id LEFT JOIN crew_assignments a ON a.id = v.crew_assignment_id
		 WHERE v.work_on = ? AND c.archived_at IS NULL ORDER BY v.checked_at, v.id`, []any{day},
		func(row rowScanner) error {
			var leave WrapUpLeave
			var at string
			err := row.Scan(&leave.CaseID, &leave.Crew, &at, &leave.Last)
			leave.At = mustParseTime(at)
			leaves = append(leaves, leave)
			return err
		})
	return leaves, err
}

func (s *Store) leavesToWrapUp(leaves []WrapUpLeave, checks []WorkStandardList) []WrapUpLeave {
	offer := NewLeaveOffer(checks, "")
	if offer == nil || s.Now().In(domain.Taipei).Hour() < leavingStartsAtHour {
		return nil
	}
	if len(offer.LastLines) == 0 {
		for i := range leaves {
			leaves[i].Last = true
		}
	}
	return leaves
}
