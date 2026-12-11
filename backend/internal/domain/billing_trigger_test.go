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
		accept *time.Time
		trade  TradeProgress
		want   string
		met    bool
	}{
		{"no trigger", BillingTriggerNone, &accepted, TradeProgress{Assignments: 1, Done: 1, LastDoneAt: &lastDone}, "", false},
		{"accepted uses Taipei date", BillingTriggerAccepted, &accepted, TradeProgress{}, "2026-12-10", true},
		{"not accepted yet", BillingTriggerAccepted, nil, TradeProgress{}, "", false},
		{"every assignment done", BillingTriggerTradeDone, nil, TradeProgress{Assignments: 2, Done: 2, LastDoneAt: &lastDone}, "2026-12-03", true},
		{"one assignment still working", BillingTriggerTradeDone, nil, TradeProgress{Assignments: 2, Done: 1, LastDoneAt: &lastDone}, "", false},
		{"trade no longer scheduled", BillingTriggerTradeDone, nil, TradeProgress{}, "", false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, met := BillingTriggerMetOn(tt.kind, tt.accept, tt.trade)
			if got != tt.want || met != tt.met {
				t.Fatalf("BillingTriggerMetOn = %q/%v, want %q/%v", got, met, tt.want, tt.met)
			}
		})
	}
}
