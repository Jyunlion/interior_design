package store

import (
	"context"
	"encoding/json"
	"fmt"
	"slices"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type CrewShiftQuery struct {
	StartsOn   string
	EndsOn     string
	CrewName   string
	SundayWork *bool
	Picked     *[]int64
}

type CrewShiftInput struct {
	StartsOn     string               `json:"startsOn"`
	EndsOn       string               `json:"endsOn"`
	Picked       []int64              `json:"picked"`
	Version      string               `json:"version"`
	FinishOn     string               `json:"finishOn"`
	FinishReason string               `json:"finishReason"`
	Visit        *CrewAssignmentInput `json:"visit"`
}

type CrewShiftUndoInput struct {
	Key string `json:"key"`
}

type CrewShiftVisit struct {
	ID        int64            `json:"id"`
	Trade     string           `json:"trade"`
	CrewName  string           `json:"crewName"`
	From      CrewDates        `json:"from"`
	To        CrewDates        `json:"to"`
	Confirmed bool             `json:"confirmed"`
	Alongside bool             `json:"alongside"`
	Asked     bool             `json:"asked"`
	Picked    bool             `json:"picked"`
	Clashes   []CrewShiftClash `json:"clashes"`
	Overlaps  []string         `json:"overlaps"`

	SundayWork bool `json:"sundayWork,omitempty"`
}

type CrewShiftPlan struct {
	Version      string               `json:"version"`
	CaseID       int64                `json:"caseId"`
	CaseName     string               `json:"caseName"`
	Workdays     int                  `json:"workdays"`
	Moved        CrewShiftVisit       `json:"moved"`
	Later        []CrewShiftVisit     `json:"later"`
	Appointments []ShiftedAppointment `json:"appointments"`
	Deliveries   []ShiftedDelivery    `json:"deliveries"`
	FinishOn     string               `json:"finishOn"`
	LastEndsOn   string               `json:"lastEndsOn"`
	WorkCalendar domain.WorkCalendar  `json:"workCalendar"`

	address string
	visits  []CrewShiftVisit
}

type ShiftedCrewVisit struct {
	CrewAssignment
	ShareToken string    `json:"shareToken"`
	MovedFrom  CrewDates `json:"movedFrom"`
}

type CrewShiftResult struct {
	Key          string             `json:"key"`
	Visits       []ShiftedCrewVisit `json:"visits"`
	FinishChange *FinishChange      `json:"finishChange"`
}

func (v CrewShiftVisit) span(dates CrewDates) domain.VisitSpan {
	return domain.VisitSpan{ID: v.ID, StartsOn: dates.StartsOn, EndsOn: dates.EndsOn, SundayWork: v.SundayWork}
}

func (v CrewShiftVisit) move() domain.VisitMove {
	return domain.VisitMove{From: v.span(v.From), To: v.span(v.To)}
}

func (p *CrewShiftPlan) moving() []*CrewShiftVisit {
	moving := []*CrewShiftVisit{&p.Moved}
	for i := range p.Later {
		if p.Later[i].Picked {
			moving = append(moving, &p.Later[i])
		}
	}
	return moving
}

func (s *Store) PreviewCrewShift(ctx context.Context, id int64, query CrewShiftQuery) (CrewShiftPlan, error) {
	plan, err := s.crewShiftPlan(ctx, s.db, id, query)
	if err != nil {
		return CrewShiftPlan{}, err
	}
	if query.CrewName != "" {
		plan.Moved.CrewName = query.CrewName
	}
	if err := s.addShiftClashes(ctx, &plan); err != nil {
		return CrewShiftPlan{}, err
	}
	if plan.Appointments, err = s.shiftedAppointments(ctx, &plan); err != nil {
		return CrewShiftPlan{}, err
	}
	plan.Deliveries, err = s.shiftedDeliveries(ctx, &plan)
	return plan, err
}

func (s *Store) crewShiftPlan(ctx context.Context, q scopeQueryer, id int64, query CrewShiftQuery) (CrewShiftPlan, error) {
	if query.EndsOn == "" {
		query.EndsOn = query.StartsOn
	}
	for _, day := range []string{query.StartsOn, query.EndsOn} {
		if _, err := time.Parse(time.DateOnly, day); err != nil {
			return CrewShiftPlan{}, fmt.Errorf("%w: start date must be YYYY-MM-DD", ErrInvalid)
		}
	}
	if query.EndsOn < query.StartsOn {
		return CrewShiftPlan{}, fmt.Errorf("%w: end date must not be before start date", ErrInvalid)
	}
	var plan CrewShiftPlan
	err := q.QueryRowContext(ctx, `SELECT c.id, c.name, c.address, c.finish_on FROM crew_assignments a JOIN cases c ON c.id = a.case_id WHERE a.id = ?`, id).
		Scan(&plan.CaseID, &plan.CaseName, &plan.address, &plan.FinishOn)
	if err != nil {
		return CrewShiftPlan{}, notFoundIfNoRows(err)
	}
	if plan.WorkCalendar, err = s.caseCalendar(ctx, q, plan.CaseID); err != nil {
		return CrewShiftPlan{}, err
	}
	if plan.visits, err = openCaseVisits(ctx, q, plan.CaseID, plan.WorkCalendar); err != nil {
		return CrewShiftPlan{}, err
	}
	index := slices.IndexFunc(plan.visits, func(visit CrewShiftVisit) bool { return visit.ID == id })
	if index < 0 {
		return CrewShiftPlan{}, fmt.Errorf("%w: a finished visit cannot be moved", ErrWrongState)
	}
	plan.Moved = plan.visits[index]
	plan.Moved.Picked = true
	if query.SundayWork != nil {
		plan.Moved.SundayWork = *query.SundayWork
	}
	plan.Moved.To = CrewDates{StartsOn: plan.WorkCalendar.CrewEntersOn(query.StartsOn, query.EndsOn, plan.Moved.SundayWork), EndsOn: query.EndsOn}
	plan.Workdays = plan.WorkCalendar.WorkdaysLater(plan.Moved.From.EndsOn, plan.Moved.To.EndsOn)
	if plan.Workdays == 0 {
		return CrewShiftPlan{}, fmt.Errorf("%w: the visit does not end later", ErrInvalid)
	}
	if err := plan.pickLater(s.taipeiToday(), query.Picked); err != nil {
		return CrewShiftPlan{}, err
	}
	if err := plan.moveLater(); err != nil {
		return CrewShiftPlan{}, err
	}
	plan.Version, err = plan.fingerprint()
	return plan, err
}

func openCaseVisits(ctx context.Context, q scopeQueryer, caseID int64, calendar domain.WorkCalendar) ([]CrewShiftVisit, error) {
	visits := []CrewShiftVisit{}
	err := eachRow(ctx, q, "open case visits",
		`SELECT id, trade, crew_name, starts_on, ends_on, sunday_work, confirmed_at IS NOT NULL, reschedule_requested_at IS NOT NULL
		 FROM crew_assignments WHERE case_id = ? AND done_at IS NULL ORDER BY starts_on, ends_on, id`, []any{caseID},
		func(row rowScanner) error {
			visit := CrewShiftVisit{Clashes: []CrewShiftClash{}, Overlaps: []string{}}
			if err := row.Scan(&visit.ID, &visit.Trade, &visit.CrewName, &visit.From.StartsOn, &visit.From.EndsOn, &visit.SundayWork, &visit.Confirmed, &visit.Asked); err != nil {
				return err
			}
			visit.From.StartsOn = calendar.CrewEntersOn(visit.From.StartsOn, visit.From.EndsOn, visit.SundayWork)
			visit.To = visit.From
			visits = append(visits, visit)
			return nil
		})
	return visits, err
}

func (p *CrewShiftPlan) pickLater(today string, picked *[]int64) error {
	p.Later = []CrewShiftVisit{}
	for _, visit := range p.visits {
		if visit.ID == p.Moved.ID || visit.From.StartsOn <= p.Moved.From.StartsOn || visit.From.StartsOn <= today {
			continue
		}
		visit.Alongside = visit.From.StartsOn <= p.Moved.From.EndsOn
		visit.Picked = !visit.Asked && !visit.Alongside
		if picked != nil {
			visit.Picked = !visit.Asked && slices.Contains(*picked, visit.ID)
		}
		p.Later = append(p.Later, visit)
	}
	if picked != nil && len(p.moving())-1 != len(*picked) {
		return errScheduleChanged
	}
	return nil
}

var errScheduleChanged = fmt.Errorf("%w: the schedule changed since the preview", ErrWrongState)

func (p *CrewShiftPlan) moveLater() error {
	spans := []domain.VisitSpan{}
	picked := p.moving()
	for _, visit := range picked[1:] {
		spans = append(spans, visit.span(visit.From))
	}
	moves, err := p.WorkCalendar.ShiftLaterVisits(p.Moved.move(), spans)
	if err != nil {
		return fmt.Errorf("shift later visits: %w", err)
	}
	for i, move := range moves {
		picked[i+1].To = CrewDates{StartsOn: move.To.StartsOn, EndsOn: move.To.EndsOn}
	}
	moved := map[int64]CrewDates{}
	for _, visit := range picked {
		moved[visit.ID] = visit.To
	}
	for _, visit := range p.visits {
		endsOn := visit.From.EndsOn
		if to, ok := moved[visit.ID]; ok {
			endsOn = to.EndsOn
		}
		p.LastEndsOn = max(p.LastEndsOn, endsOn)
	}
	for i := range p.Later {
		p.Later[i].Overlaps = p.overlapsOf(p.Later[i])
	}
	return nil
}

func (p *CrewShiftPlan) overlapsOf(staying CrewShiftVisit) []string {
	trades := []string{}
	if staying.Picked {
		return trades
	}
	for _, visit := range p.moving() {
		if visit.move().NowReaches(staying.From.StartsOn) && !slices.Contains(trades, visit.Trade) {
			trades = append(trades, visit.Trade)
		}
	}
	return trades
}

func (p *CrewShiftPlan) fingerprint() (string, error) {
	type entry struct {
		ID       int64
		From, To CrewDates
		Asked    bool
	}
	entries := []entry{{p.Moved.ID, p.Moved.From, p.Moved.To, p.Moved.Asked}}
	for _, visit := range p.Later {
		entries = append(entries, entry{visit.ID, visit.From, visit.To, visit.Asked})
	}
	content, err := json.Marshal(entries)
	if err != nil {
		return "", fmt.Errorf("encode crew shift: %w", err)
	}
	return textFingerprint(p.FinishOn + string(content)), nil
}

func (s *Store) ShiftCrewVisits(ctx context.Context, id int64, input CrewShiftInput) (CrewShiftResult, error) {
	var edited *CrewAssignmentInput
	if input.Visit != nil {
		visit := *input.Visit
		visit.StartsOn, visit.EndsOn = input.StartsOn, input.EndsOn
		visit, err := visit.normalized()
		if err != nil {
			return CrewShiftResult{}, err
		}
		edited = &visit
	}
	query := CrewShiftQuery{StartsOn: input.StartsOn, EndsOn: input.EndsOn, Picked: &input.Picked}
	if edited != nil {
		query.SundayWork = &edited.SundayWork
	}
	var plan CrewShiftPlan
	var finishChangeID int64
	err := s.inTx(ctx, func(tx *Tx) error {
		if err := lockCaseVisits(ctx, tx, `SELECT case_id FROM crew_assignments WHERE id = ?`, id); err != nil {
			return err
		}
		var err error
		if plan, err = s.crewShiftPlan(ctx, tx, id, query); err != nil {
			return err
		}
		if plan.Version != input.Version {
			return errScheduleChanged
		}
		if edited != nil {
			edited.StartsOn, edited.EndsOn = plan.Moved.From.StartsOn, plan.Moved.From.EndsOn
			if err := s.saveCrewAssignment(ctx, tx, id, *edited); err != nil {
				return err
			}
		}
		now := s.timestamp()
		before := crewShiftUndo{}
		for _, visit := range plan.moving() {
			if err := before.remember(ctx, tx, *visit); err != nil {
				return err
			}
			if err := s.shiftCrewVisit(ctx, tx, *visit, now); err != nil {
				return err
			}
		}
		if finishChangeID, err = s.moveFinishWithShift(ctx, tx, plan, input); err != nil {
			return err
		}
		if finishChangeID != 0 {
			before.FinishFrom, before.FinishTo, before.FinishChangeID = plan.FinishOn, input.FinishOn, finishChangeID
		}
		if err := before.save(ctx, tx, groupShifts, plan.CaseID, plan.Version, now); err != nil {
			return err
		}
		return touchCase(ctx, tx, plan.CaseID, now)
	})
	if err != nil {
		return CrewShiftResult{}, err
	}
	return s.crewShiftResult(ctx, plan, finishChangeID)
}

func lockCaseVisits(ctx context.Context, tx *Tx, caseIDQuery string, id int64) error {
	return eachRow(ctx, tx, "lock case visits", `SELECT id FROM crew_assignments WHERE case_id = (`+caseIDQuery+`) ORDER BY id FOR UPDATE`, []any{id},
		func(row rowScanner) error { return row.Scan(new(int64)) })
}

func (s *Store) shiftCrewVisit(ctx context.Context, tx *Tx, visit CrewShiftVisit, now string) error {
	if err := s.keepShownStart(ctx, tx, visit.ID, visit.From.StartsOn); err != nil {
		return err
	}
	return setCrewDates(ctx, tx, visit.ID, visit.To, now)
}

func setCrewDates(ctx context.Context, tx *Tx, id int64, to CrewDates, now string) error {
	if err := moveCrewDates(ctx, tx, id, to, now); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx,
		`UPDATE crew_assignments SET starts_on = ?, ends_on = ?, reschedule_requested_at = NULL, confirmed_at = NULL, confirmed_by = '' WHERE id = ?`,
		to.StartsOn, to.EndsOn, id); err != nil {
		return fmt.Errorf("set crew dates: %w", err)
	}
	return nil
}

