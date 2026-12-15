package domain

import (
	"testing"
	"time"
)

func TestBillingTriggerMetOn(t *testing.T) {
	accepted := time.Date(2026, 12, 9, 17, 0, 0, 0, time.UTC)
	lastDone := time.Date(2026, 12, 3, 2, 0, 0, 0, time.UTC)
	tests := []struct {
		name   string
		kind   BillingTriggerKind
		moment CaseMoments
		trade  TradeProgress
		want   string
		met    bool
	}{
		{"no trigger", BillingTriggerNone, CaseMoments{AcceptedAt: &accepted}, TradeProgress{Assignments: 1, Done: 1, LastDoneAt: &lastDone}, "", false},
		{"accepted uses Taipei date", BillingTriggerAccepted, CaseMoments{AcceptedAt: &accepted}, TradeProgress{}, "2026-12-10", true},
		{"not accepted yet", BillingTriggerAccepted, CaseMoments{}, TradeProgress{}, "", false},
		{"every assignment done", BillingTriggerTradeDone, CaseMoments{}, TradeProgress{Assignments: 2, Done: 2, LastDoneAt: &lastDone}, "2026-12-03", true},
		{"one assignment still working", BillingTriggerTradeDone, CaseMoments{}, TradeProgress{Assignments: 2, Done: 1, LastDoneAt: &lastDone}, "", false},
		{"trade no longer scheduled", BillingTriggerTradeDone, CaseMoments{}, TradeProgress{}, "", false},
		{"first crew starts today", BillingTriggerTradeStart, CaseMoments{}, TradeProgress{Assignments: 2, FirstStart: "2026-12-11"}, "2026-12-11", true},
		{"first crew started earlier", BillingTriggerTradeStart, CaseMoments{}, TradeProgress{Assignments: 1, FirstStart: "2026-12-01"}, "2026-12-01", true},
		{"first crew starts tomorrow", BillingTriggerTradeStart, CaseMoments{}, TradeProgress{Assignments: 1, FirstStart: "2026-12-12"}, "", false},
		{"quote confirmed uses Taipei date", BillingTriggerQuoteConfirmed, CaseMoments{QuoteConfirmedAt: &accepted}, TradeProgress{}, "2026-12-10", true},
		{"quote not confirmed yet", BillingTriggerQuoteConfirmed, CaseMoments{AcceptedAt: &accepted}, TradeProgress{}, "", false},
		{"start trade no longer scheduled", BillingTriggerTradeStart, CaseMoments{}, TradeProgress{}, "", false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, met := BillingTriggerMetOn(tt.kind, tt.moment, tt.trade, "2026-12-11")
			if got != tt.want || met != tt.met {
				t.Fatalf("BillingTriggerMetOn = %q/%v, want %q/%v", got, met, tt.want, tt.met)
			}
		})
	}
}
