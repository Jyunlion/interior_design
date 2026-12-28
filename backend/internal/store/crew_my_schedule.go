package store

import (
	"cmp"
	"context"
	"database/sql"
	"fmt"
	"slices"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const maxCrewScheduleVisits = 200

type CrewScheduleVisit struct {
	ID              int64              `json:"id"`
	Trade           string             `json:"trade"`
	CaseName        string             `json:"caseName"`
	Address         string             `json:"address"`
	StartsOn        string             `json:"startsOn"`
	EndsOn          string             `json:"endsOn"`
	Confirmed       bool               `json:"confirmed"`
	Rescheduling    bool               `json:"rescheduling"`
	DateChange      *CrewDates         `json:"dateChange,omitempty"`
	Done            bool               `json:"-"`
	CalledOff       bool               `json:"calledOff,omitempty"`
	CrewToken       string             `json:"crewToken"`
	CaseAccepted    bool               `json:"-"`
	PaidByDay       bool               `json:"-"`
	WorkHours       string             `json:"workHours"`
	OffDays         []domain.OffDay    `json:"offDays"`
	ScheduleOffDays []domain.OffDay    `json:"-"`
	Labor           *CrewScheduleLabor `json:"labor,omitempty"`
	Fingerprint     string             `json:"fingerprint"`
	Needs           []CrewNeed         `json:"needs,omitempty"`
}

type CrewUnreportedVisit struct {
	ID           int64  `json:"id"`
	Trade        string `json:"trade"`
	CaseName     string `json:"caseName"`
	StartsOn     string `json:"startsOn"`
	EndsOn       string `json:"endsOn"`
	Rescheduling bool   `json:"rescheduling"`
	CrewToken    string `json:"crewToken"`
}

type CrewScheduleLabor struct {
	TodayWorkers int  `json:"todayWorkers"`
	DesignerSet  bool `json:"designerSet"`

	Leave *CrewScheduleLeave `json:"leave,omitempty"`
}

type CrewScheduleLeave struct {
	LeaveOffer
	Answer *SiteLeave `json:"answer,omitempty"`
}

type CrewScheduleLaborInput struct {
	Name    string `json:"name"`
	Workers int    `json:"workers"`
}

type CrewSchedule struct {
	CrewName  string              `json:"crewName"`
	Visits    []CrewScheduleVisit `json:"visits"`
	Insurance CrewInsuranceInput  `json:"insurance"`

	Unreported []CrewUnreportedVisit `json:"unreported,omitempty"`
	Finished   []CrewFinishedVisit   `json:"finished,omitempty"`
}

func (schedule *CrewSchedule) SplitByToday(today string) {
	upcoming := []CrewScheduleVisit{}
	for _, visit := range schedule.Visits {
		switch {
		case visit.Done:
		case visit.EndsOn >= today:
			upcoming = append(upcoming, visit)
		case visit.CrewToken != "" && !visit.CaseAccepted && !visit.CalledOff:
			schedule.Unreported = append(schedule.Unreported, CrewUnreportedVisit{ID: visit.ID, Trade: visit.Trade, CaseName: visit.CaseName,
				StartsOn: visit.StartsOn, EndsOn: visit.EndsOn, Rescheduling: visit.Rescheduling, CrewToken: visit.CrewToken})
		}
	}
	schedule.Visits = upcoming
}

func (s *Store) CrewScheduleToken(ctx context.Context, contactID int64) (string, error) {
	var token sql.NullString
	err := s.db.QueryRowContext(ctx, `SELECT schedule_token FROM crew_contacts WHERE id = ?`, contactID).Scan(&token)
	if err != nil {
		return "", notFoundIfNoRows(err)
	}
	return token.String, nil
}

func (s *Store) RotateCrewScheduleLink(ctx context.Context, contactID int64) (string, error) {
	token, err := randomToken()
	if err != nil {
		return "", err
	}
	if err := s.setCrewScheduleToken(ctx, contactID, token); err != nil {
		return "", err
	}
	return token, nil
}

func (s *Store) RevokeCrewScheduleLink(ctx context.Context, contactID int64) error {
	return s.setCrewScheduleToken(ctx, contactID, nil)
}

func (s *Store) setCrewScheduleToken(ctx context.Context, contactID int64, token any) error {
	result, err := s.db.ExecContext(ctx,
		`UPDATE crew_contacts SET schedule_token = ?, schedule_last_opened_at = NULL, updated_at = ? WHERE id = ?`, token, s.timestamp(), contactID)
	if err != nil {
		return fmt.Errorf("set crew schedule link: %w", err)
	}
	if affected, _ := result.RowsAffected(); affected == 0 {
		return ErrNotFound
	}
	return nil
}

func (s *Store) CrewScheduleByToken(ctx context.Context, token, from string) (CrewSchedule, error) {
	if token == "" {
		return CrewSchedule{}, ErrNotFound
	}
	var contactID int64
	var schedule CrewSchedule
	err := s.db.QueryRowContext(ctx, `SELECT id, name, insurance_expires_on, insurance_note FROM crew_contacts WHERE schedule_token = ?`, token).
		Scan(&contactID, &schedule.CrewName, &schedule.Insurance.ExpiresOn, &schedule.Insurance.Note)
	if err != nil {
		return CrewSchedule{}, notFoundIfNoRows(err)
	}
	schedule.Visits, err = s.crewScheduleVisits(ctx, contactID, from)
	if err != nil {
		return CrewSchedule{}, err
	}
	return schedule, nil
}

func (s *Store) taipeiToday() string {
	return s.Now().In(domain.Taipei).Format(time.DateOnly)
}

func laborReportableToday(visit CrewScheduleVisit, today string) bool {
	return visit.PaidByDay && !visit.Done && !visit.CalledOff && visit.StartsOn <= today && visit.EndsOn >= today
}

func scheduleLeave(trade, checks, left string) (*CrewScheduleLeave, error) {
	lists, err := decodeTradeLines(leaveBook, checks)
	if err != nil {
		return nil, err
	}
	answer, err := decodeSiteLeave(left)
	if err != nil {
		return nil, err
	}
	offer := NewLeaveOffer(lists, trade)
	if offer == nil {
		return nil, nil
	}
	return &CrewScheduleLeave{LeaveOffer: *offer, Answer: answer}, nil
}

func (s *Store) crewScheduleVisits(ctx context.Context, contactID int64, from string) ([]CrewScheduleVisit, error) {
	today := s.taipeiToday()
	rows, err := s.db.QueryContext(ctx,
		`SELECT a.id, a.trade, c.name, c.address, a.starts_on, a.ends_on,
		        a.confirmed_at IS NOT NULL, a.reschedule_requested_at IS NOT NULL, a.done_at IS NOT NULL, a.called_off_at IS NOT NULL, c.accepted_at IS NOT NULL,
		        COALESCE((SELECT l.token FROM share_links l WHERE l.kind = ? AND l.target_id = a.id AND l.revoked_at IS NULL
		                  ORDER BY l.created_at DESC LIMIT 1), ''),
		        a.day_rate IS NOT NULL, COALESCE(d.workers, 0), COALESCE(d.reported_by = '' OR d.corrected_at IS NOT NULL, false),
		        CASE WHEN d.work_on = ? THEN COALESCE((SELECT lists FROM studio_leave_checks WHERE id = 1), '') END,
		        COALESCE((SELECT `+siteLeaveJSON+` FROM site_leave_checks v WHERE v.crew_assignment_id = a.id AND v.work_on = d.work_on), ''),
		        c.off_weekdays, c.work_on_holidays, c.extra_off_dates, c.work_hours, a.sunday_work, `+crewStopNoticeOffColumn+`, CAST(`+coveredDaysOf("a")+` AS TEXT), `+crewVisitFingerprint+`, `+crewDateChangeColumns+`
		 FROM crew_contacts k JOIN crew_assignments a ON `+crewContactMatch+` JOIN `+realCases+` c ON c.id = a.case_id
		 LEFT JOIN crew_labor_days d ON d.crew_assignment_id = a.id AND d.work_on = ?
		 WHERE k.id = ? AND c.archived_at IS NULL AND a.ends_on >= ?
		 ORDER BY a.starts_on, a.ends_on, a.id
		 LIMIT ?`, ShareCrew, s.shiftDay(), today, contactID, from, maxCrewScheduleVisits)
	if err != nil {
		return nil, fmt.Errorf("list crew schedule: %w", err)
	}
	defer func() { _ = rows.Close() }()
	visits := []CrewScheduleVisit{}
	for rows.Next() {
		var visit CrewScheduleVisit
		var labor CrewScheduleLabor
		var calendar crewCalendarScan
		var sundayWork bool
		var leaveChecks sql.NullString
		var left string
		var dates crewDateChangeScan
		if err := rows.Scan(append([]any{&visit.ID, &visit.Trade, &visit.CaseName, &visit.Address, &visit.StartsOn, &visit.EndsOn,
			&visit.Confirmed, &visit.Rescheduling, &visit.Done, &visit.CalledOff, &visit.CaseAccepted, &visit.CrewToken,
			&visit.PaidByDay, &labor.TodayWorkers, &labor.DesignerSet, &leaveChecks, &left,
			&calendar.offWeekdays, &calendar.workOnHolidays, &calendar.extraOff, &visit.WorkHours, &sundayWork, &calendar.noticeOff, &calendar.covered, &visit.Fingerprint}, dates.targets()...)...); err != nil {
			return nil, fmt.Errorf("scan crew schedule: %w", err)
		}
		workCalendar := calendar.workCalendar()
		visit.StartsOn = workCalendar.CrewEntersOn(visit.StartsOn, visit.EndsOn, sundayWork)
		visit.DateChange = dates.shownBy(workCalendar, sundayWork).pendingFrom(CrewDates{StartsOn: visit.StartsOn, EndsOn: visit.EndsOn}, visit.Confirmed || visit.Done || visit.CalledOff)
		visit.OffDays = workCalendar.CrewOffDaysBetween(max(visit.StartsOn, today), visit.EndsOn, sundayWork)
		visit.ScheduleOffDays = workCalendar.CrewOffDaysBetween(visit.StartsOn, visit.EndsOn, sundayWork)
		if laborReportableToday(visit, today) {
			if leaveChecks.Valid {
				if labor.Leave, err = scheduleLeave(visit.Trade, leaveChecks.String, left); err != nil {
					return nil, err
				}
			}
			visit.Labor = &labor
		}
		visits = append(visits, visit)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate crew schedule: %w", err)
	}
	slices.SortStableFunc(visits, func(a, b CrewScheduleVisit) int { return cmp.Compare(a.StartsOn, b.StartsOn) })
	return visits, nil
}

func (s *Store) recordCrewScheduleOpen(ctx context.Context, token string) (bool, error) {
	now := s.Now()
	stamp, today := formatTime(now), s.taipeiToday()
	var opened int
	err := s.db.QueryRowContext(ctx,
		`WITH opened AS (
		   UPDATE crew_contacts k SET schedule_last_opened_at = ?
		   WHERE k.schedule_token = ? AND (k.schedule_last_opened_at IS NULL OR k.schedule_last_opened_at <= ?
		     OR EXISTS (SELECT 1 FROM crew_assignments a WHERE `+unseenCrewVisit+`))
		   RETURNING k.id
		 ), seen AS (
		   UPDATE crew_assignments a SET dates_seen_at = ?
		   FROM crew_contacts k WHERE k.id IN (SELECT id FROM opened) AND `+unseenCrewVisit+`
		 )
		 SELECT COUNT(*) FROM opened`,
		stamp, token, formatTime(now.Add(-LinkVisitWindow)), today, stamp, today).Scan(&opened)
	if err != nil {
		return false, fmt.Errorf("record crew schedule open: %w", err)
	}
	return opened > 0, nil
}

func (s *Store) CrewScheduleExists(ctx context.Context, token string) (bool, error) {
	if token == "" {
		return false, nil
	}
	var exists bool
	err := s.db.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM crew_contacts WHERE schedule_token = ?)`, token).Scan(&exists)
	if err != nil {
		return false, fmt.Errorf("find crew schedule link: %w", err)
	}
	return exists, nil
}

func (s *Store) crewScheduleAssignmentID(ctx context.Context, token string, assignmentID int64, condition string, args ...any) (int64, error) {
	if token == "" {
		return 0, ErrNotFound
	}
	var id int64
	err := s.db.QueryRowContext(ctx,
		`SELECT a.id
		 FROM crew_contacts k JOIN `+siteVisits+` a ON `+crewContactMatch+` JOIN cases c ON c.id = a.case_id
		 WHERE k.schedule_token = ? AND a.id = ? AND c.archived_at IS NULL AND a.ends_on >= ? AND a.done_at IS NULL AND `+condition,
		append([]any{token, assignmentID, s.taipeiToday()}, args...)...).Scan(&id)
	if err != nil {
		return 0, notFoundIfNoRows(err)
	}
	return id, nil
}

func (s *Store) ConfirmCrewScheduleVisit(ctx context.Context, token string, assignmentID int64, by Requester) error {
	id, err := s.crewScheduleAssignmentID(ctx, token, assignmentID,
		`EXISTS (SELECT 1 FROM share_links l WHERE l.kind = ? AND l.target_id = a.id AND l.revoked_at IS NULL)`, ShareCrew)
	if err != nil {
		return err
	}
	_, err = s.ConfirmCrewAssignment(ctx, id, by)
	return err
}

func (s *Store) ReportCrewScheduleLabor(ctx context.Context, token string, assignmentID int64, input CrewScheduleLaborInput) error {
	today := s.taipeiToday()
	id, err := s.crewScheduleAssignmentID(ctx, token, assignmentID, `a.day_rate IS NOT NULL AND a.starts_on <= ?`, today)
	if err != nil {
		return err
	}
	_, err = s.ReportCrewLaborDay(ctx, id, CrewLaborReportInput{Name: input.Name, WorkOn: today, Workers: input.Workers})
	return err
}
