package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const (
	maxPauseReasonRunes = 100
	pausedLeadLimit     = 100
	leadYearMonths      = 12
)

type LeadKind string

const (
	LeadIntake LeadKind = "intake"
	LeadCase   LeadKind = "case"
)

type LeadPauseInput struct {
	Reason string `json:"reason"`
}

func (input LeadPauseInput) normalized() (LeadPauseInput, error) {
	input.Reason = strings.TrimSpace(input.Reason)
	if utf8.RuneCountInString(input.Reason) > maxPauseReasonRunes {
		return input, fmt.Errorf("%w: pause reason is too long", ErrInvalid)
	}
	return input, nil
}

type LeadAppointment struct {
	StartsOn string `json:"startsOn"`
	StartsAt string `json:"startsAt"`
	Title    string `json:"title"`
}

type IntakeLead struct {
	ID             int64
	Token          string
	Label          string
	ContactName    string
	Budget         int64
	BudgetText     string
	CreatedAt      time.Time
	SubmittedAt    *time.Time
	MovedAt        time.Time
	LastRemindedAt *time.Time
	RemindCount    int
	Meeting        *LeadAppointment
}

type CaseLead struct {
	ID               int64
	Name             string
	ClientName       string
	Budget           int64
	BudgetText       string
	MovedAt          time.Time
	MovedOn          string
	Measured         bool
	OpenRequests     int
	OpenQuote        *Quote
	Proposals        []ProposalBrief
	Agreements       []DesignAgreementBrief
	DraftProposalID  int64
	DraftAgreementID int64
	Estimate         *EstimateBrief
	DraftEstimateID  int64
	NextAppointment  *LeadAppointment
	NextDesignStepOn string
}

type PausedLead struct {
	Kind     LeadKind  `json:"kind"`
	ID       int64     `json:"id"`
	Name     string    `json:"name"`
	Reason   string    `json:"reason"`
	PausedAt time.Time `json:"pausedAt"`
}

type LeadYear struct {
	Came         int `json:"came"`
	Design       int `json:"design"`
	Construction int `json:"construction"`
}

type OpenLeads struct {
	Intakes []IntakeLead
	Cases   []CaseLead
}

type LeadBoard struct {
	OpenLeads
	Paused []PausedLead
	Year   LeadYear
}

const (
	openIntakeLead = `converted_at IS NULL AND disabled_at IS NULL AND paused_at IS NULL`
	unsignedCase   = `c.accepted_at IS NULL AND NOT EXISTS (SELECT 1 FROM quotes sq WHERE sq.case_id = c.id AND sq.status = '` + string(QuoteConfirmed) + `')`
)

const openQuoteBrief = `(SELECT jsonb_build_object('id', q.id, 'caseId', q.case_id, 'version', q.version, 'status', q.status, 'total', q.total, 'sentAt', q.sent_at,
	'validUntil', q.valid_until, 'designCreditOutdated', ` + quoteCreditOutdated + `, 'lastRemindedAt', q.last_reminded_at, 'remindCount', q.remind_count, 'shareToken',
	COALESCE((SELECT l.token FROM share_links l WHERE l.kind = '` + string(ShareQuote) + `' AND l.target_id = q.id AND l.revoked_at IS NULL ORDER BY l.created_at DESC LIMIT 1), ''))::text
	FROM quotes q WHERE q.case_id = c.id AND q.status IN ('` + string(QuoteDraft) + `', '` + string(QuoteSent) + `') ORDER BY q.version DESC LIMIT 1)`

type EstimateBrief struct {
	ID      int64     `json:"id"`
	Low     int64     `json:"low"`
	High    int64     `json:"high"`
	GivenAt time.Time `json:"givenAt"`
}

const givenEstimateBrief = `(SELECT jsonb_build_object('id', e.id, 'low', e.low_total, 'high', e.high_total, 'givenAt', e.given_at)::text
	FROM case_estimates e WHERE e.case_id = c.id AND e.given_at IS NOT NULL ORDER BY e.version DESC LIMIT 1)`

