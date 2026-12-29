package store

import (
	"cmp"
	"database/sql"
	"encoding/json"
	"fmt"
	"slices"
	"strings"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

const (
	CrewReadinessWithinDays    = 7
	crewReadinessNoLimit       = "9999-12-31"
	materialDueBeforeCrewDays  = 1
	precedingTradeWithinDays   = 30
	photosDueBeforeCrewDays    = 1
	upcomingIssueSnippetLength = 30
)

type ReadinessGapKind string

const (
	GapSelectionOptions ReadinessGapKind = "selection_options"

	GapSelections     ReadinessGapKind = "selections"
	GapMaterial       ReadinessGapKind = "material"
	GapOutlets        ReadinessGapKind = "outlets"
	GapCabinets       ReadinessGapKind = "cabinets"
	GapLights         ReadinessGapKind = "lights"
	GapDoors          ReadinessGapKind = "doors"
	GapAircons        ReadinessGapKind = "aircons"
	GapDrawing        ReadinessGapKind = "drawing"
	GapDrawingUpdate  ReadinessGapKind = "drawing_update"
	GapDrawingMissing ReadinessGapKind = "drawing_missing"
	GapRework         ReadinessGapKind = "rework"
	GapUnreported     ReadinessGapKind = "unreported"
	GapIssue          ReadinessGapKind = "issue"
	GapPhotos         ReadinessGapKind = "photos"
	GapCrew           ReadinessGapKind = "crew"
	GapKeys           ReadinessGapKind = "keys"

	GapQuote          ReadinessGapKind = "quote"
	GapChangeOrder    ReadinessGapKind = "change_order"
	GapNeeds          ReadinessGapKind = "needs"
	GapProposal       ReadinessGapKind = "proposal"
	GapSizes          ReadinessGapKind = "sizes"
	GapSizesChanged   ReadinessGapKind = "sizes_changed"
	GapSelectionPrice ReadinessGapKind = "selection_price"
	GapNeedsReview    ReadinessGapKind = "needs_review"
	GapOutletsReview  ReadinessGapKind = "outlets_review"
	GapCabinetsReview ReadinessGapKind = "cabinets_review"
	GapLightsReview   ReadinessGapKind = "lights_review"
	GapDoorsReview    ReadinessGapKind = "doors_review"
	GapAirconsReview  ReadinessGapKind = "aircons_review"
	GapSurfaces       ReadinessGapKind = "surfaces"
)

type ReadinessGap struct {
	Kind  ReadinessGapKind `json:"kind"`
	ID    int64            `json:"id,omitempty"`
	Trade string           `json:"trade,omitempty"`
	Names []string         `json:"names,omitempty"`
	DueOn string           `json:"dueOn,omitempty"`
	Sent  bool             `json:"sent,omitempty"`

	Edited bool `json:"edited,omitempty"`
	Asked  bool `json:"asked,omitempty"`
	Count  int  `json:"count,omitempty"`

	Reason string `json:"reason,omitempty"`

	BeforeSigning bool `json:"beforeSigning,omitempty"`

	Holder domain.KeyHolder `json:"holder,omitzero"`

	Arranged bool `json:"arranged,omitempty"`

	Undecided int  `json:"undecided,omitempty"`
	LeftOpen  bool `json:"leftOpen,omitempty"`
}

type CrewReadiness struct {
	AssignmentID int64          `json:"assignmentId"`
	Trade        string         `json:"trade"`
	CrewName     string         `json:"crewName,omitempty"`
	StartsOn     string         `json:"startsOn"`
	Gaps         []ReadinessGap `json:"gaps"`
}

type upcomingWork struct {
	Crews          []upcomingWorkCrew  `json:"crews"`
	Selections     []upcomingSelection `json:"selections"`
	SelectionsSent bool                `json:"selectionsSent"`
	Outlets        *upcomingList       `json:"outlets"`
	Cabinets       *upcomingList       `json:"cabinets"`
	Lights         *upcomingList       `json:"lights"`
	Doors          *upcomingList       `json:"doors"`
	Aircons        *upcomingList       `json:"aircons"`
	Drawings       []upcomingDrawing   `json:"drawings"`
	Issues         []upcomingIssue     `json:"issues"`
	PhotosWaiting  []photosWaiting     `json:"photosWaiting"`
	DrawingSet     *drawingSetSources  `json:"drawingSet"`

	keys          *keyLedger
	missingSheets map[int64][]string
}

type upcomingWorkCrew struct {
	ID         int64        `json:"id"`
	Trade      string       `json:"trade"`
	CrewName   string       `json:"crewName"`
	StartsOn   crewEntryDay `json:"startsOn"`
	EndsOn     string       `json:"endsOn"`
	Confirmed  bool         `json:"confirmed"`
	ReworkOpen bool         `json:"reworkOpen"`
	Linked     bool         `json:"linked"`
	Asked      bool         `json:"asked"`
}

type upcomingSelection struct {
	Location string `json:"location"`
	Item     string `json:"item"`
	Trade    string `json:"trade"`
	Rejected bool   `json:"rejected"`
}

type upcomingList struct {
	Sent      bool `json:"sent"`
	Edited    bool `json:"edited"`
	Asked     bool `json:"asked"`
	Undecided int  `json:"undecided"`
	LeftOpen  bool `json:"leftOpen"`
}

type upcomingDrawing struct {
	ID      int64  `json:"id"`
	Title   string `json:"title"`
	Version int64  `json:"version"`
	Trades  string `json:"trades"`
	Sent    bool   `json:"sent"`
}

type upcomingIssue struct {
	ID          int64        `json:"id"`
	Trade       string       `json:"trade"`
	StartsOn    crewEntryDay `json:"startsOn"`
	Description string       `json:"description"`
}

type photosWaiting struct {
	AssignmentID int64        `json:"assignmentId"`
	Trade        string       `json:"trade"`
	StartsOn     crewEntryDay `json:"startsOn"`
	EndsOn       string       `json:"endsOn"`
	Done         bool         `json:"done"`
	Names        []string     `json:"names"`
	Reason       string       `json:"reason"`
}

var upcomingWorkColumn = `
	CASE WHEN archived_at IS NULL AND accepted_at IS NULL AND EXISTS (SELECT 1 FROM ` + siteVisits + ` ka
		WHERE ka.case_id = cases.id AND ka.done_at IS NULL AND ka.ends_on >= ? AND ka.starts_on <= ?) THEN json_build_object(
		'crews', (SELECT json_agg(json_build_object('id', ka.id, 'trade', ka.trade, 'crewName', ka.crew_name, 'startsOn', ` + crewEntryDayIn("cases", "ka") + `, 'endsOn', ka.ends_on,
				'confirmed', ka.confirmed_at IS NOT NULL, 'reworkOpen', ka.done_at IS NOT NULL,
				'linked', link.made, 'asked', link.sent OR EXISTS (SELECT 1 FROM crew_date_sends told WHERE told.crew_assignment_id = ka.id))
				ORDER BY ka.starts_on, ka.ends_on, ka.id)
			FROM ` + siteVisits + ` ka CROSS JOIN LATERAL (SELECT COUNT(*) > 0 AS made, COALESCE(bool_or(l.sent_at IS NOT NULL OR NOT l.sends_tracked), FALSE) AS sent
				FROM share_links l WHERE l.kind = ? AND l.target_id = ka.id AND l.revoked_at IS NULL) link
			WHERE ka.case_id = cases.id AND ka.starts_on <= ? AND ka.ends_on >= ?
				AND (ka.done_at IS NULL OR (ka.rework_requested_at IS NOT NULL AND ka.rework_done_at IS NULL AND ka.done_confirmed_at IS NULL))),
		'selections', (SELECT json_agg(json_build_object('location', s.location, 'item', s.item, 'trade', s.trade, 'rejected', s.status = ?) ORDER BY s.id)
			FROM material_selections s WHERE s.case_id = cases.id AND s.trade <> '' AND (s.status = ? OR (s.status = ? AND NOT EXISTS (
				SELECT 1 FROM material_selections newer WHERE ` + samePlace("newer", "s") + `
					AND (newer.status = ? OR (newer.status = ? AND (newer.confirmed_at, newer.id) > (s.rejected_at, s.id))))))),
		'selectionsSent', EXISTS (SELECT 1 FROM share_links l WHERE l.kind = ? AND l.target_id = cases.id AND l.revoked_at IS NULL AND l.sent_at IS NOT NULL),
		'outlets', ` + outletList.upcoming() + `,
		'cabinets', ` + cabinetList.upcoming() + `,
		'lights', ` + lightList.upcoming() + `,
		'doors', ` + doorList.upcoming() + `,
		'aircons', ` + airconList.upcoming() + `,
		'drawings', (SELECT json_agg(json_build_object('id', d.id, 'title', d.title, 'version', d.version, 'trades', d.trades,
				'sent', EXISTS (SELECT 1 FROM share_links l WHERE l.kind = ? AND l.target_id = d.id AND l.revoked_at IS NULL AND l.sent_at IS NOT NULL)) ORDER BY da.requested_at, d.id)
			FROM case_documents d JOIN document_approvals da ON da.document_id = d.id
			WHERE d.case_id = cases.id AND da.confirmed_at IS NULL
				AND d.version = (SELECT MAX(version) FROM case_documents newest WHERE newest.group_id = d.group_id)
				AND EXISTS (SELECT 1 FROM share_links l WHERE l.kind = ? AND l.target_id = d.id AND l.revoked_at IS NULL)),
		'issues', (SELECT json_agg(json_build_object('id', ki.id, 'trade', ka.trade, 'startsOn', ` + crewEntryDayIn("cases", "ka") + `, 'description', LEFT(ki.description, ?)) ORDER BY ki.id)
			FROM crew_issues ki JOIN ` + siteVisits + ` ka ON ka.id = ki.crew_assignment_id
			WHERE ki.case_id = cases.id AND ki.status = ? AND ki.waiting),
		'photosWaiting',` + photosWaitingOf("cases.id") + `,
		'drawingSet', json_build_object(` + drawingSetFields + `))
	END`

func (list clientList[I, L]) upcoming() string {
	asked := unansweredAsk(list.share, "st.case_id")
	return `(SELECT json_build_object('sent', NOT st.unsent AND link.sent, 'edited', st.unsent AND link.sent, 'asked', NOT st.unsent AND ` + asked + `, 'undecided', open.undecided,
				'leftOpen', NOT st.unsent AND NOT ` + asked + ` AND open.undecided > 0 AND (NOT st.awaiting OR (link.sent AND open.undecided = open.listed)))
			FROM ` + list.states + ` st CROSS JOIN LATERAL (SELECT EXISTS (SELECT 1 FROM share_links l WHERE l.kind = ? AND l.target_id = cases.id AND l.revoked_at IS NULL AND l.sent_at IS NOT NULL) AS sent) link
				CROSS JOIN LATERAL (SELECT COUNT(*) AS listed, COUNT(*) FILTER (WHERE ` + list.undecided + `) AS undecided FROM ` + list.items + ` WHERE case_id = cases.id) open
			WHERE st.case_id = cases.id AND (st.awaiting OR st.unsent OR ` + asked + ` OR open.undecided > 0))`
}

func crewReadinessUntil(scope caseScope, today string) string {
	if scope.all {
		return shiftDate(today, CrewReadinessWithinDays)
	}
	return crewReadinessNoLimit
}

func upcomingWorkArgs(today, until string) []any {
	return []any{today, until, ShareCrew, until, shiftDate(today, -precedingTradeWithinDays),
		SelectionRejected, SelectionDraft, SelectionRejected, SelectionDraft, SelectionConfirmed, ShareSelections, ShareOutlets, ShareCabinets, ShareLights, ShareDoors, ShareAircons, ShareDrawingApproval, ShareDrawingApproval,
		upcomingIssueSnippetLength, CrewIssueOpen}
}

func parseUpcomingWork(raw sql.NullString, today string) (*upcomingWork, error) {
	if !raw.Valid || raw.String == "" {
		return nil, nil
	}
	work := &upcomingWork{}
	if err := json.Unmarshal([]byte(raw.String), work); err != nil {
		return nil, fmt.Errorf("decode upcoming crew work: %w", err)
	}
	slices.SortStableFunc(work.Crews, func(a, b upcomingWorkCrew) int { return cmp.Compare(a.StartsOn, b.StartsOn) })
	missing, err := work.DrawingSet.missingBefore(work.Crews, today)
	work.missingSheets = missing
	return work, err
}

func addCrewReadiness(cases []CaseWithSummary, openOrders byCase[MaterialOrder], today, until string) {
	soon := shiftDate(today, CrewReadinessWithinDays)
	for i := range cases {
		cases[i].Summary.UnsentShares = len(cases[i].Summary.UnsentDrawingIDs) + cases[i].Summary.OtherUnsentShares + boolToInt(cases[i].Summary.SelectionsUnsent) + boolToInt(cases[i].Summary.OutletsUnsent) + boolToInt(cases[i].Summary.CabinetsUnsent) + boolToInt(cases[i].Summary.LightsUnsent) + boolToInt(cases[i].Summary.DoorsUnsent) + boolToInt(cases[i].Summary.AirconsUnsent)
		if cases[i].upcoming == nil {
			continue
		}
		orders := openOrders[cases[i].ID]
		cases[i].Summary.CrewReadiness = crewReadiness(*cases[i].upcoming, orders, cases[i].drawingViews, today, until)
		shownOnHome := startingBy(cases[i].Summary.CrewReadiness, soon)
		cases[i].Summary.MaterialOrdersBlocking = countBlockingWarnings(shownOnHome, orders)
		cases[i].Summary.DrawingRemindsBlocking = countBlockingDrawings(shownOnHome, cases[i].Summary.DrawingRemindsDueIDs)
		cases[i].Summary.leaveOutFollowUpsIn(shownOnHome)
	}
}

func startingBy(readiness []CrewReadiness, until string) []CrewReadiness {
	starting := []CrewReadiness{}
	for _, crew := range readiness {
		if crew.StartsOn <= until {
			starting = append(starting, crew)
		}
	}
	return starting
}

func crewReadiness(work upcomingWork, orders []MaterialOrder, drawings []CrewDrawingStatus, today, until string) []CrewReadiness {
	readiness := []CrewReadiness{}
	for _, crew := range work.Crews {
		if startsOn := string(crew.StartsOn); crew.ReworkOpen || startsOn < today || startsOn > until {
			continue
		}
		gaps := []ReadinessGap{}
		gaps = append(gaps, work.keys.entryGaps(crew.ID, today)...)
		gaps = append(gaps, missingSheetGaps(work.missingSheets[crew.ID])...)
		gaps = append(gaps, selectionGaps(crew, work)...)
		gaps = append(gaps, listGaps(GapOutlets, work.Outlets, wiresOutlets(crew.Trade))...)
		gaps = append(gaps, listGaps(GapLights, work.Lights, installsLights(crew.Trade))...)
		gaps = append(gaps, listGaps(GapCabinets, work.Cabinets, buildsCabinets(crew.Trade))...)
		gaps = append(gaps, listGaps(GapDoors, work.Doors, hangsDoors(crew.Trade))...)
		gaps = append(gaps, listGaps(GapAircons, work.Aircons, installsAircons(crew.Trade))...)
		gaps = append(gaps, materialGaps(crew, orders, today)...)
		gaps = append(gaps, drawingGaps(crew, work.Drawings)...)
		gaps = append(gaps, drawingUpdateGaps(crew.ID, drawings)...)
		gaps = append(gaps, precedingTradeGaps(crew, work.Crews, today)...)
		gaps = append(gaps, photoGaps(crew, work.PhotosWaiting, today)...)
		gaps = append(gaps, issueGaps(crew, work.Issues)...)
		if !crew.Confirmed {
			gaps = append(gaps, ReadinessGap{Kind: GapCrew, Sent: crew.Asked})
		}
		if len(gaps) > 0 {
			readiness = append(readiness, CrewReadiness{AssignmentID: crew.ID, Trade: crew.Trade, CrewName: crew.CrewName, StartsOn: string(crew.StartsOn), Gaps: gaps})
		}
	}
	return readiness
}

func selectionGaps(crew upcomingWorkCrew, work upcomingWork) []ReadinessGap {
	waiting, rejected := []string{}, []string{}
	seen := map[selectionPlace]bool{}
	for _, selection := range work.Selections {
		place := selectionPlace{location: selection.Location, item: selection.Item}
		if seen[place] || !domain.SameTrade(selection.Trade, crew.Trade) {
			continue
		}
		seen[place] = true
		name := strings.TrimSpace(selection.Location + " " + selection.Item)
		if selection.Rejected {
			rejected = append(rejected, name)
		} else {
			waiting = append(waiting, name)
		}
	}
	gaps := []ReadinessGap{}
	if len(waiting) > 0 {
		gaps = append(gaps, ReadinessGap{Kind: GapSelections, Names: waiting, Sent: work.SelectionsSent})
	}
	if len(rejected) > 0 {
		gaps = append(gaps, ReadinessGap{Kind: GapSelectionOptions, Names: rejected})
	}
	return gaps
}

func listGaps(kind ReadinessGapKind, waiting *upcomingList, needed bool) []ReadinessGap {
	if waiting == nil || !needed {
		return nil
	}
	return []ReadinessGap{{Kind: kind, Sent: waiting.Sent, Edited: waiting.Edited, Asked: waiting.Asked, Undecided: waiting.Undecided, LeftOpen: waiting.LeftOpen}}
}

func materialGaps(crew upcomingWorkCrew, orders []MaterialOrder, today string) []ReadinessGap {
	gaps := []ReadinessGap{}
	for _, order := range orders {
		if domain.SameTrade(order.Trade, crew.Trade) && materialMayMissCrew(order.ExpectedOn, string(crew.StartsOn), today) {
			gaps = append(gaps, ReadinessGap{Kind: GapMaterial, ID: order.ID, Names: []string{order.Item}, DueOn: order.ExpectedOn})
		}
	}
	return gaps
}

func materialMayMissCrew(expectedOn, startsOn, today string) bool {
	return expectedOn < today || expectedOn > startsOn || startsOn <= shiftDate(today, materialDueBeforeCrewDays)
}

func wiresOutlets(trade string) bool {
	return domain.SameTrade(trade, electricalTrade)
}

func concernsTrade(tags []string, trade string) bool {
	return len(tags) == 0 || taggedForTrade(tags, trade)
}

func versionedTitle(title string, version int64) string {
	return fmt.Sprintf("%s 第 %d 版", title, version)
}

func drawingGaps(crew upcomingWorkCrew, drawings []upcomingDrawing) []ReadinessGap {
	gaps := []ReadinessGap{}
	for _, drawing := range drawings {
		if concernsTrade(splitLines(drawing.Trades), crew.Trade) {
			gaps = append(gaps, ReadinessGap{Kind: GapDrawing, ID: drawing.ID, Names: []string{versionedTitle(drawing.Title, drawing.Version)}, Sent: drawing.Sent})
		}
	}
	return gaps
}

func precedingTradeGaps(crew upcomingWorkCrew, crews []upcomingWorkCrew, today string) []ReadinessGap {
	gaps := []ReadinessGap{}
	reportedSince := shiftDate(today, -overdueCrewReportDays)
	for _, other := range crews {
		if other.ID == crew.ID || other.StartsOn >= crew.StartsOn {
			continue
		}
		switch {
		case other.ReworkOpen:
			gaps = append(gaps, ReadinessGap{Kind: GapRework, ID: other.ID, Trade: other.Trade})
		case other.Linked && other.EndsOn < today && other.EndsOn >= reportedSince:
			gaps = append(gaps, ReadinessGap{Kind: GapUnreported, ID: other.ID, Trade: other.Trade, DueOn: other.EndsOn})
		}
	}
	return gaps
}

func (missing photosWaiting) dueBefore(crewID int64, trade, startsOn, today string) bool {
	if missing.AssignmentID == crewID || string(missing.StartsOn) >= startsOn || !domain.CoversConcealedWork(trade, missing.Trade) {
		return false
	}
	return missing.Done || missing.EndsOn <= today || startsOn <= shiftDate(today, photosDueBeforeCrewDays)
}

func photoGaps(crew upcomingWorkCrew, waiting []photosWaiting, today string) []ReadinessGap {
	gaps := []ReadinessGap{}
	for _, missing := range waiting {
		if missing.dueBefore(crew.ID, crew.Trade, string(crew.StartsOn), today) {
			gaps = append(gaps, ReadinessGap{Kind: GapPhotos, ID: missing.AssignmentID, Trade: missing.Trade, Names: missing.Names, Reason: missing.Reason})
		}
	}
	return gaps
}

func issueGaps(crew upcomingWorkCrew, issues []upcomingIssue) []ReadinessGap {
	gaps := []ReadinessGap{}
	for _, issue := range issues {
		if issue.StartsOn <= crew.StartsOn {
			gaps = append(gaps, ReadinessGap{Kind: GapIssue, ID: issue.ID, Trade: issue.Trade, Names: []string{issue.Description}})
		}
	}
	return gaps
}

func (summary *CaseSummary) leaveOutFollowUpsIn(readiness []CrewReadiness) {
	unsent := summary.UnsentShares
	summary.UnsentShares -= countBlockingDrawings(readiness, summary.UnsentDrawingIDs)
	if summary.SelectionsUnsent && len(gapNames(readiness, GapSelections)) > 0 {
		summary.UnsentShares--
	}
	if summary.OutletsUnsent && hasGap(readiness, GapOutlets) {
		summary.UnsentShares--
		summary.UnsentEdits -= boolToInt(summary.OutletsEdited)
	}
	if summary.CabinetsUnsent && hasGap(readiness, GapCabinets) {
		summary.UnsentShares--
		summary.UnsentEdits -= boolToInt(summary.CabinetsEdited)
	}
	if summary.LightsUnsent && hasGap(readiness, GapLights) {
		summary.UnsentShares--
		summary.UnsentEdits -= boolToInt(summary.LightsEdited)
	}
	if summary.DoorsUnsent && hasGap(readiness, GapDoors) {
		summary.UnsentShares--
		summary.UnsentEdits -= boolToInt(summary.DoorsEdited)
	}
	if summary.AirconsUnsent && hasGap(readiness, GapAircons) {
		summary.UnsentShares--
		summary.UnsentEdits -= boolToInt(summary.AirconsEdited)
	}
	summary.UnsentSharesBlocking = unsent - summary.UnsentShares
	summary.SelectionsToRedo = max(summary.SelectionsToRedo-len(gapNames(readiness, GapSelectionOptions)), 0)
}

func hasGap(readiness []CrewReadiness, kind ReadinessGapKind) bool {
	return slices.ContainsFunc(readiness, func(crew CrewReadiness) bool {
		return slices.ContainsFunc(crew.Gaps, func(gap ReadinessGap) bool { return gap.Kind == kind })
	})
}

func gapNames(readiness []CrewReadiness, kind ReadinessGapKind) map[string]bool {
	names := map[string]bool{}
	for _, crew := range readiness {
		for _, gap := range crew.Gaps {
			if gap.Kind != kind {
				continue
			}
			for _, name := range gap.Names {
				names[name] = true
			}
		}
	}
	return names
}

func gapIDs(readiness []CrewReadiness, kind ReadinessGapKind) map[int64]bool {
	ids := map[int64]bool{}
	for _, crew := range readiness {
		for _, gap := range crew.Gaps {
			if gap.Kind == kind {
				ids[gap.ID] = true
			}
		}
	}
	return ids
}

func countBlockingDrawings(readiness []CrewReadiness, due []int64) int {
	blocking := gapIDs(readiness, GapDrawing)
	count := 0
	for _, id := range due {
		if blocking[id] {
			count++
		}
	}
	return count
}

func countBlockingWarnings(readiness []CrewReadiness, orders []MaterialOrder) int {
	blocking := gapIDs(readiness, GapMaterial)
	count := 0
	for _, order := range orders {
		if blocking[order.ID] && len(order.Warnings) > 0 {
			count++
		}
	}
	return count
}