func (s *Store) moveFinishWithShift(ctx context.Context, tx *Tx, plan CrewShiftPlan, input CrewShiftInput) (int64, error) {
	if input.FinishOn == "" || plan.FinishOn == "" || input.FinishOn == plan.FinishOn {
		return 0, nil
	}
	if _, err := time.Parse(time.DateOnly, input.FinishOn); err != nil {
		return 0, fmt.Errorf("%w: planned dates must be YYYY-MM-DD", ErrInvalid)
	}
	if err := s.recordFinishChange(ctx, tx, plan.CaseID, input.FinishOn, input.FinishReason); err != nil {
		return 0, err
	}
	var startOn string
	if err := tx.QueryRowContext(ctx, `UPDATE cases SET finish_on = ? WHERE id = ? RETURNING start_on`, input.FinishOn, plan.CaseID).Scan(&startOn); err != nil {
		return 0, fmt.Errorf("move finish date: %w", err)
	}
	if input.FinishOn < startOn {
		return 0, fmt.Errorf("%w: planned finish must not be before start", ErrInvalid)
	}
	var id int64
	err := tx.QueryRowContext(ctx, `SELECT MAX(id) FROM case_finish_changes WHERE case_id = ?`, plan.CaseID).Scan(&id)
	if err != nil {
		return 0, fmt.Errorf("find finish change: %w", err)
	}
	return id, nil
}

