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

const (
	maxDesignSteps         = 20
	maxDesignStepNameRunes = 30
	designStepPastDays     = 365
	designStepFutureDays   = 730

	DesignStepSoonDays = 2
)

type DesignStepProof string

const (
	DesignProofMeasured       DesignStepProof = "measured"
	DesignProofProposalSent   DesignStepProof = "proposal_sent"
	DesignProofRevisionChosen DesignStepProof = "revision_chosen"
	DesignProofQuoteConfirmed DesignStepProof = "quote_confirmed"
)

type DesignStepsStartInput struct {
	StartOn string `json:"startOn"`
}

type DesignStepInput struct {
	Name  string                `json:"name"`
	DueOn string                `json:"dueOn"`
	Kind  domain.DesignStepKind `json:"kind"`
	Done  bool                  `json:"done"`
}

type DesignStepUpdateInput struct {
	Name       string `json:"name"`
	DueOn      string `json:"dueOn"`
	ShiftLater bool   `json:"shiftLater"`
}

type DesignStepSkipInput struct {
	Skipped bool `json:"skipped"`
}

type SeenDesignDate struct {
	StepID int64  `json:"stepId"`
	DueOn  string `json:"dueOn"`
}

type DesignDatesSeenInput struct {
	Dates []SeenDesignDate `json:"dates"`
}

type DesignStepsDoneInput struct {
	StepIDs []int64 `json:"stepIds"`
	Done    bool    `json:"done"`
}

type DesignStep struct {
	ID          int64                 `json:"id"`
	CaseID      int64                 `json:"caseId"`
	Kind        domain.DesignStepKind `json:"kind"`
	Name        string                `json:"name"`
	DueOn       string                `json:"dueOn"`
	ChangedFrom string                `json:"changedFrom,omitempty"`
	DoneAt      *time.Time            `json:"doneAt"`
	SkippedAt   *time.Time            `json:"skippedAt,omitempty"`
	Proof       DesignStepProof       `json:"proof,omitempty"`
	Finished    bool                  `json:"finished"`
	CreatedAt   time.Time             `json:"createdAt"`

	UnseenChangeFrom string     `json:"unseenChangeFrom,omitempty"`
	ChangeSeenAt     *time.Time `json:"changeSeenAt,omitempty"`
}

func (step DesignStep) open() bool {
	return step.DoneAt == nil && step.SkippedAt == nil
}

type ClientDesignSchedule struct {
	Steps    []DesignStep
	OpenOnly bool
}

type DesignSchedule struct {
	Steps         []DesignStep `json:"steps"`
	StartOn       string       `json:"startOn"`
	Started       bool         `json:"started"`
	Signed        bool         `json:"signed"`
	ProgressToken string       `json:"progressToken"`

	AgreedEnd    *domain.AgreedDesignEnd `json:"agreedEnd,omitempty"`
	PromisedDays int                     `json:"promisedDays,omitempty"`
}

type DatedDesignStep struct {
	ID       int64
	CaseName string
	Name     string
	DueOn    string
}

type DueDesignStep struct {
	Name  string                `json:"name"`
	DueOn string                `json:"dueOn"`
	Kind  domain.DesignStepKind `json:"kind,omitempty"`
}

const designStepColumns = `ds.id, ds.case_id, ds.kind, ds.name, ds.due_on, ds.first_due_on, ds.done_at, ds.created_at,
	ds.skipped_at, ds.client_due_on, ds.change_seen_at`

const openDesignStep = `ds.done_at IS NULL AND ds.skipped_at IS NULL`

const designStepOrder = ` ORDER BY ds.case_id, ds.due_on, ds.id`

func constructionStarted(caseTable string) string {
	return strings.ReplaceAll(`(@.accepted_at IS NOT NULL
		OR EXISTS (SELECT 1 FROM crew_assignments ka WHERE ka.case_id = @.id AND ka.done_at IS NOT NULL)
		OR (@.start_on <> '' AND @.start_on <= ? AND EXISTS (SELECT 1 FROM quotes sq WHERE sq.case_id = @.id AND sq.status = '`+string(QuoteConfirmed)+`')))`, "@", caseTable)
}

