package store

import (
	"context"
	"slices"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type DesignBoardCase struct {
	CaseWithSummary
	Lead    *CaseLead
	Sources ClientTodoSources
	Steps   []DesignStep
	Visits  []CrewAssignment

	ProgressToken string
}

const boardSourceReadsAtOnce = 4

const notBuildingYet = `construction_finished_at IS NULL AND NOT EXISTS (SELECT 1 FROM ` + siteVisits + ` v WHERE v.case_id = cases.id AND (v.done_at IS NOT NULL OR v.starts_on <= ?))`

type linkTarget struct {
	kind     ShareKind
	targetID int64
}

func (s *Store) DesignBoard(ctx context.Context, readSources func(context.Context, []CaseWithSummary) (map[int64]*ClientTodoSources, error)) ([]DesignBoardCase, error) {
	var board []DesignBoardCase
	leads := map[int64]*CaseLead{}
	err := s.TogetherWithMain(ctx,
		readInto(&board, func(ctx context.Context) ([]DesignBoardCase, error) { return s.designBoardCases(ctx, readSources) }),
		func(ctx context.Context) error {
			found, err := s.caseLeads(ctx)
			for i := range found {
				leads[found[i].ID] = &found[i]
			}
			return err
		})
	if err != nil {
		return nil, err
	}
	for i := range board {
		board[i].Lead = leads[board[i].ID]
		facts := board[i].designFacts()
		for at, step := range board[i].Steps {
			board[i].Steps[at] = facts.withProgress(step)
		}
	}
	return board, nil
}

func (s *Store) designBoardCases(ctx context.Context, readSources func(context.Context, []CaseWithSummary) (map[int64]*ClientTodoSources, error)) ([]DesignBoardCase, error) {
	cases, err := s.scanCasesWithSummary(ctx, s.Now(), everyRealCase,
		`archived_at IS NULL AND accepted_at IS NULL AND NOT is_sample
		 AND (NOT EXISTS (SELECT 1 FROM quotes sq WHERE sq.case_id = cases.id AND sq.status = ?) OR `+notBuildingYet+`) ORDER BY id`, QuoteConfirmed, s.today())
	if err != nil || len(cases) == 0 {
		return nil, err
	}
	ids := make([]int64, len(cases))
	for i, c := range cases {
		ids[i] = c.ID
	}
	var sources map[int64]*ClientTodoSources
	var steps byCase[DesignStep]
	var visits []CrewAssignment
	var tokens map[linkTarget]string
	err = s.concurrently(ctx,
		readInto(&sources, func(ctx context.Context) (map[int64]*ClientTodoSources, error) {
			return readSources(withReadsAtOnce(ctx, boardSourceReadsAtOnce), cases)
		}),
		func(ctx context.Context) error {
			return oneByOne(ctx, []func(context.Context) error{
				readInto(&steps, func(ctx context.Context) (byCase[DesignStep], error) { return s.listDesignSteps(ctx, someCases(ids)) }),
				readInto(&visits, func(ctx context.Context) ([]CrewAssignment, error) { return s.AssignmentsOfCases(ctx, ids) }),
				readInto(&tokens, func(ctx context.Context) (map[linkTarget]string, error) { return s.remindedLinks(ctx, ids) }),
			})
		},
		func(ctx context.Context) error {
			_, err := s.withOrderingWork(ctx, someCases(ids), cases)
			return err
		})
	if err != nil {
		return nil, err
	}
	visitsOf := groupByCase(visits, func(visit CrewAssignment) int64 { return visit.CaseID })
	board := make([]DesignBoardCase, len(cases))
	for i, c := range cases {
		source := *sources[c.ID]
		for at, quote := range source.Quotes {
			source.Quotes[at].ShareToken = tokens[linkTarget{ShareQuote, quote.ID}]
		}
		for at, note := range source.Meetings {
			source.Meetings[at].ShareToken = tokens[linkTarget{ShareMeeting, note.ID}]
		}
		board[i] = DesignBoardCase{CaseWithSummary: c, Sources: source, Steps: steps.of(c.ID), Visits: visitsOf.of(c.ID), ProgressToken: tokens[linkTarget{ShareProgress, c.ID}]}
	}
	return board, nil
}

func (s *Store) remindedLinks(ctx context.Context, caseIDs []int64) (map[linkTarget]string, error) {
	tokens := map[linkTarget]string{}
	err := eachRow(ctx, s.db, "links to remind with", `SELECT kind, target_id, token FROM share_links WHERE case_id = ANY(?) AND kind = ANY(?) AND revoked_at IS NULL ORDER BY created_at`,
		[]any{caseIDs, []string{string(ShareQuote), string(ShareMeeting), string(ShareProgress)}}, func(row rowScanner) error {
			var target linkTarget
			var token string
			err := row.Scan(&target.kind, &target.targetID, &token)
			tokens[target] = token
			return err
		})
	return tokens, err
}

func (c DesignBoardCase) designFacts() designFacts {
	facts := designFacts{quoteConfirmed: c.Sources.ConfirmedQuote(), measured: c.Lead != nil && c.Lead.DesignStage.Measured, proposalSent: len(c.Sources.Proposals) > 0}
	facts.revisionChosen = slices.ContainsFunc(c.Sources.Proposals, func(proposal ProposalBrief) bool {
		return proposal.Version > 1 && (proposal.Status == ProposalConfirmed || proposal.DecidedInPerson())
	})
	return facts
}

func (c DesignBoardCase) OpenSteps() []DesignStep {
	return slices.DeleteFunc(slices.Clone(c.Steps), func(step DesignStep) bool { return !step.open() })
}

func (c DesignBoardCase) DesignReadyOn(today string, reached domain.DesignStepKind) (string, error) {
	work := domain.OpenDesignWork{Scheduled: len(c.Steps) > 0, Reached: reached}
	for _, step := range c.OpenSteps() {
		if !step.Finished {
			work.LeftOn = append(work.LeftOn, step.DueOn)
		}
	}
	return work.ReadyOn(c.Calendar(), today)
}