var clientLeadLinks = []string{
	string(ShareQuote), string(ShareProposal), string(ShareDesignAgreement), string(ShareEstimate), string(ShareNeeds), string(ShareOutlets), string(ShareCabinets), string(ShareProgress), string(ShareMeeting), string(ShareSelections), string(ShareDrawingApproval),
}

func (s *Store) OpenLeads(ctx context.Context) (OpenLeads, error) {
	var leads OpenLeads
	err := s.concurrently(ctx, s.openLeadSteps(&leads)...)
	return leads, err
}

func (s *Store) LeadBoard(ctx context.Context) (LeadBoard, error) {
	var board LeadBoard
	steps := append(s.openLeadSteps(&board.OpenLeads),
		func(ctx context.Context) (err error) {
			board.Paused, err = s.pausedLeads(ctx)
			return err
		},
		func(ctx context.Context) (err error) {
			board.Year, err = s.leadYear(ctx)
			return err
		})
	err := s.concurrently(ctx, steps...)
	return board, err
}

func (s *Store) openLeadSteps(leads *OpenLeads) []func(context.Context) error {
	return []func(context.Context) error{
		func(ctx context.Context) (err error) {
			leads.Intakes, err = s.intakeLeads(ctx)
			return err
		},
		func(ctx context.Context) (err error) {
			leads.Cases, err = s.caseLeads(ctx)
			return err
		},
	}
}

func (s *Store) intakeLeads(ctx context.Context) ([]IntakeLead, error) {
	leads := []IntakeLead{}
	err := eachRow(ctx, s.db, "intake leads",
		`SELECT id, token, label, contact_name, budget, budget_text, created_at, submitted_at,
		   GREATEST(created_at, updated_at, last_opened_at, resumed_at), last_reminded_at, remind_count, meeting_on, meeting_at
		 FROM client_intakes WHERE `+openIntakeLead+` ORDER BY id DESC`, nil,
		func(row rowScanner) error {
			var lead IntakeLead
			var createdAt, movedAt string
			var submittedAt, remindedAt sql.NullString
			meeting := LeadAppointment{Title: intakeMeetingTitle}
			if err := row.Scan(&lead.ID, &lead.Token, &lead.Label, &lead.ContactName, &lead.Budget, &lead.BudgetText, &createdAt, &submittedAt,
				&movedAt, &remindedAt, &lead.RemindCount, &meeting.StartsOn, &meeting.StartsAt); err != nil {
				return err
			}
			lead.CreatedAt = mustParseTime(createdAt)
			lead.SubmittedAt = parseTime(submittedAt)
			lead.MovedAt = mustParseTime(movedAt)
			lead.LastRemindedAt = parseTime(remindedAt)
			if meeting.StartsOn != "" {
				lead.Meeting = &meeting
			}
			leads = append(leads, lead)
			return nil
		})
	return leads, err
}