func designStepsDueColumn(caseTable string) string {
	return strings.ReplaceAll(`
	CASE WHEN @.archived_at IS NULL AND @.accepted_at IS NULL THEN
		(SELECT json_agg(json_build_object('name', ds.name, 'dueOn', ds.due_on, 'kind', ds.kind) ORDER BY ds.due_on, ds.id)
		FROM design_steps ds WHERE ds.case_id = @.id AND `+openDesignStep+` AND ds.due_on <= ?)
	END`, "@", caseTable)
}

func (s *Store) designStepsDueArgs() []any {
	return []any{s.daysFromToday(DesignStepSoonDays)}
}

func parseDueDesignSteps(raw sql.NullString) ([]DueDesignStep, error) {
	if !raw.Valid || raw.String == "" {
		return nil, nil
	}
	var steps []DueDesignStep
	if err := json.Unmarshal([]byte(raw.String), &steps); err != nil {
		return nil, fmt.Errorf("decode due design steps: %w", err)
	}
	return steps, nil
}

func (s *Store) checkDesignStepDay(day string) error {
	if _, err := time.Parse(time.DateOnly, day); err != nil {
		return fmt.Errorf("%w: design step date must be YYYY-MM-DD", ErrInvalid)
	}
	if day < s.daysFromToday(-designStepPastDays) || day > s.daysFromToday(designStepFutureDays) {
		return fmt.Errorf("%w: design step date is too far away", ErrInvalid)
	}
	return nil
}

func designStepName(name string) (string, error) {
	name = strings.TrimSpace(name)
	if name == "" {
		return name, fmt.Errorf("%w: design step name is required", ErrInvalid)
	}
	if utf8.RuneCountInString(name) > maxDesignStepNameRunes {
		return name, fmt.Errorf("%w: design step name is too long", ErrInvalid)
	}
	return name, nil
}

func scanDesignStep(row rowScanner) (DesignStep, error) {
	var step DesignStep
	var doneAt, skippedAt, changeSeenAt sql.NullString
	var createdAt, clientDueOn string
	if err := row.Scan(&step.ID, &step.CaseID, &step.Kind, &step.Name, &step.DueOn, &step.ChangedFrom, &doneAt, &createdAt, &skippedAt, &clientDueOn, &changeSeenAt); err != nil {
		return DesignStep{}, err
	}
	step.DoneAt = parseTime(doneAt)
	step.SkippedAt = parseTime(skippedAt)
	knownDueOn := cmp.Or(clientDueOn, step.ChangedFrom, step.DueOn)
	switch {
	case !step.open():
	case knownDueOn != step.DueOn:
		step.UnseenChangeFrom = knownDueOn
	default:
		step.ChangeSeenAt = parseTime(changeSeenAt)
	}
	step.CreatedAt = mustParseTime(createdAt)
	return step, nil
}

func queryDesignSteps(ctx context.Context, q queryer, where string, args ...any) ([]DesignStep, error) {
	steps := []DesignStep{}
	err := eachRow(ctx, q, "design steps", `SELECT `+designStepColumns+` FROM design_steps ds WHERE `+where, args,
		func(row rowScanner) error {
			step, err := scanDesignStep(row)
			steps = append(steps, step)
			return err
		})
	return steps, err
}

func (s *Store) listDesignSteps(ctx context.Context, scope caseScope) (byCase[DesignStep], error) {
	where, args := scope.filter("ds.case_id")
	steps, err := queryDesignSteps(ctx, s.db, where+designStepOrder, args...)
	return groupByCase(steps, func(step DesignStep) int64 { return step.CaseID }), err
}

