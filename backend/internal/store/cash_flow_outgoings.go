package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"strings"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

type UndatedReason string

const (
	UndatedNotScheduled UndatedReason = "not_scheduled"
	UndatedVisitsOver   UndatedReason = "visits_over"
	UndatedNoArrival    UndatedReason = "no_arrival_day"
)

type UndatedOutgoing struct {
	CaseID   int64         `json:"caseId"`
	CaseName string        `json:"caseName"`
	Trade    string        `json:"trade"`
	Amount   int64         `json:"amount"`
	Reason   UndatedReason `json:"reason"`
}

type MissingCost struct {
	CaseID        int64  `json:"caseId"`
	CaseName      string `json:"caseName"`
	Trade         string `json:"trade"`
	MaterialsOnly bool   `json:"materialsOnly"`
}

type payVisit struct {
	caseID      int64
	trade       string
	crewName    string
	entersOn    string
	leavesOn    string
	workingDays int
	doneOn      string
	terms       domain.WorkOrderTerms
	split       domain.CrewPaySplit
	claimDueOn  string
	calledOff   bool
	acceptance  expectedAcceptance
}

type expectedAcceptance struct {
	acceptedOn string
	finishOn   string
	lastWorkOn string
}

func (v payVisit) sharesLeft(crew domain.CrewOutgoing) (shares []domain.CrewPayShare, understood bool) {
	if domain.CrewPayDueBy(v.split.Stages, domain.CrewPayAtAcceptance) == crew.Agreed {
		return v.split.SharesAfter(crew.Agreed - crew.AgreedLeft), true
	}
	return v.terms.CrewPayShares(crew.Agreed, crew.AgreedLeft)
}

func (v payVisit) paidOn(at domain.CrewPayMoment, today string) string {
	switch at {
	case domain.CrewPayAtEntry:
		return v.entersOn
	case domain.CrewPayAtAcceptance:
		return domain.ExpectedAcceptanceOn(v.acceptance.acceptedOn, v.acceptance.finishOn, v.acceptance.lastWorkOn, today)
	default:
		return v.finishedOn()
	}
}

func (v payVisit) finishedOn() string {
	if v.doneOn != "" {
		return v.doneOn
	}
	return v.leavesOn
}

func (v payVisit) label() string {
	if v.crewName == "" {
		return v.trade
	}
	return v.trade + "・" + v.crewName
}

type caseTrade struct {
	caseID int64
	trade  string
}

type orderArrivals map[caseTrade][]string

func (s *Store) cashFlowOutgoings(ctx context.Context, _ time.Time, window cashFlowWindow, flow *CashFlow) ([]CashFlowItem, error) {
	var costs []caseCosts
	var visits map[int64]payVisit
	var arrivals orderArrivals
	err := s.concurrentlyUpTo(ctx, maxFollowUpReadsAtOnce,
		readInto(&costs, func(ctx context.Context) ([]caseCosts, error) {
			return s.listCaseCosts(ctx, `NOT c.is_sample AND c.archived_at IS NULL`)
		}),
		readInto(&visits, func(ctx context.Context) (map[int64]payVisit, error) { return s.listPayVisits(ctx, everyRealCase) }),
		readInto(&arrivals, func(ctx context.Context) (orderArrivals, error) { return s.listOpenOrderArrivals(ctx, everyRealCase) }))
	if err != nil {
		return nil, err
	}
	items := []CashFlowItem{}
	for _, c := range costs {
		for _, outgoing := range domain.CaseOutgoingsOf(c.input) {
			items = append(items, tradePayments{
				window: window, caseID: c.caseID, caseName: c.Name, outgoing: outgoing, visits: visits,
				arrivals: arrivals[caseTrade{c.caseID, domain.TradeKey(outgoing.Trade)}],
			}.items(flow)...)
		}
	}
	return items, nil
}

type tradePayments struct {
	window   cashFlowWindow
	caseID   int64
	caseName string
	outgoing domain.TradeOutgoing
	visits   map[int64]payVisit
	arrivals []string
}

func (t tradePayments) items(flow *CashFlow) []CashFlowItem {
	t.reportMissing(flow)
	return append(t.agreedItems(), t.notAgreedItems(flow)...)
}

func (t tradePayments) agreedItems() []CashFlowItem {
	items := []CashFlowItem{}
	for _, crew := range t.outgoing.Crews {
		visit := t.visits[crew.AssignmentID]
		items = append(items, t.itemsOn(visit.claimDueOn, CashFlowItem{Kind: CashFlowCrewClaim, Label: visit.label(), Amount: crew.Claimed})...)
		shares, understood := visit.sharesLeft(crew)
		for _, share := range shares {
			item := CashFlowItem{Kind: CashFlowCrewAgreed, Label: visit.label(), Amount: share.Amount, PayAt: share.At}
			if !understood {
				item.PaymentNote = visit.terms.PaymentNote
			}
			items = append(items, t.itemsOn(visit.paidOn(share.At, dateString(t.window.today)), item)...)
		}
	}
	return items
}

