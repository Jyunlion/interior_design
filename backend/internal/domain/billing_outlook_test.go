package domain

import (
	"slices"
	"testing"
)

func TestEstimateBillingDays(t *testing.T) {
	estimate := func(on string) BillingEstimate { return BillingEstimate{On: on} }
	guess := func(on string) BillingEstimate { return BillingEstimate{On: on, Guessed: true} }
	plan := []PlannedInstallment{
		{Trigger: BillingTriggerQuoteConfirmed},
		{Trigger: BillingTriggerTradeStart, ScheduledOn: "2026-12-31"},
		{Trigger: BillingTriggerTradeDone},
		{},
		{Trigger: BillingTriggerAccepted},
	}
	tests := []struct {
		name            string
		plan            []PlannedInstallment
		startOn, finish string
		want            []BillingEstimate
	}{
		{"schedule first, then acceptance on the finish day, the rest spread evenly", plan, "2026-12-01", "2027-01-30",
			[]BillingEstimate{guess("2026-12-01"), estimate("2026-12-31"), guess("2026-12-31"), estimate("2027-01-15"), estimate("2027-01-30")}},
		{"only scheduled trades without planned dates", plan, "", "2027-01-30",
			[]BillingEstimate{{}, estimate("2026-12-31"), {}, {}, {}}},
		{"acceptance never comes before the last scheduled work",
			[]PlannedInstallment{{Trigger: BillingTriggerTradeDone, ScheduledOn: "2027-02-10"}, {Trigger: BillingTriggerAccepted}}, "2026-12-01", "2027-01-30",
			[]BillingEstimate{estimate("2027-02-10"), estimate("2027-02-10")}},
		{"nothing planned", nil, "2026-12-01", "2027-01-30", []BillingEstimate{}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := EstimateBillingDays(tt.plan, tt.startOn, tt.finish); !slices.Equal(got, tt.want) {
				t.Fatalf("got %+v\nwant %+v", got, tt.want)
			}
		})
	}
}
