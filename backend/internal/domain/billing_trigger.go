package domain

import "time"

type BillingTriggerKind string

const (
	BillingTriggerNone      BillingTriggerKind = ""
	BillingTriggerTradeDone BillingTriggerKind = "trade_done"
	BillingTriggerAccepted  BillingTriggerKind = "accepted"
)

func (k BillingTriggerKind) Valid() bool {
	return k == BillingTriggerNone || k == BillingTriggerTradeDone || k == BillingTriggerAccepted
}

type TradeProgress struct {
	Assignments int
	Done        int
	LastDoneAt  *time.Time
}

func (p TradeProgress) Finished() bool {
	return p.Assignments > 0 && p.Done == p.Assignments && p.LastDoneAt != nil
}

func BillingTriggerMetOn(kind BillingTriggerKind, acceptedAt *time.Time, trade TradeProgress) (string, bool) {
	var metAt *time.Time
	switch kind {
	case BillingTriggerAccepted:
		metAt = acceptedAt
	case BillingTriggerTradeDone:
		if trade.Finished() {
			metAt = trade.LastDoneAt
		}
	}
	if metAt == nil {
		return "", false
	}
	return metAt.In(Taipei).Format(time.DateOnly), true
}
