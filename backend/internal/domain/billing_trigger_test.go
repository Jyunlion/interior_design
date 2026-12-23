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
		{"every assignment confirmed done", BillingTriggerTradeDone, CaseMoments{}, TradeProgress{Assignments: 2, Done: 2, Confirmed: 2, LastDoneAt: &lastDone}, "2026-12-03", true},
		{"one report waits for the designer", BillingTriggerTradeDone, CaseMoments{}, TradeProgress{Assignments: 2, Done: 2, Confirmed: 1, LastDoneAt: &lastDone}, "", false},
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

func TestBillingTriggerForecastOn(t *testing.T) {
	tests := []struct {
		name  string
		kind  BillingTriggerKind
		trade TradeProgress
		want  string
		met   bool
	}{
		{"trade starts before the break", BillingTriggerTradeStart, TradeProgress{Assignments: 1, FirstStart: "2027-01-20"}, "2027-01-20", true},
		{"trade starts on the first break day", BillingTriggerTradeStart, TradeProgress{Assignments: 1, FirstStart: "2027-02-05"}, "", false},
		{"trade scheduled to finish before the break", BillingTriggerTradeDone, TradeProgress{Assignments: 2, Done: 1, LastEnd: "2027-02-04"}, "2027-02-04", true},
		{"trade still working into the break", BillingTriggerTradeDone, TradeProgress{Assignments: 2, LastEnd: "2027-02-10"}, "", false},
		{"trade not scheduled", BillingTriggerTradeDone, TradeProgress{}, "", false},
		{"acceptance has no forecast", BillingTriggerAccepted, TradeProgress{Assignments: 1, LastEnd: "2027-01-01"}, "", false},
		{"quote confirmation has no forecast", BillingTriggerQuoteConfirmed, TradeProgress{}, "", false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, met := BillingTriggerForecastOn(tt.kind, tt.trade, "2027-02-05")
			if got != tt.want || met != tt.met {
				t.Fatalf("BillingTriggerForecastOn = %q/%v, want %q/%v", got, met, tt.want, tt.met)
			}
		})
	}
}
