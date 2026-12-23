package store

type CrewIssuePay string

const (
	CrewIssuePayOpen   CrewIssuePay = "open"
	CrewIssuePayAgreed CrewIssuePay = "agreed"
	CrewIssuePayByDay  CrewIssuePay = "by_day"
)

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
	default:
		return CrewIssuePayOpen
	}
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