func (s *Store) ClientDesignSchedule(ctx context.Context, caseID int64) (ClientDesignSchedule, error) {
	steps, err := queryDesignSteps(ctx, s.db, `ds.case_id = ? AND ds.skipped_at IS NULL`+designStepOrder, caseID)
	if err != nil || len(steps) == 0 {
		return ClientDesignSchedule{}, err
	}
	facts, err := s.designFacts(ctx, caseID)
	if err != nil {
		return ClientDesignSchedule{}, err
	}
	for i, step := range steps {
		steps[i] = facts.withProgress(step)
	}
	steps = slices.DeleteFunc(steps, func(step DesignStep) bool { return facts.hiddenFromClient(step) })
	return ClientDesignSchedule{Steps: steps, OpenOnly: facts.openOnly()}, nil
}

func (s *Store) designStepsBetween(ctx context.Context, from, to string) ([]DatedDesignStep, error) {
	steps := []DatedDesignStep{}
	err := eachRow(ctx, s.db, "dated design steps",
		`SELECT ds.id, c.name, ds.name, ds.due_on FROM design_steps ds JOIN `+realCases+` c ON c.id = ds.case_id
		 WHERE c.archived_at IS NULL AND c.accepted_at IS NULL AND `+openDesignStep+` AND ds.due_on >= ? AND ds.due_on <= ? ORDER BY ds.due_on, ds.id`,
		[]any{from, to},
		func(row rowScanner) error {
			var step DatedDesignStep
			err := row.Scan(&step.ID, &step.CaseName, &step.Name, &step.DueOn)
			steps = append(steps, step)
			return err
		})
	return steps, err
}

type designFacts struct {
	started, accepted, measured, proposalSent, revisionChosen, quoteConfirmed bool
	measureOn                                                                 string
}

func (s *Store) designFacts(ctx context.Context, caseID int64) (designFacts, error) {
	var facts designFacts
	today := s.today()
	var entryDays string
	err := s.db.QueryRowContext(ctx,
		`SELECT `+constructionStarted("c")+`, COALESCE((SELECT CAST(json_agg(`+crewEntryDayOf("ka")+`) AS TEXT) FROM crew_assignments ka WHERE ka.case_id = c.id AND ka.starts_on <= ?), '[]'), c.accepted_at IS NOT NULL,
		   EXISTS (SELECT 1 FROM case_measurements cm WHERE cm.case_id = c.id),
		   EXISTS (SELECT 1 FROM design_proposals p WHERE p.case_id = c.id AND p.sent_at IS NOT NULL),
		   EXISTS (SELECT 1 FROM design_proposals p WHERE p.case_id = c.id AND (p.status = ? OR p.status = ? AND p.in_person_at IS NOT NULL) AND p.version > 1
		     AND NOT EXISTS (SELECT 1 FROM design_proposals newer WHERE newer.group_id = p.group_id AND newer.version > p.version)),
		   EXISTS (SELECT 1 FROM quotes q WHERE q.case_id = c.id AND q.status = ?),
		   COALESCE((SELECT MIN(ap.starts_on) FROM case_appointments ap WHERE ap.case_id = c.id AND ap.starts_on >= ? AND ap.title LIKE '%丈量%'), ?)
		 FROM cases c WHERE c.id = ?`,
		today, today, ProposalConfirmed, ProposalSent, QuoteConfirmed, today, today, caseID).
		Scan(&facts.started, &entryDays, &facts.accepted, &facts.measured, &facts.proposalSent, &facts.revisionChosen, &facts.quoteConfirmed, &facts.measureOn)
	if err != nil {
		return facts, notFoundIfNoRows(err)
	}
	var entered []crewEntryDay
	if err := json.Unmarshal([]byte(entryDays), &entered); err != nil {
		return facts, fmt.Errorf("decode crew entry days: %w", err)
	}
	facts.started = facts.started || slices.ContainsFunc(entered, func(day crewEntryDay) bool { return string(day) <= today })
	return facts, nil
}

