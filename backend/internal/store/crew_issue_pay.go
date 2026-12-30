package store

import "database/sql"

type CrewIssuePay string

const (
	CrewIssuePayOpen   CrewIssuePay = "open"
	CrewIssuePayAgreed CrewIssuePay = "agreed"
	CrewIssuePayByDay  CrewIssuePay = "by_day"
)

type CrewIssuePayOffer struct {
	AgreedPay int64 `json:"agreedPay"`
	Added     int64 `json:"added"`
	Included  int64 `json:"included,omitempty"`
}

const crewIssueOrderCost = `(SELECT COALESCE(SUM(ROUND(li.quantity_milli * li.unit_cost / 1000.0)), 0)::BIGINT FROM line_items li
		WHERE li.owner_kind = 'change_order' AND li.owner_id = o.id AND TRIM(li.trade) = TRIM(a.trade))`

const crewIssuePayColumns = `CASE WHEN a.day_rate IS NULL AND NOT EXISTS (SELECT 1 FROM crew_work_orders w WHERE w.crew_assignment_id = a.id) THEN a.agreed_pay END,
	COALESCE(a.agreed_pay_set_at <= o.decided_at, TRUE), ` + crewIssueOrderCost + `, i.extra_in_pay`

type crewIssuePayScan struct {
	agreed        sql.NullInt64
	beforeDecided bool
	cost          int64
	inPay         sql.NullInt64
}

func (scan *crewIssuePayScan) targets() []any {
	return []any{&scan.agreed, &scan.beforeDecided, &scan.cost, &scan.inPay}
}

func (scan crewIssuePayScan) offer(status ChangeOrderStatus) *CrewIssuePayOffer {
	if !scan.agreed.Valid {
		return nil
	}
	offer := &CrewIssuePayOffer{AgreedPay: scan.agreed.Int64, Included: scan.inPay.Int64}
	switch {
	case status == ChangeOrderRejected && offer.Included > 0 && scan.beforeDecided:
		offer.Added = -offer.Included
	case status != ChangeOrderApproved:
		return nil
	case !scan.inPay.Valid && scan.beforeDecided:
		offer.Added = scan.cost
	case offer.Included > 0 && scan.cost > 0 && scan.cost != offer.Included:
		offer.Added = scan.cost - offer.Included
	default:
		return nil
	}
	return offer
}

func (scan crewIssuePayScan) settled() bool {
	return scan.inPay.Valid && (scan.inPay.Int64 == 0 || scan.cost == 0 || scan.cost == scan.inPay.Int64)
}

func (issue CrewIssue) ExtraPay(assignment CrewAssignment) CrewIssuePay {
	switch {
	case issue.ChangeOrderStatus != ChangeOrderApproved:
		return ""
	case assignment.DayRate != nil:
		return CrewIssuePayByDay
	case len(assignment.WorkOrders) > 0 && issue.ChangeOrderID != nil:
		return assignment.workOrderExtraPay(*issue.ChangeOrderID)
	case issue.pay.settled() && assignment.payAgreedByCrew():
		return CrewIssuePayAgreed
	case issue.pay.settled():
		return ""
	case issue.payAgreedAfterApproval(assignment):
		return CrewIssuePayAgreed
	case issue.paySetAfterApproval(assignment):
		return ""
	default:
		return CrewIssuePayOpen
	}
}

func (issue CrewIssue) paySetAfterApproval(assignment CrewAssignment) bool {
	return assignment.AgreedPay != nil && assignment.agreedPaySetAt != nil &&
		issue.changeOrderDecidedAt != nil && assignment.agreedPaySetAt.After(*issue.changeOrderDecidedAt)
}

func (a CrewAssignment) workOrderExtraPay(changeOrderID int64) CrewIssuePay {
	covered, skipped := a.workOrderCovers(changeOrderID)
	switch {
	case covered:
		return CrewIssuePayAgreed
	case skipped:
		return ""
	default:
		return CrewIssuePayOpen
	}
}

func (issue CrewIssue) payAgreedAfterApproval(assignment CrewAssignment) bool {
	ack := assignment.PayAck
	return assignment.AgreedPay != nil && ack != nil && !ack.PerDay && ack.Amount == *assignment.AgreedPay &&
		issue.changeOrderDecidedAt != nil && ack.At.After(*issue.changeOrderDecidedAt)
}
