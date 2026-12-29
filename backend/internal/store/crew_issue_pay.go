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
}

const crewIssuePayOffer = `CASE WHEN o.status = '` + string(ChangeOrderApproved) + `' AND a.day_rate IS NULL
		AND NOT EXISTS (SELECT 1 FROM crew_work_orders w WHERE w.crew_assignment_id = a.id)
		AND COALESCE(a.agreed_pay_set_at <= o.decided_at, TRUE) THEN a.agreed_pay END,
	(SELECT COALESCE(SUM(ROUND(li.quantity_milli * li.unit_cost / 1000.0)), 0)::BIGINT FROM line_items li
		WHERE li.owner_kind = 'change_order' AND li.owner_id = o.id AND TRIM(li.trade) = TRIM(a.trade))`

func crewIssuePayOfferOf(agreedPay sql.NullInt64, added int64) *CrewIssuePayOffer {
	if !agreedPay.Valid {
		return nil
	}
	return &CrewIssuePayOffer{AgreedPay: agreedPay.Int64, Added: added}
}

func (issue CrewIssue) ExtraPay(assignment CrewAssignment) CrewIssuePay {
	switch {
	case issue.ChangeOrderStatus != ChangeOrderApproved:
		return ""
	case assignment.DayRate != nil:
		return CrewIssuePayByDay
	case len(assignment.WorkOrders) > 0 && issue.ChangeOrderID != nil:
		return assignment.workOrderExtraPay(*issue.ChangeOrderID)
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
