package store

import (
	"context"
	"database/sql"
	"slices"
	"strings"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const (
	crewRecentFinishDays = 14
	crewClaimNudgeDays   = 90
)

type CrewNeedKind string

const (
	CrewNeedsRework   CrewNeedKind = "rework"
	CrewNeedsLeftover CrewNeedKind = "leftover"
	CrewNeedsPunchFix CrewNeedKind = "punch"
	CrewNeedsPhotos   CrewNeedKind = "photos"
	CrewNeedsReading  CrewNeedKind = "content"
	CrewNeedsResubmit CrewNeedKind = "returned"
	CrewNeedsClaim    CrewNeedKind = "claim"
)

type CrewNeed struct {
	Kind     CrewNeedKind         `json:"kind"`
	Count    int                  `json:"count,omitempty"`
	Sections []CrewContentSection `json:"sections,omitempty"`
}

type CrewFinishedVisit struct {
	ID        int64      `json:"id"`
	Trade     string     `json:"trade"`
	CaseName  string     `json:"caseName"`
	DoneOn    string     `json:"doneOn"`
	CrewToken string     `json:"crewToken"`
	Needs     []CrewNeed `json:"needs,omitempty"`
}

type crewVisitLinks struct {
	token        string
	caseAccepted bool
	returned     int
	workerDays   int64
	recordedPay  int64
}

type crewVisitReads struct {
	assignments   []CrewAssignment
	links         map[int64]crewVisitLinks
	newestOfTrade map[int64]bool
	drawings      map[int64]bool
}

const scheduleOwnerVisit = `NOT c.is_sample AND c.archived_at IS NULL AND (a.done_at IS NOT NULL OR a.ends_on >= ?)
	AND EXISTS (SELECT 1 FROM crew_contacts k WHERE k.schedule_token = ? AND ` + crewContactMatch + `)`

func (s *Store) AddCrewScheduleNeeds(ctx context.Context, token string, schedule *CrewSchedule) error {
	today := s.taipeiToday()
	reads, err := s.readCrewVisits(ctx, token, today)
	if err != nil {
		return err
	}
	needs := map[int64][]CrewNeed{}
	for _, assignment := range reads.assignments {
		if assignment.DoneAt == nil {
			needs[assignment.ID] = reads.needsBeforeDone(assignment)
			continue
		}
		visit := reads.finishedVisit(assignment, today)
		if visit.CrewToken != "" && (len(visit.Needs) > 0 || visit.DoneOn >= shiftDate(today, -crewRecentFinishDays)) {
			schedule.Finished = append(schedule.Finished, visit)
		}
	}
	for i := range schedule.Visits {
		schedule.Visits[i].Needs = needs[schedule.Visits[i].ID]
	}
	slices.SortStableFunc(schedule.Finished, func(a, b CrewFinishedVisit) int { return strings.Compare(b.DoneOn, a.DoneOn) })
	return nil
}

func (s *Store) readCrewVisits(ctx context.Context, token, today string) (crewVisitReads, error) {
	reads := crewVisitReads{links: map[int64]crewVisitLinks{}, newestOfTrade: map[int64]bool{}, drawings: map[int64]bool{}}
	err := s.Together(ctx,
		func(ctx context.Context) (err error) {
			reads.assignments, err = s.queryCrewAssignments(ctx, scheduleOwnerVisit, today, token)
			return err
		},
		func(ctx context.Context) error { return s.readCrewVisitLinks(ctx, token, today, reads.links) },
	)
	if err != nil {
		return reads, err
	}
	withPunchItems, unfinished := []int64{}, []int64{}
	for _, assignment := range reads.assignments {
		if assignment.OpenPunchItems > 0 {
			withPunchItems = append(withPunchItems, assignment.CaseID)
		}
		if assignment.DoneAt == nil || assignment.ReworkOpen() {
			unfinished = append(unfinished, assignment.CaseID)
		}
	}
	err = s.Together(ctx,
		func(ctx context.Context) error { return s.readNewestOfTrade(ctx, withPunchItems, reads.newestOfTrade) },
		func(ctx context.Context) error { return s.readWaitingDrawings(ctx, unfinished, reads.drawings) },
	)
	return reads, err
}

func (s *Store) readCrewVisitLinks(ctx context.Context, token, today string, links map[int64]crewVisitLinks) error {
	returnedSince := formatTime(s.Now().AddDate(0, 0, -crewStatementReturnedDays))
	return eachRow(ctx, s.db, "crew visit links",
		`SELECT a.id, c.accepted_at IS NOT NULL,
		        COALESCE((SELECT l.token FROM share_links l WHERE l.kind = ? AND l.target_id = a.id AND l.revoked_at IS NULL ORDER BY l.created_at DESC LIMIT 1), ''),
		        (SELECT COUNT(*) FROM crew_claims cl WHERE cl.crew_assignment_id = a.id AND cl.status = ? AND cl.resolved_at > ?
		           AND NOT EXISTS (SELECT 1 FROM crew_claims r WHERE r.resubmitted_from = cl.id)),
		        (SELECT COALESCE(SUM(d.workers), 0) FROM crew_labor_days d WHERE d.crew_assignment_id = a.id),
		        (SELECT COALESCE(SUM(e.amount), 0) FROM crew_contacts k JOIN case_expenses e ON e.case_id = a.case_id AND btrim(e.trade) = btrim(a.trade) AND `+crewPayeeMatch+`
		           WHERE k.schedule_token = ? AND NOT EXISTS (SELECT 1 FROM crew_claims cl WHERE cl.expense_id = e.id))
		 FROM `+siteVisits+` a JOIN cases c ON c.id = a.case_id WHERE `+scheduleOwnerVisit,
		[]any{ShareCrew, CrewClaimReturned, returnedSince, token, today, token},
		func(row rowScanner) error {
			var id int64
			var visit crewVisitLinks
			if err := row.Scan(&id, &visit.caseAccepted, &visit.token, &visit.returned, &visit.workerDays, &visit.recordedPay); err != nil {
				return err
			}
			links[id] = visit
			return nil
		})
}

func (s *Store) readNewestOfTrade(ctx context.Context, caseIDs []int64, newest map[int64]bool) error {
	if len(caseIDs) == 0 {
		return nil
	}
	type tradeInCase struct {
		caseID int64
		trade  string
	}
	taken := map[tradeInCase]bool{}
	return eachRow(ctx, s.db, "newest crews of trades",
		`SELECT id, case_id, trade FROM `+siteVisits+` WHERE case_id = ANY(?) ORDER BY starts_on DESC, id DESC`, []any{caseIDs},
		func(row rowScanner) error {
			var id, caseID int64
			var trade string
			if err := row.Scan(&id, &caseID, &trade); err != nil {
				return err
			}
			key := tradeInCase{caseID: caseID, trade: domain.TradeKey(trade)}
			newest[id] = !taken[key]
			taken[key] = true
			return nil
		})
}

func (s *Store) readWaitingDrawings(ctx context.Context, caseIDs []int64, waiting map[int64]bool) error {
	if len(caseIDs) == 0 {
		return nil
	}
	return eachRow(ctx, s.db, "drawings waiting for crews", `SELECT`+drawingUpdatesColumn+` FROM cases WHERE id = ANY(?)`, []any{caseIDs},
		func(row rowScanner) error {
			var raw sql.NullString
			if err := row.Scan(&raw); err != nil {
				return err
			}
			updates, err := parseDrawingUpdates(raw)
			for _, status := range updates.statuses() {
				waiting[status.AssignmentID] = waiting[status.AssignmentID] || status.State == DrawingWaiting
			}
			return err
		})
}

func (reads crewVisitReads) needsBeforeDone(assignment CrewAssignment) []CrewNeed {
	return slices.Concat(reworkNeed(assignment), reads.punchNeed(assignment), reads.contentNeed(assignment), reads.returnedNeed(assignment))
}

func reworkNeed(assignment CrewAssignment) []CrewNeed {
	if !assignment.ReworkOpen() {
		return nil
	}
	return []CrewNeed{{Kind: CrewNeedsRework}}
}

func (reads crewVisitReads) finishedVisit(assignment CrewAssignment, today string) CrewFinishedVisit {
	links := reads.links[assignment.ID]
	doneAt := *assignment.DoneAt
	needs := reworkNeed(assignment)
	if assignment.Rework != nil && assignment.Rework.DoneAt != nil {
		doneAt = *assignment.Rework.DoneAt
	}
	doneOn := taipeiDate(&doneAt)
	if count := len(assignment.Unfinished); count > 0 {
		needs = append(needs, CrewNeed{Kind: CrewNeedsLeftover, Count: count})
	}
	needs = append(needs, reads.punchNeed(assignment)...)
	if count := assignment.photosOwed(); count > 0 && !links.caseAccepted {
		needs = append(needs, CrewNeed{Kind: CrewNeedsPhotos, Count: count})
	}
	needs = slices.Concat(needs, reads.contentNeed(assignment), reads.returnedNeed(assignment))
	if links.returned == 0 && doneOn >= shiftDate(today, -crewClaimNudgeDays) && links.claimable(assignment) > 0 {
		needs = append(needs, CrewNeed{Kind: CrewNeedsClaim})
	}
	return CrewFinishedVisit{ID: assignment.ID, Trade: assignment.Trade, CaseName: assignment.CaseName, DoneOn: doneOn, CrewToken: links.token, Needs: needs}
}

func (reads crewVisitReads) punchNeed(assignment CrewAssignment) []CrewNeed {
	if assignment.OpenPunchItems == 0 || !reads.newestOfTrade[assignment.ID] {
		return nil
	}
	return []CrewNeed{{Kind: CrewNeedsPunchFix, Count: assignment.OpenPunchItems}}
}

func (reads crewVisitReads) contentNeed(assignment CrewAssignment) []CrewNeed {
	sections := []CrewContentSection{}
	if update := assignment.crewUpdate; update != nil && update.Seen != "" {
		sections = update.sections()
	}
	if reads.drawings[assignment.ID] {
		sections = append(sections, CrewSectionDrawings)
	}
	if len(sections) == 0 {
		return nil
	}
	return []CrewNeed{{Kind: CrewNeedsReading, Sections: sections}}
}

func (reads crewVisitReads) returnedNeed(assignment CrewAssignment) []CrewNeed {
	if count := reads.links[assignment.ID].returned; count > 0 {
		return []CrewNeed{{Kind: CrewNeedsResubmit, Count: count}}
	}
	return nil
}

func (links crewVisitLinks) claimable(assignment CrewAssignment) int64 {
	agreed, _ := assignment.agreedPayFor(links.workerDays)
	if stages := assignment.PaySplit().Stages; len(stages) > 0 && !links.caseAccepted {
		agreed = domain.CrewPayDueBy(stages, domain.CrewPayAtFinish)
	}
	return agreed - assignment.ChargedPay - max(assignment.DirectPay, links.recordedPay)
}

func (a CrewAssignment) photosOwed() int {
	count := 0
	for _, item := range a.PhotoItems {
		if item.owedByCrew() && (item.AskedAgain || a.DoneConfirmedAt == nil) {
			count++
		}
	}
	return count
}
