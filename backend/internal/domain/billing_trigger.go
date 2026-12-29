package domain

import "time"

type BillingTriggerKind string

const (
	BillingTriggerNone       BillingTriggerKind = ""
	BillingTriggerTradeDone  BillingTriggerKind = "trade_done"
	BillingTriggerTradeStart BillingTriggerKind = "trade_start"
	BillingTriggerAccepted   BillingTriggerKind = "accepted"

	BillingTriggerQuoteConfirmed  BillingTriggerKind = "quote_confirmed"
	BillingTriggerAgreementSigned BillingTriggerKind = "agreement_signed"
	BillingTriggerSettled         BillingTriggerKind = "settled"
)

func (k BillingTriggerKind) Valid() bool {
	return k == BillingTriggerNone || k.NeedsTrade() || k == BillingTriggerAccepted
}

func (k BillingTriggerKind) NeedsTrade() bool {
	return k == BillingTriggerTradeDone || k == BillingTriggerTradeStart
}

type CaseMoments struct {
	AcceptedAt        *time.Time
	QuoteConfirmedAt  *time.Time
	AgreementSignedAt *time.Time
}

type TradeProgress struct {
	Assignments int
	Done        int
	Confirmed   int
	LastDoneAt  *time.Time
	FirstStart  string
	LastEnd     string
}

func (p TradeProgress) Finished() bool {
	return p.Reported() && p.Confirmed == p.Assignments
}

func (p TradeProgress) Reported() bool {
	return p.Assignments > 0 && p.Done == p.Assignments && p.LastDoneAt != nil
}

func (p TradeProgress) Started(today string) bool {
	return p.Assignments > 0 && p.FirstStart != "" && p.FirstStart <= today
}

func BillingTriggerMetOn(kind BillingTriggerKind, moments CaseMoments, trade TradeProgress, today string) (string, bool) {
	if kind == BillingTriggerTradeStart {
		if trade.Started(today) {
			return trade.FirstStart, true
		}
		return "", false
	}
	var metAt *time.Time
	switch kind {
	case BillingTriggerAccepted:
		metAt = moments.AcceptedAt
	case BillingTriggerQuoteConfirmed:
		metAt = moments.QuoteConfirmedAt
	case BillingTriggerAgreementSigned:
		metAt = moments.AgreementSignedAt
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

func BillingTriggerForecastOn(kind BillingTriggerKind, trade TradeProgress, before string) (string, bool) {
	if trade.Assignments == 0 {
		return "", false
	}
	switch kind {
	case BillingTriggerTradeStart:
		if trade.FirstStart != "" && trade.FirstStart < before {
			return trade.FirstStart, true
		}
	case BillingTriggerTradeDone:
		if trade.LastEnd != "" && trade.LastEnd < before {
			return trade.LastEnd, true
		}
	}
	return "", false
}