func (facts designFacts) proof(kind domain.DesignStepKind) DesignStepProof {
	switch {
	case kind == domain.DesignStepMeasure && facts.measured:
		return DesignProofMeasured
	case kind == domain.DesignStepProposal && facts.proposalSent:
		return DesignProofProposalSent
	case kind == domain.DesignStepRevision && facts.revisionChosen:
		return DesignProofRevisionChosen
	case kind == domain.DesignStepQuote && facts.quoteConfirmed:
		return DesignProofQuoteConfirmed
	}
	return ""
}

func (facts designFacts) hiddenFromClient(step DesignStep) bool {
	return step.SkippedAt != nil || facts.accepted || facts.openOnly() && step.Finished
}

func (facts designFacts) openOnly() bool {
	return facts.started || facts.quoteConfirmed
}

func (facts designFacts) overtaken(kind domain.DesignStepKind) bool {
	switch kind {
	case domain.DesignStepMeasure, domain.DesignStepLayout:
		return facts.proposalSent || facts.quoteConfirmed
	case domain.DesignStepProposal, domain.DesignStepRevision:
		return facts.quoteConfirmed
	}
	return false
}

func (facts designFacts) withProgress(step DesignStep) DesignStep {
	step.Finished = step.DoneAt != nil || facts.proof(step.Kind) != "" || facts.overtaken(step.Kind)
	if step.Finished {
		step.UnseenChangeFrom = ""
	}
	return step
}

type designPromise struct {
	agreed *domain.AgreedDesignEnd
	days   int
}

func (promise designPromise) endFrom(startOn string) string {
	if promise.agreed != nil && promise.agreed.EndOn > startOn {
		return promise.agreed.EndOn
	}
	return domain.DesignEndAfter(startOn, promise.days)
}

func designPromiseOf(ctx context.Context, q interface {
	QueryRowContext(ctx context.Context, query string, args ...any) *sql.Row
}, caseID int64) (designPromise, error) {
	var signed domain.DesignDaysTerms
	var promise designPromise
	var signedAt, firstSignedAt, firstFeeAt sql.NullString
	err := q.QueryRowContext(ctx,
		`SELECT COALESCE(da.expected_days, 0), COALESCE(da.terms, ''), da.confirmed_at,
		   (SELECT MIN(f.confirmed_at) FROM design_agreements f WHERE f.case_id = c.id AND f.status = da.status),
		   (SELECT MIN(m.paid_at) FROM payment_milestones m WHERE m.case_id = c.id AND m.design_agreement_id IS NOT NULL),
		   COALESCE((SELECT open.expected_days FROM design_agreements open WHERE open.case_id = c.id AND open.status = ? ORDER BY open.version DESC LIMIT 1), 0)
		 FROM cases c LEFT JOIN LATERAL (SELECT * FROM design_agreements a WHERE a.case_id = c.id AND a.status = ? ORDER BY a.version DESC LIMIT 1) da ON true
		 WHERE c.id = ?`, DesignAgreementSent, DesignAgreementConfirmed, caseID).
		Scan(&signed.Days, &signed.Terms, &signedAt, &firstSignedAt, &firstFeeAt, &promise.days)
	if err != nil {
		return promise, notFoundIfNoRows(err)
	}
	signed.SignedOn, signed.FirstSignedOn, signed.FirstFeeOn = taipeiDate(parseTime(signedAt)), taipeiDate(parseTime(firstSignedAt)), taipeiDate(parseTime(firstFeeAt))
	if end, ok := domain.AgreedDesignEndOf(signed); ok {
		promise.agreed, promise.days = &end, end.Days
	}
	return promise, nil
}

