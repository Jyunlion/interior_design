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

const boardReadsAtOnce = 6

const notBuildingYet = `construction_finished_at IS NULL AND NOT EXISTS (SELECT 1 FROM ` + siteVisits + ` v WHERE v.case_id = cases.id AND (v.done_at IS NOT NULL OR v.starts_on <= ?))`

type linkTarget struct {
	kind     ShareKind
	targetID int64
}

type designBoardReads struct {
	cases  []CaseWithSummary
	leads  []CaseLead
	steps  byCase[DesignStep]
	visits byCase[CrewAssignment]
	links  map[linkTarget]string
	orders orderingWork
}

func (s *Store) DesignBoard(ctx context.Context, readSources func(context.Context, []CaseWithSummary) (map[int64]*ClientTodoSources, error)) ([]DesignBoardCase, error) {
	reads, err := s.readDesignBoard(ctx)
	if err != nil || len(reads.cases) == 0 {
		return nil, err
	}
	sources, err := readSources(withReadsAtOnce(ctx, boardReadsAtOnce), reads.cases)
	if err != nil {
		return nil, err
	}
	reads.orders.addTo(reads.cases, s.today())
	leads := map[int64]*CaseLead{}
	for i := range reads.leads {
		leads[reads.leads[i].ID] = &reads.leads[i]
	}
	board := make([]DesignBoardCase, len(reads.cases))
	for i, c := range reads.cases {
		board[i] = DesignBoardCase{CaseWithSummary: c, Lead: leads[c.ID], Sources: reads.withLinks(*sources[c.ID]), Steps: reads.steps.of(c.ID), Visits: reads.visits.of(c.ID), ProgressToken: reads.links[linkTarget{ShareProgress, c.ID}]}
		facts := board[i].designFacts()
		for at, step := range board[i].Steps {
			board[i].Steps[at] = facts.withProgress(step)
		}
	}
	return board, nil
}

func (s *Store) readDesignBoard(ctx context.Context) (designBoardReads, error) {
	var reads designBoardReads
	err := s.concurrentlyUpTo(ctx, boardReadsAtOnce,
		readInto(&reads.cases, s.designBoardCases),
		readInto(&reads.leads, s.caseLeads),
		readInto(&reads.steps, func(ctx context.Context) (byCase[DesignStep], error) { return s.listDesignSteps(ctx, casesUnderway) }),
		readInto(&reads.visits, s.visitsOfCasesUnderway),
		readInto(&reads.links, s.remindedLinks),
		readInto(&reads.orders, func(ctx context.Context) (orderingWork, error) {
			return s.loadOrderingWork(ctx, casesUnderway, awaitingCrews)
		}))
	return reads, err
}

func (reads designBoardReads) withLinks(source ClientTodoSources) ClientTodoSources {
	for at, quote := range source.Quotes {
		source.Quotes[at].ShareToken = reads.links[linkTarget{ShareQuote, quote.ID}]
	}
	for at, note := range source.Meetings {
		source.Meetings[at].ShareToken = reads.links[linkTarget{ShareMeeting, note.ID}]
	}
	return source
}

func (s *Store) designBoardCases(ctx context.Context) ([]CaseWithSummary, error) {
	return s.scanCasesWithSummary(ctx, s.Now(), everyRealCase,
		caseUnderway+` AND (NOT EXISTS (SELECT 1 FROM quotes sq WHERE sq.case_id = cases.id AND sq.status = ?) OR `+notBuildingYet+`) ORDER BY id`, QuoteConfirmed, s.today())
}

func (s *Store) visitsOfCasesUnderway(ctx context.Context) (byCase[CrewAssignment], error) {
	where, args := casesUnderway.filter("a.case_id")
	visits, err := s.queryCrewAssignments(ctx, where, args...)
	return groupByCase(visits, func(visit CrewAssignment) int64 { return visit.CaseID }), err
}

func (s *Store) remindedLinks(ctx context.Context) (map[linkTarget]string, error) {
	tokens := map[linkTarget]string{}
	where, args := casesUnderway.filter("case_id")
	err := eachRow(ctx, s.db, "links to remind with", `SELECT kind, target_id, token FROM share_links WHERE `+where+` AND kind = ANY(?) AND revoked_at IS NULL ORDER BY created_at`,
		append(args, []string{string(ShareQuote), string(ShareMeeting), string(ShareProgress)}), func(row rowScanner) error {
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
