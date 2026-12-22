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
	case issue.payAgreedAfterApproval(assignment):
		return CrewIssuePayAgreed
	default:
		return CrewIssuePayOpen
	}
}

func (issue CrewIssue) payAgreedAfterApproval(assignment CrewAssignment) bool {
	ack := assignment.PayAck
	return assignment.AgreedPay != nil && ack != nil && !ack.PerDay && ack.Amount == *assignment.AgreedPay &&
		issue.changeOrderDecidedAt != nil && ack.At.After(*issue.changeOrderDecidedAt)
}