func (s *Store) DesignSchedule(ctx context.Context, caseID int64) (DesignSchedule, error) {
	var facts designFacts
	var schedule DesignSchedule
	err := s.Together(ctx,
		func(ctx context.Context) (err error) {
			facts, err = s.designFacts(ctx, caseID)
			return err
		},
		func(ctx context.Context) error {
			steps, err := s.listDesignSteps(ctx, oneCase(caseID))
			schedule.Steps = steps.of(caseID)
			return err
		},
		func(ctx context.Context) error {
			promise, err := designPromiseOf(ctx, s.db, caseID)
			schedule.AgreedEnd, schedule.PromisedDays = promise.agreed, promise.days
			return err
		},
		func(ctx context.Context) error {
			schedule.ProgressToken = s.ActiveShareToken(ctx, ShareProgress, caseID)
			return nil
		})
	if err != nil {
		return DesignSchedule{}, err
	}
	schedule.StartOn, schedule.Started, schedule.Signed = facts.measureOn, facts.started, facts.quoteConfirmed
	for i, step := range schedule.Steps {
		step = facts.withProgress(step)
		schedule.Steps[i] = step
		if step.open() {
			schedule.Steps[i].Proof = facts.proof(step.Kind)
		}
		if facts.hiddenFromClient(step) {
			schedule.Steps[i].UnseenChangeFrom = ""
		}
	}
	return schedule, nil
}

func (s *Store) changeDesignSteps(ctx context.Context, caseID int64, change func(tx *Tx) error) (DesignSchedule, error) {
	err := s.inTx(ctx, func(tx *Tx) error {
		if err := lockDesignSchedule(ctx, tx, caseID); err != nil {
			return err
		}
		if err := change(tx); err != nil {
			return err
		}
		return touchCase(ctx, tx, caseID, s.timestamp())
	})
	if err != nil {
		return DesignSchedule{}, err
	}
	return s.DesignSchedule(ctx, caseID)
}

func lockDesignSchedule(ctx context.Context, tx *Tx, caseID int64) error {
	var id int64
	return notFoundIfNoRows(tx.QueryRowContext(ctx, `SELECT id FROM cases WHERE id = ? FOR UPDATE`, caseID).Scan(&id))
}

func countDesignSteps(ctx context.Context, tx *Tx, caseID int64) (int, error) {
	var count int
	if err := tx.QueryRowContext(ctx, `SELECT COUNT(*) FROM design_steps WHERE case_id = ?`, caseID).Scan(&count); err != nil {
		return 0, fmt.Errorf("count design steps: %w", err)
	}
	return count, nil
}