func (s *Store) crewShiftResult(ctx context.Context, plan CrewShiftPlan, finishChangeID int64) (CrewShiftResult, error) {
	result := CrewShiftResult{Key: plan.Version, Visits: []ShiftedCrewVisit{}}
	from := map[int64]CrewDates{}
	ids := []int64{}
	for _, visit := range plan.moving() {
		from[visit.ID] = visit.From
		ids = append(ids, visit.ID)
	}
	assignments, err := s.queryCrewAssignments(ctx, `a.id = ANY(?)`, ids)
	if err != nil {
		return result, err
	}
	tokens := map[int64]string{}
	err = eachRow(ctx, s.db, "shifted crew links", `SELECT target_id, token FROM share_links WHERE kind = ? AND target_id = ANY(?) AND revoked_at IS NULL ORDER BY created_at`, []any{ShareCrew, ids},
		func(row rowScanner) error {
			var id int64
			var token string
			err := row.Scan(&id, &token)
			tokens[id] = token
			return err
		})
	if err != nil {
		return result, err
	}
	for _, assignment := range assignments {
		result.Visits = append(result.Visits, ShiftedCrewVisit{CrewAssignment: assignment, ShareToken: tokens[assignment.ID], MovedFrom: from[assignment.ID]})
	}
	if finishChangeID != 0 {
		changes, err := s.ListFinishChanges(ctx, plan.CaseID)
		if err != nil {
			return result, err
		}
		if index := slices.IndexFunc(changes, func(change FinishChange) bool { return change.ID == finishChangeID }); index >= 0 {
			result.FinishChange = &changes[index]
		}
	}
	return result, nil
}