func (s *Store) caseLeads(ctx context.Context) ([]CaseLead, error) {
	leads := []CaseLead{}
	today := s.taipeiToday()
	err := eachRow(ctx, s.db, "case leads",
		`SELECT c.id, c.name, c.client_name, c.budget,
		   COALESCE((SELECT i.budget_text FROM client_intakes i WHERE i.case_id = c.id AND i.budget = c.budget LIMIT 1), ''),
		   GREATEST(c.updated_at,
		     (SELECT MAX(l.last_opened_at) FROM share_links l WHERE l.case_id = c.id AND l.kind = ANY(?)),
		     (SELECT MAX(GREATEST(ap.created_at, ap.reply_at)) FROM case_appointments ap WHERE ap.case_id = c.id)),
		   COALESCE(GREATEST(
		     (SELECT MAX(ap.starts_on) FROM case_appointments ap WHERE ap.case_id = c.id AND ap.starts_on < ?),
		     (SELECT MAX(lm.sent_date) FROM line_messages lm WHERE lm.case_id = c.id AND lm.sent_date <= ?)), ''),
		   EXISTS (SELECT 1 FROM case_measurements cm WHERE cm.case_id = c.id),
		   (SELECT COUNT(*) FROM client_requests cr WHERE cr.case_id = c.id AND cr.status = ?),
		   `+openQuoteBrief+`, `+clientProposalBriefs+`, `+clientDesignAgreementBriefs+`,
		   COALESCE((SELECT MAX(dp.id) FROM design_proposals dp WHERE dp.case_id = c.id AND dp.status = ?), 0),
		   COALESCE((SELECT MAX(da.id) FROM design_agreements da WHERE da.case_id = c.id AND da.status = ?), 0),
		   `+givenEstimateBrief+`,
		   COALESCE((SELECT MAX(e.id) FROM case_estimates e WHERE e.case_id = c.id AND e.status = ?), 0),
		   (SELECT jsonb_build_object('startsOn', ap.starts_on, 'startsAt', ap.starts_at, 'title', ap.title)::text
		    FROM case_appointments ap WHERE ap.case_id = c.id AND ap.starts_on >= ? ORDER BY ap.starts_on, ap.starts_at, ap.id LIMIT 1),
		   COALESCE((SELECT MIN(ds.due_on) FROM design_steps ds WHERE ds.case_id = c.id AND `+openDesignStep+`), '')
		 FROM cases c WHERE c.archived_at IS NULL AND `+unsignedCase+` ORDER BY c.id DESC`,
		[]any{clientLeadLinks, today, today, ClientRequestReceived, ProposalDraft, DesignAgreementDraft, EstimateDraft, today},
		func(row rowScanner) error {
			lead, err := scanCaseLead(row)
			leads = append(leads, lead)
			return err
		})
	return leads, err
}

func scanCaseLead(row rowScanner) (CaseLead, error) {
	var lead CaseLead
	var movedAt, proposals, agreements string
	var quote, estimate, appointment sql.NullString
	if err := row.Scan(&lead.ID, &lead.Name, &lead.ClientName, &lead.Budget, &lead.BudgetText, &movedAt, &lead.MovedOn, &lead.Measured, &lead.OpenRequests,
		&quote, &proposals, &agreements, &lead.DraftProposalID, &lead.DraftAgreementID, &estimate, &lead.DraftEstimateID, &appointment, &lead.NextDesignStepOn); err != nil {
		return CaseLead{}, err
	}
	lead.MovedAt = mustParseTime(movedAt)
	for _, stored := range []struct {
		raw    sql.NullString
		target any
	}{
		{quote, &lead.OpenQuote},
		{estimate, &lead.Estimate},
		{appointment, &lead.NextAppointment},
		{sql.NullString{String: proposals, Valid: true}, &lead.Proposals},
		{sql.NullString{String: agreements, Valid: true}, &lead.Agreements},
	} {
		if !stored.raw.Valid {
			continue
		}
		if err := json.Unmarshal([]byte(stored.raw.String), stored.target); err != nil {
			return CaseLead{}, fmt.Errorf("decode case lead: %w", err)
		}
	}
	return lead, nil
}

func (s *Store) pausedLeads(ctx context.Context) ([]PausedLead, error) {
	paused := []PausedLead{}
	err := eachRow(ctx, s.db, "paused leads",
		`SELECT kind, id, name, reason, paused_at FROM (
		   SELECT CAST(? AS TEXT) AS kind, id, COALESCE(NULLIF(contact_name, ''), label) AS name, pause_reason AS reason, paused_at
		   FROM client_intakes WHERE paused_at IS NOT NULL AND converted_at IS NULL AND disabled_at IS NULL
		   UNION ALL
		   SELECT CAST(? AS TEXT), c.id, c.name, c.archive_reason, c.archived_at FROM cases c WHERE c.archived_at IS NOT NULL AND `+unsignedCase+`
		 ) paused ORDER BY paused_at DESC, kind, id DESC LIMIT ?`,
		[]any{LeadIntake, LeadCase, pausedLeadLimit},
		func(row rowScanner) error {
			var lead PausedLead
			var pausedAt string
			err := row.Scan(&lead.Kind, &lead.ID, &lead.Name, &lead.Reason, &pausedAt)
			lead.PausedAt = mustParseTime(pausedAt)
			paused = append(paused, lead)
			return err
		})
	return paused, err
}