func (s *Store) insertDesignStep(ctx context.Context, tx *Tx, caseID int64, step domain.PlannedDesignStep, done bool) error {
	now := s.timestamp()
	var doneAt any
	if done {
		doneAt = now
	}
	if _, err := tx.ExecContext(ctx, `INSERT INTO design_steps (case_id, kind, name, due_on, done_at, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
		caseID, step.Kind, step.Name, step.DueOn, doneAt, now); err != nil {
		return fmt.Errorf("insert design step: %w", err)
	}
	return nil
}

func (s *Store) StartDesignSteps(ctx context.Context, caseID int64, input DesignStepsStartInput) (DesignSchedule, error) {
	if err := s.checkDesignStepDay(input.StartOn); err != nil {
		return DesignSchedule{}, err
	}
	return s.changeDesignSteps(ctx, caseID, func(tx *Tx) error {
		existing, err := countDesignSteps(ctx, tx, caseID)
		if err != nil {
			return err
		}
		if existing > 0 {
			return fmt.Errorf("%w: this case already has a design schedule", ErrWrongState)
		}
		calendar, err := s.caseCalendar(ctx, tx, caseID)
		if err != nil {
			return err
		}
		promise, err := designPromiseOf(ctx, tx, caseID)
		if err != nil {
			return err
		}
		planned, err := domain.DefaultDesignSteps(calendar, input.StartOn, promise.endFrom(input.StartOn))
		if err != nil {
			return fmt.Errorf("plan design steps: %w", err)
		}
		for _, step := range planned {
			if err := s.insertDesignStep(ctx, tx, caseID, step, false); err != nil {
				return err
			}
		}
		return nil
	})
}

func (s *Store) AddDesignStep(ctx context.Context, caseID int64, input DesignStepInput) (DesignSchedule, error) {
	name, err := designStepName(input.Name)
	if err != nil {
		return DesignSchedule{}, err
	}
	if err := s.checkDesignStepDay(input.DueOn); err != nil {
		return DesignSchedule{}, err
	}
	if !input.Kind.Valid() {
		return DesignSchedule{}, fmt.Errorf("%w: unknown design step kind", ErrInvalid)
	}
	return s.changeDesignSteps(ctx, caseID, func(tx *Tx) error {
		existing, err := countDesignSteps(ctx, tx, caseID)
		if err != nil {
			return err
		}
		if existing >= maxDesignSteps {
			return fmt.Errorf("%w: too many design steps", ErrInvalid)
		}
		return s.insertDesignStep(ctx, tx, caseID, domain.PlannedDesignStep{Kind: input.Kind, Name: name, DueOn: input.DueOn}, input.Done)
	})
}

func (s *Store) designStepCase(ctx context.Context, id int64) (int64, error) {
	var caseID int64
	err := s.db.QueryRowContext(ctx, `SELECT case_id FROM design_steps WHERE id = ?`, id).Scan(&caseID)
	return caseID, notFoundIfNoRows(err)
}

func (s *Store) UpdateDesignStep(ctx context.Context, id int64, input DesignStepUpdateInput) (DesignSchedule, error) {
	name, err := designStepName(input.Name)
	if err != nil {
		return DesignSchedule{}, err
	}
	if err := s.checkDesignStepDay(input.DueOn); err != nil {
		return DesignSchedule{}, err
	}
	caseID, err := s.designStepCase(ctx, id)
	if err != nil {
		return DesignSchedule{}, err
	}
	return s.changeDesignSteps(ctx, caseID, func(tx *Tx) error {
		steps, err := queryDesignSteps(ctx, tx, `ds.case_id = ?`+designStepOrder, caseID)
		if err != nil {
			return err
		}
		index := designStepIndex(steps, id)
		if index < 0 {
			return ErrNotFound
		}
		edited := steps[index]
		if _, err := tx.ExecContext(ctx, `UPDATE design_steps SET name = ? WHERE id = ?`, name, id); err != nil {
			return fmt.Errorf("rename design step: %w", err)
		}
		if edited.DueOn == input.DueOn {
			return nil
		}
		if err := moveDesignStep(ctx, tx, edited, input.DueOn); err != nil {
			return err
		}
		if !input.ShiftLater {
			return nil
		}
		return s.shiftDesignSteps(ctx, tx, steps[index+1:], edited.DueOn, input.DueOn)
	})
}

func designStepIndex(steps []DesignStep, id int64) int {
	for i, step := range steps {
		if step.ID == id {
			return i
		}
	}
	return -1
}

func (s *Store) shiftDesignSteps(ctx context.Context, tx *Tx, later []DesignStep, movedFrom, movedTo string) error {
	if len(later) == 0 {
		return nil
	}
	calendar, err := s.caseCalendar(ctx, tx, later[0].CaseID)
	if err != nil {
		return err
	}
	for _, step := range later {
		if !step.open() {
			continue
		}
		dueOn, err := calendar.ShiftLike(step.DueOn, movedFrom, movedTo)
		if err != nil {
			return fmt.Errorf("shift design step: %w", err)
		}
		if err := moveDesignStep(ctx, tx, step, dueOn); err != nil {
			return err
		}
	}
	return nil
}

func moveDesignStep(ctx context.Context, tx *Tx, step DesignStep, dueOn string) error {
	if _, err := tx.ExecContext(ctx,
		`UPDATE design_steps ds SET due_on = ?, first_due_on = CASE
		   WHEN ds.first_due_on = ? THEN ''
		   WHEN ds.first_due_on <> '' THEN ds.first_due_on
		   WHEN EXISTS (SELECT 1 FROM share_links l WHERE l.kind = ? AND l.target_id = ds.case_id
		     AND (l.last_opened_at >= ds.created_at OR l.sent_at >= ds.created_at)) THEN ds.due_on
		   ELSE '' END
		 WHERE ds.id = ?`, dueOn, dueOn, ShareProgress, step.ID); err != nil {
		return fmt.Errorf("move design step: %w", err)
	}
	return nil
}

func (s *Store) SetDesignStepsDone(ctx context.Context, caseID int64, input DesignStepsDoneInput) (DesignSchedule, error) {
	if len(input.StepIDs) == 0 || len(input.StepIDs) > maxDesignSteps {
		return DesignSchedule{}, fmt.Errorf("%w: choose design steps to mark", ErrInvalid)
	}
	query, args := `UPDATE design_steps SET done_at = NULL WHERE case_id = ? AND id = ANY(?)`, []any{caseID, input.StepIDs}
	if input.Done {
		query, args = `UPDATE design_steps SET done_at = COALESCE(done_at, ?), skipped_at = NULL WHERE case_id = ? AND id = ANY(?)`, []any{s.timestamp(), caseID, input.StepIDs}
	}
	return s.changeDesignSteps(ctx, caseID, func(tx *Tx) error {
		result, err := tx.ExecContext(ctx, query, args...)
		if err != nil {
			return fmt.Errorf("mark design steps: %w", err)
		}
		if affected, _ := result.RowsAffected(); affected != int64(len(input.StepIDs)) {
			return ErrNotFound
		}
		return nil
	})
}

func (s *Store) SetDesignStepSkipped(ctx context.Context, id int64, input DesignStepSkipInput) (DesignSchedule, error) {
	caseID, err := s.designStepCase(ctx, id)
	if err != nil {
		return DesignSchedule{}, err
	}
	query, args := `UPDATE design_steps SET skipped_at = NULL WHERE id = ?`, []any{id}
	if input.Skipped {
		query, args = `UPDATE design_steps SET skipped_at = COALESCE(skipped_at, ?), done_at = NULL WHERE id = ?`, []any{s.timestamp(), id}
	}
	return s.changeDesignSteps(ctx, caseID, func(tx *Tx) error {
		if _, err := tx.ExecContext(ctx, query, args...); err != nil {
			return fmt.Errorf("skip design step: %w", err)
		}
		return nil
	})
}

func (s *Store) AcknowledgeDesignDates(ctx context.Context, caseID int64, input DesignDatesSeenInput) error {
	if len(input.Dates) == 0 || len(input.Dates) > maxDesignSteps {
		return fmt.Errorf("%w: choose the design dates the client saw", ErrInvalid)
	}
	return s.inTx(ctx, func(tx *Tx) error {
		if err := lockDesignSchedule(ctx, tx, caseID); err != nil {
			return err
		}
		steps, err := queryDesignSteps(ctx, tx, `ds.case_id = ?`+designStepOrder, caseID)
		if err != nil {
			return err
		}
		now := s.timestamp()
		for _, seen := range input.Dates {
			index := designStepIndex(steps, seen.StepID)
			if index < 0 || steps[index].UnseenChangeFrom == "" {
				continue
			}
			if steps[index].DueOn != seen.DueOn {
				return fmt.Errorf("%w: the design dates changed again", ErrWrongState)
			}
			if _, err := tx.ExecContext(ctx, `UPDATE design_steps SET client_due_on = due_on, change_seen_at = ? WHERE id = ?`, now, seen.StepID); err != nil {
				return fmt.Errorf("acknowledge design dates: %w", err)
			}
		}
		return nil
	})
}

func (s *Store) DeleteDesignStep(ctx context.Context, id int64) (DesignSchedule, error) {
	caseID, err := s.designStepCase(ctx, id)
	if err != nil {
		return DesignSchedule{}, err
	}
	return s.changeDesignSteps(ctx, caseID, func(tx *Tx) error {
		if _, err := tx.ExecContext(ctx, `DELETE FROM design_steps WHERE id = ?`, id); err != nil {
			return fmt.Errorf("delete design step: %w", err)
		}
		return nil
	})
}