func (t tradePayments) notAgreedItems(flow *CashFlow) []CashFlowItem {
	if t.outgoing.NotAgreed <= 0 {
		return nil
	}
	ahead, weights := t.visitsStillToAgree()
	items := []CashFlowItem{}
	switch {
	case len(ahead) > 0:
		for i, amount := range domain.SplitByWeights(t.outgoing.NotAgreed, weights) {
			items = append(items, t.itemsOn(ahead[i].leavesOn, CashFlowItem{Kind: CashFlowCrew, Label: ahead[i].label(), Amount: amount})...)
		}
	case len(t.arrivals) > 0:
		evenly := make([]int64, len(t.arrivals))
		for i := range evenly {
			evenly[i] = 1
		}
		for i, amount := range domain.SplitByWeights(t.outgoing.NotAgreed, evenly) {
			if t.arrivals[i] == "" {
				t.reportUndated(flow, amount, UndatedNoArrival)
				continue
			}
			items = append(items, t.itemsOn(t.arrivals[i], CashFlowItem{Kind: CashFlowMaterial, Label: t.outgoing.Trade + "材料", Amount: amount})...)
		}
	case len(t.outgoing.Crews) > 0:
		t.reportUndated(flow, t.outgoing.NotAgreed, UndatedVisitsOver)
	default:
		t.reportUndated(flow, t.outgoing.NotAgreed, UndatedNotScheduled)
	}
	return items
}

func (t tradePayments) visitsStillToAgree() (ahead []payVisit, workingDays []int64) {
	for _, crew := range t.outgoing.Crews {
		visit, found := t.visits[crew.AssignmentID]
		if !found || !crew.StillOpen || visit.leavesOn < dateString(t.window.today) {
			continue
		}
		ahead = append(ahead, visit)
		workingDays = append(workingDays, int64(max(1, visit.workingDays)))
	}
	return ahead, workingDays
}

func (t tradePayments) itemsOn(day string, item CashFlowItem) []CashFlowItem {
	original, err := time.Parse(time.DateOnly, day)
	if err != nil || item.Amount <= 0 {
		return nil
	}
	on := t.window.notBeforeToday(original)
	item.On, item.OriginalOn, item.Direction, item.Estimated = dateString(on), day, CashOut, true
	item.CaseID, item.CaseName = t.caseID, t.caseName
	return []CashFlowItem{item}
}

func (t tradePayments) reportUndated(flow *CashFlow, amount int64, reason UndatedReason) {
	last := len(flow.UndatedOut) - 1
	if last >= 0 && flow.UndatedOut[last].CaseID == t.caseID && flow.UndatedOut[last].Trade == t.outgoing.Trade {
		flow.UndatedOut[last].Amount += amount
		return
	}
	flow.UndatedOut = append(flow.UndatedOut, UndatedOutgoing{CaseID: t.caseID, CaseName: t.caseName, Trade: t.outgoing.Trade, Amount: amount, Reason: reason})
}

func (t tradePayments) reportMissing(flow *CashFlow) {
	if (!t.outgoing.CostUnknown && !t.outgoing.MaterialsMissing) || t.allVisitsBeyondWindow() {
		return
	}
	flow.MissingCosts = append(flow.MissingCosts, MissingCost{CaseID: t.caseID, CaseName: t.caseName, Trade: t.outgoing.Trade, MaterialsOnly: !t.outgoing.CostUnknown})
}

func (t tradePayments) allVisitsBeyondWindow() bool {
	for _, crew := range t.outgoing.Crews {
		if t.visits[crew.AssignmentID].leavesOn <= dateString(t.window.until) {
			return false
		}
	}
	return len(t.outgoing.Crews) > 0
}

const workOrderPayments = `COALESCE((SELECT CAST(json_agg(json_build_object('series', w.series, 'total', w.total, 'confirmed', w.confirmed_at IS NOT NULL,
		'payment', t.terms->'payment', 'payStages', t.terms->'payStages', 'paymentNote', t.terms->'paymentNote') ORDER BY w.confirmed_at IS NOT NULL, w.version) AS TEXT)
	FROM crew_work_orders w CROSS JOIN LATERAL (SELECT CAST(w.terms AS JSON) AS terms) t WHERE w.crew_assignment_id = a.id), '[]')`

type workOrderPayment struct {
	Series    int   `json:"series"`
	Total     int64 `json:"total"`
	Confirmed bool  `json:"confirmed"`
	domain.WorkOrderTerms
}