func (s *Store) leadYear(ctx context.Context) (LeadYear, error) {
	now := s.Now().In(domain.Taipei)
	since := formatTime(time.Date(now.Year(), now.Month()-leadYearMonths, now.Day(), 0, 0, 0, 0, domain.Taipei))
	var year LeadYear
	err := s.db.QueryRowContext(ctx,
		`SELECT COUNT(*),
		   COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM design_agreements a WHERE a.case_id = came.case_id AND a.status = ?)),
		   COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM quotes q WHERE q.case_id = came.case_id AND q.status = ?))
		 FROM (
		   SELECT i.case_id FROM client_intakes i WHERE i.created_at >= ? AND (i.submitted_at IS NOT NULL OR i.disabled_at IS NULL)
		   UNION ALL
		   SELECT c.id FROM cases c WHERE c.created_at >= ? AND NOT EXISTS (SELECT 1 FROM client_intakes i WHERE i.case_id = c.id)
		 ) came`, DesignAgreementConfirmed, QuoteConfirmed, since, since).Scan(&year.Came, &year.Design, &year.Construction)
	if err != nil {
		return LeadYear{}, fmt.Errorf("count leads of the year: %w", err)
	}
	return year, nil
}

func (s *Store) PauseClientIntake(ctx context.Context, id int64, input LeadPauseInput) error {
	input, err := input.normalized()
	if err != nil {
		return err
	}
	result, err := s.db.ExecContext(ctx,
		`UPDATE client_intakes SET paused_at = COALESCE(paused_at, ?), pause_reason = ? WHERE id = ? AND converted_at IS NULL`, s.timestamp(), input.Reason, id)
	if err != nil {
		return fmt.Errorf("pause client intake: %w", err)
	}
	return s.leadChanged(ctx, result, `SELECT 1 FROM client_intakes WHERE id = ?`, id)
}

func (s *Store) ResumeClientIntake(ctx context.Context, id int64) error {
	result, err := s.db.ExecContext(ctx, `UPDATE client_intakes SET paused_at = NULL, pause_reason = '', resumed_at = ? WHERE id = ? AND paused_at IS NOT NULL`, s.timestamp(), id)
	if err != nil {
		return fmt.Errorf("resume client intake: %w", err)
	}
	return s.leadChanged(ctx, result, `SELECT 1 FROM client_intakes WHERE id = ?`, id)
}

func (s *Store) PauseCaseLead(ctx context.Context, id int64, input LeadPauseInput) error {
	input, err := input.normalized()
	if err != nil {
		return err
	}
	result, err := s.db.ExecContext(ctx,
		`UPDATE cases c SET archived_at = COALESCE(c.archived_at, ?), archive_reason = ? WHERE c.id = ? AND `+unsignedCase, s.timestamp(), input.Reason, id)
	if err != nil {
		return fmt.Errorf("pause case lead: %w", err)
	}
	return s.leadChanged(ctx, result, `SELECT 1 FROM cases WHERE id = ?`, id)
}

func (s *Store) leadChanged(ctx context.Context, result sql.Result, exists string, id int64) error {
	if affected, _ := result.RowsAffected(); affected > 0 {
		return nil
	}
	var found int
	if err := s.db.QueryRowContext(ctx, exists, id).Scan(&found); err != nil {
		return notFoundIfNoRows(err)
	}
	return fmt.Errorf("%w: this lead can no longer change", ErrWrongState)
}
