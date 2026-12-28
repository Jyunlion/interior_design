package store

import (
	"database/sql"
	"encoding/json"
	"fmt"
	"slices"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type pendingFollowUps struct {
	CrewDrafts    []int64            `json:"crewDrafts"`
	OtherDrafts   []int64            `json:"otherDrafts"`
	CrewResults   []int64            `json:"crewResults"`
	ToRedo        int                `json:"toRedo"`
	ToPrice       []SelectionToPrice `json:"toPrice"`
	NeedsReview   int                `json:"needsReview"`
	OutletsReview int                `json:"outletsReview"`
	SizesReview   int                `json:"sizesReview"`

	CabinetsReview int `json:"cabinetsReview"`
	LightsReview   int `json:"lightsReview"`
	DoorsReview    int `json:"doorsReview"`
	AirconsReview  int `json:"airconsReview"`

	ListsAsked []ShareKind `json:"listsAsked"`

	ProposalsAsked []int64 `json:"proposalsAsked"`

	CrewPricesBack   int   `json:"crewPricesBack"`
	CrewPricesOpenIn int64 `json:"crewPricesOpenIn"`

	WorkOrdersQuestioned []int64 `json:"workOrdersQuestioned"`

	WorkAddedAfterDone *constructionWork `json:"workAddedAfterDone"`

	OutdatedCreditQuotes []int64 `json:"outdatedCreditQuotes"`

	WaitingSince map[string]string `json:"waitingSince"`

	CrewReschedules []crewRescheduleScan `json:"crewReschedules"`
	CrewDatesMoved  []crewDatesMovedScan `json:"crewDatesMoved"`
	StandInAnswers  []standInAnswerScan  `json:"standInAnswers"`
	CrewFixes       []crewFixWaitScan    `json:"crewFixes"`
}

const crewResultUntold = `(o.status IN ('` + string(ChangeOrderApproved) + `', '` + string(ChangeOrderRejected) + `') AND i.status <> '` + string(CrewIssueWithdrawn) + `'
	AND i.result_dismissed_at IS NULL AND (i.line_sent_at IS NULL OR i.line_sent_at < o.decided_at))`

const crewStoppedForOrder = `EXISTS (SELECT 1 FROM crew_issues i JOIN ` + siteVisits + ` ka ON ka.id = i.crew_assignment_id
	WHERE i.change_order_id = o.id AND i.status = '` + string(CrewIssueHandled) + `' AND i.waiting AND ka.done_at IS NULL)`

const changeOrderHasSource = `(EXISTS (SELECT 1 FROM crew_issues i WHERE i.change_order_id = o.id AND i.status = '` + string(CrewIssueHandled) + `')
	OR EXISTS (SELECT 1 FROM client_requests cr WHERE cr.change_order_id = o.id)
	OR EXISTS (SELECT 1 FROM material_selections s WHERE s.change_order_id = o.id))`

var selectionReplacedAfter = `(` + selectionBeingChanged + ` OR ` + selectionAnsweredAfter + `)`

var newerAnswersLater = `((newer.status = '` + string(SelectionConfirmed) + `' AND (newer.confirmed_at, newer.id) > (COALESCE(s.confirmed_at, s.rejected_at), s.id))
		OR (newer.status = '` + string(SelectionRejected) + `' AND (newer.rejected_at, newer.id) > (COALESCE(s.confirmed_at, s.rejected_at), s.id)))`

var selectionAnsweredAfter = `EXISTS (SELECT 1 FROM material_selections newer WHERE ` + samePlace("newer", "s") + ` AND ` + newerAnswersLater + `)`

var pendingFollowUpsColumn = `
	CASE WHEN archived_at IS NULL THEN json_build_object(
		'crewDrafts', (SELECT json_agg(o.id ORDER BY o.id) FROM change_orders o WHERE o.case_id = cases.id AND o.status = '` + string(ChangeOrderDraft) + `' AND o.parked_at IS NULL
			AND ` + crewStoppedForOrder + `),
		'otherDrafts', (SELECT json_agg(o.id ORDER BY o.id) FROM change_orders o WHERE o.case_id = cases.id AND o.status = '` + string(ChangeOrderDraft) + `' AND o.parked_at IS NULL
			AND ` + changeOrderHasSource + ` AND NOT ` + crewStoppedForOrder + `),
		'crewResults', (SELECT json_agg(o.id ORDER BY o.id) FROM crew_issues i JOIN change_orders o ON o.id = i.change_order_id
			WHERE i.case_id = cases.id AND ` + crewResultUntold + `),
		'outdatedCreditQuotes', (SELECT json_agg(q.id ORDER BY q.id) FROM quotes q WHERE q.case_id = cases.id AND q.status = '` + string(QuoteSent) + `' AND ` + quoteCreditOutdated + `),
		'toRedo', (SELECT COUNT(*) FROM material_selections s WHERE s.case_id = cases.id AND s.status = '` + string(SelectionRejected) + `' AND NOT ` + selectionReplacedAfter + `),
		'toPrice', (SELECT json_agg(json_build_object('id', s.id, 'owed', s.price_delta - ` + coveredPriceOf("s") + `) ORDER BY s.id) FROM material_selections s WHERE s.case_id = cases.id AND s.status = '` + string(SelectionConfirmed) + `' AND s.price_delta <> ` + coveredPriceOf("s") + `
			AND s.change_order_id IS NULL AND s.price_settled_at IS NULL AND NOT ` + selectionReplacedAfter + `),
		'needsReview', (SELECT COUNT(*) FROM client_needs n WHERE n.case_id = cases.id AND n.needs_review),
		'outletsReview', (SELECT COUNT(*) FROM case_outlets o WHERE o.case_id = cases.id AND o.needs_review),
		'cabinetsReview', (SELECT COUNT(*) FROM case_cabinets k WHERE k.case_id = cases.id AND k.needs_review),
		'lightsReview', (SELECT COUNT(*) FROM case_lights l WHERE l.case_id = cases.id AND l.needs_review),
		'doorsReview', (SELECT COUNT(*) FROM case_doors d WHERE d.case_id = cases.id AND d.needs_review),
		'airconsReview', (SELECT COUNT(*) FROM case_aircons d WHERE d.case_id = cases.id AND d.needs_review),
		'listsAsked', (SELECT json_agg(r.list ORDER BY array_position(ARRAY['` + string(ShareNeeds) + `', '` + string(ShareOutlets) + `', '` + string(ShareCabinets) + `', '` + string(ShareLights) + `', '` + string(ShareDoors) + `', '` + string(ShareAircons) + `'], r.list)) FROM client_list_asks r
			WHERE r.case_id = cases.id AND r.settled_at IS NULL AND r.answered_at IS NULL),
		'proposalsAsked', (SELECT json_agg(` + latestProposalID + ` ORDER BY p.asked_at, p.id) FROM design_proposals p
			WHERE p.case_id = cases.id AND p.status = '` + string(ProposalAsked) + `' AND NOT ` + newerSentProposal + `),
		'crewPricesBack', (SELECT COUNT(*) FROM crew_price_quotes p WHERE p.case_id = cases.id AND p.revision > p.seen_revision),
		'crewPricesOpenIn', (SELECT COALESCE(MAX(q.id), 0) FROM quotes q WHERE q.case_id = cases.id),
		'workOrdersQuestioned', (SELECT json_agg(w.crew_assignment_id ORDER BY w.objected_at, w.id) FROM crew_work_orders w WHERE w.case_id = cases.id AND w.objected_at IS NOT NULL AND w.confirmed_at IS NULL),
		'workAddedAfterDone', ` + workAddedAfterDoneColumn + `,
		'sizesReview', (SELECT COUNT(*) FROM client_supplied_items i WHERE i.case_id = cases.id AND i.size_changed),
		'waitingSince', ` + waitingSinceColumn + `,
		'crewReschedules', ` + crewReschedulesColumn + `,
		'crewDatesMoved', ` + crewDatesMovedColumn + `,
		'standInAnswers', ` + standInAnswersColumn + `,
		'crewFixes', ` + crewFixesColumn + `)
	END`

func (pending pendingFollowUps) unlessAsked(list ShareKind, toReview int) int {
	if slices.Contains(pending.ListsAsked, list) {
		return 0
	}
	return toReview
}

func (summary *CaseSummary) addPendingFollowUps(raw sql.NullString, today string) error {
	if !raw.Valid || raw.String == "" {
		return nil
	}
	pending := pendingFollowUps{}
	if err := json.Unmarshal([]byte(raw.String), &pending); err != nil {
		return fmt.Errorf("decode pending follow-ups: %w", err)
	}
	summary.CrewChangeDrafts = pending.CrewDrafts
	summary.ChangeDrafts = pending.OtherDrafts
	summary.CrewResultsToTell = pending.CrewResults
	summary.WorkOrdersQuestioned = pending.WorkOrdersQuestioned
	if pending.WorkAddedAfterDone != nil {
		summary.AddedAfterDone = domain.AddedAfterDone(pending.WorkAddedAfterDone.toSchedule())
	}
	summary.WaitingSince = pending.WaitingSince
	summary.CrewReschedules = crewReschedulesOf(pending.CrewReschedules)
	summary.CrewDatesUntold = crewDatesUntold(pending.CrewDatesMoved, today)
	summary.CrewFixes = crewFixWaits(pending.CrewFixes)
	summary.StandInAnswers = standInAnswersOf(pending.StandInAnswers, today)
	summary.OutdatedCreditQuotes = pending.OutdatedCreditQuotes
	summary.SelectionsToRedo = pending.ToRedo
	summary.SelectionsToPrice, summary.SelectionPrices = len(pending.ToPrice), pending.ToPrice
	summary.ListsAsked = pending.ListsAsked
	summary.ProposalsAsked = pending.ProposalsAsked
	summary.NeedsToReview = pending.unlessAsked(ShareNeeds, pending.NeedsReview)
	summary.OutletsToReview = pending.unlessAsked(ShareOutlets, pending.OutletsReview)
	summary.CabinetsToReview = pending.unlessAsked(ShareCabinets, pending.CabinetsReview)
	summary.LightsToReview = pending.unlessAsked(ShareLights, pending.LightsReview)
	summary.DoorsToReview = pending.unlessAsked(ShareDoors, pending.DoorsReview)
	summary.AirconsToReview = pending.unlessAsked(ShareAircons, pending.AirconsReview)
	summary.SizesToReview = pending.SizesReview
	if pending.CrewPricesBack > 0 {
		summary.CrewPricesBack, summary.CrewPricesOpenIn = pending.CrewPricesBack, pending.CrewPricesOpenIn
	}
	return nil
}