func (v *payVisit) setWorkOrders(raw string) error {
	var orders []workOrderPayment
	if err := json.Unmarshal([]byte(raw), &orders); err != nil {
		return fmt.Errorf("decode work order payments: %w", err)
	}
	states := make([]domain.WorkOrderState, len(orders))
	for i, order := range orders {
		states[i] = domain.WorkOrderState{Series: order.Series, Total: order.Total, Confirmed: order.Confirmed, Payment: order.Payment, PayStages: order.PayStages}
		if order.Series == 0 {
			v.terms = order.WorkOrderTerms
		}
	}
	v.split = domain.AgreedPaySplit(states)
	return nil
}

func (s *Store) listPayVisits(ctx context.Context, scope caseScope) (map[int64]payVisit, error) {
	visits, lastWorkOn := map[int64]payVisit{}, map[int64]string{}
	filter, args := scope.filter("a.case_id")
	err := eachRow(ctx, s.db, "crew visits to pay",
		`SELECT a.id, a.case_id, a.trade, a.crew_name, a.starts_on, a.ends_on, a.sunday_work, a.done_at, a.called_off_at IS NOT NULL,
		        c.off_weekdays, c.work_on_holidays, c.extra_off_dates, `+crewStopNoticeOffColumn+`, `+workOrderPayments+`,
		        (SELECT MIN(k.created_at) FROM crew_claims k WHERE k.crew_assignment_id = a.id AND k.status = ?), c.accepted_at, c.finish_on
		 FROM crew_assignments a JOIN cases c ON c.id = a.case_id WHERE c.archived_at IS NULL AND `+filter, append([]any{CrewClaimPending}, args...),
		func(row rowScanner) error {
			var id int64
			var visit payVisit
			var startsOn, endsOn, rawOrders string
			var sundayWork bool
			var doneAt, claimedAt, acceptedAt sql.NullString
			var calendar crewCalendarScan
			if err := row.Scan(&id, &visit.caseID, &visit.trade, &visit.crewName, &startsOn, &endsOn, &sundayWork, &doneAt, &visit.calledOff,
				&calendar.offWeekdays, &calendar.workOnHolidays, &calendar.extraOff, &calendar.noticeOff, &rawOrders, &claimedAt, &acceptedAt, &visit.acceptance.finishOn); err != nil {
				return err
			}
			if err := visit.setWorkOrders(rawOrders); err != nil {
				return err
			}
			workCalendar := calendar.workCalendar()
			visit.trade = strings.TrimSpace(visit.trade)
			visit.entersOn = workCalendar.CrewEntersOn(startsOn, endsOn, sundayWork)
			visit.leavesOn = workCalendar.CrewLeavesOn(startsOn, endsOn, sundayWork)
			visit.workingDays = workCalendar.CrewWorkingDaysBetween(startsOn, endsOn, sundayWork)
			visit.doneOn, visit.claimDueOn = daysAfter(doneAt, 0), daysAfter(claimedAt, crewClaimPayDueDays)
			visit.acceptance.acceptedOn = daysAfter(acceptedAt, 0)
			if !visit.calledOff {
				lastWorkOn[visit.caseID] = max(lastWorkOn[visit.caseID], visit.finishedOn())
			}
			visits[id] = visit
			return nil
		})
	for id, visit := range visits {
		visit.acceptance.lastWorkOn = lastWorkOn[visit.caseID]
		visits[id] = visit
	}
	return visits, err
}

func daysAfter(timestamp sql.NullString, days int) string {
	at := parseTime(timestamp)
	if at == nil {
		return ""
	}
	return dateString(taipeiDay(*at).AddDate(0, 0, days))
}

func (s *Store) listOpenOrderArrivals(ctx context.Context, scope caseScope) (orderArrivals, error) {
	arrivals := orderArrivals{}
	filter, args := scope.filter("mo.case_id")
	err := eachRow(ctx, s.db, "open material order arrivals",
		`SELECT mo.case_id, mo.trade, CASE WHEN mo.arrived_on <> '' THEN mo.arrived_on ELSE mo.expected_on END
		 FROM material_orders mo JOIN cases c ON c.id = mo.case_id WHERE c.archived_at IS NULL AND mo.expense_id IS NULL AND `+filter+` ORDER BY mo.id`, args,
		func(row rowScanner) error {
			var key caseTrade
			var arrivesOn string
			if err := row.Scan(&key.caseID, &key.trade, &arrivesOn); err != nil {
				return err
			}
			key.trade = domain.TradeKey(key.trade)
			arrivals[key] = append(arrivals[key], arrivesOn)
			return nil
		})
	return arrivals, err
}
