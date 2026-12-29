package store

import (
	"context"
	"encoding/json"
	"fmt"
	"slices"
)

type DesignStageStep string

const (
	StageMeet      DesignStageStep = "meet"
	StageEstimate  DesignStageStep = "estimate"
	StageAgreement DesignStageStep = "agreement"
	StageMeasure   DesignStageStep = "measure"
	StageNeeds     DesignStageStep = "needs"
	StageProposal  DesignStageStep = "proposal"
	StageChoices   DesignStageStep = "choices"
	StageQuote     DesignStageStep = "quote"
	StageSign      DesignStageStep = "sign"
)

var skippableStageSteps = []DesignStageStep{StageMeet, StageEstimate, StageAgreement, StageMeasure, StageNeeds, StageProposal, StageChoices}

func (step DesignStageStep) SkippableWhile(building bool) bool {
	return slices.Contains(skippableStageSteps, step) || (building && step == StageQuote)
}

type DesignStageSkipInput struct {
	Step    DesignStageStep `json:"step"`
	Skipped bool            `json:"skipped"`
}

type DesignStageFacts struct {
	Skipped          []DesignStageStep
	Visited          bool
	NextVisitOn      string
	VisitUnsent      bool
	NextMeasureOn    string
	Measured         bool
	EstimateGiven    bool
	EstimateDraft    bool
	DraftAgreementID int64
	DraftProposalID  int64
	IntakeAnswered   bool
	Building         bool
	ClientLimit      int64
}

const designStageColumns = `c.design_steps_skipped,
	EXISTS (SELECT 1 FROM case_appointments ap WHERE ap.case_id = c.id AND ap.starts_on < ? AND ` + visitStillOn + `) OR EXISTS (SELECT 1 FROM meeting_notes mn WHERE mn.case_id = c.id) OR c.first_meeting_done_at IS NOT NULL,
	COALESCE((SELECT MIN(ap.starts_on) FROM case_appointments ap WHERE ap.case_id = c.id AND ap.starts_on >= ? AND ` + visitStillOn + `), ''),
	EXISTS (SELECT 1 FROM case_appointments ap WHERE ap.case_id = c.id AND ap.starts_on >= ? AND ` + visitStillOn + ` AND ap.sends_tracked AND ap.sent_at IS NULL AND NOT ap.agreed AND ap.reply_status = ''),
	COALESCE((SELECT MIN(ap.starts_on) FROM case_appointments ap WHERE ap.case_id = c.id AND ap.starts_on >= ? AND ` + visitStillOn + ` AND ap.title LIKE '%丈量%'), ''),
	EXISTS (SELECT 1 FROM case_measurements cm WHERE cm.case_id = c.id),
	EXISTS (SELECT 1 FROM case_estimates e WHERE e.case_id = c.id AND e.given_at IS NOT NULL),
	EXISTS (SELECT 1 FROM case_estimates e WHERE e.case_id = c.id AND e.given_at IS NULL),
	COALESCE((SELECT MAX(da.id) FROM design_agreements da WHERE da.case_id = c.id AND da.status = ?), 0),
	COALESCE((SELECT MAX(dp.id) FROM design_proposals dp WHERE dp.case_id = c.id AND dp.status = ?), 0),
	EXISTS (SELECT 1 FROM client_intakes i WHERE i.case_id = c.id AND i.submitted_at IS NOT NULL),
	c.client_limit`

func (s *Store) designStageArgs() []any {
	today := s.today()
	return []any{today, today, today, today, DesignAgreementDraft, ProposalDraft}
}

type designStageScan struct {
	found   DesignStageFacts
	skipped string
}

func (scan *designStageScan) targets() []any {
	facts := &scan.found
	return []any{&scan.skipped, &facts.Visited, &facts.NextVisitOn, &facts.VisitUnsent, &facts.NextMeasureOn, &facts.Measured, &facts.EstimateGiven, &facts.EstimateDraft,
		&facts.DraftAgreementID, &facts.DraftProposalID, &facts.IntakeAnswered, &facts.ClientLimit}
}

func (scan *designStageScan) facts() (DesignStageFacts, error) {
	if err := json.Unmarshal([]byte(scan.skipped), &scan.found.Skipped); err != nil {
		return scan.found, fmt.Errorf("decode skipped design steps: %w", err)
	}
	return scan.found, nil
}

func (s *Store) ConstructionScopeAndDesignStage(ctx context.Context, caseID int64) (ConstructionScope, DesignStageFacts, error) {
	var stage designStageScan
	scope, err := readConstructionScopeWith(ctx, s.db, caseID, extraColumns{
		selected: ", " + designStageColumns,
		args:     s.designStageArgs(),
		targets:  stage.targets(),
	})
	if err != nil {
		return ConstructionScope{}, DesignStageFacts{}, err
	}
	facts, err := stage.facts()
	return scope, facts, err
}

func (s *Store) SetDesignStageSkipped(ctx context.Context, caseID int64, input DesignStageSkipInput) error {
	if !input.Step.SkippableWhile(true) {
		return fmt.Errorf("%w: this design step cannot be skipped", ErrInvalid)
	}
	return s.inTx(ctx, func(tx *Tx) error {
		result, err := tx.ExecContext(ctx,
			`UPDATE cases SET design_steps_skipped = CAST((design_steps_skipped::jsonb - CAST(? AS TEXT)) || CASE WHEN ? THEN jsonb_build_array(CAST(? AS TEXT)) ELSE '[]'::jsonb END AS TEXT) WHERE id = ?`,
			input.Step, input.Skipped, input.Step, caseID)
		if err != nil {
			return fmt.Errorf("skip design step: %w", err)
		}
		if affected, _ := result.RowsAffected(); affected == 0 {
			return ErrNotFound
		}
		return touchCase(ctx, tx, caseID, s.timestamp())
	})
}

func wantQuoteAgain(ctx context.Context, tx *Tx, caseID int64, now string) error {
	tx.later(`UPDATE cases SET updated_at = ?, design_steps_skipped = CAST(design_steps_skipped::jsonb - CAST(? AS TEXT) AS TEXT) WHERE id = ?`, now, StageQuote, caseID)
	return nil
}

func (sources ClientTodoSources) ConfirmedQuote() bool {
	return slices.ContainsFunc(sources.Quotes, func(quote Quote) bool { return quote.Status == QuoteConfirmed })
}
