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
			[]BillingEstimate{guess("2026-11-24"), estimate("2026-12-31"), guess("2026-12-31"), estimate("2027-01-15"), estimate("2027-01-30")}},
		{"scheduled trades and the acceptance do not need a start day", plan, "", "2027-01-30",
			[]BillingEstimate{{}, estimate("2026-12-31"), {}, {}, estimate("2027-01-30")}},
		{"without a finish day acceptance is a guess after the last work", plan, "", "",
			[]BillingEstimate{{}, estimate("2026-12-31"), {}, {}, guess("2027-01-01")}},
		{"acceptance comes the day after work that runs past the finish day",
			[]PlannedInstallment{{Trigger: BillingTriggerTradeDone, ScheduledOn: "2027-02-10"}, {Trigger: BillingTriggerAccepted}}, "2026-12-01", "2027-01-30",
			[]BillingEstimate{estimate("2027-02-10"), estimate("2027-02-11")}},
		{"acceptance follows every trade on site, not only the ones that bill",
			[]PlannedInstallment{{}, {Trigger: BillingTriggerAccepted, LastWorkOn: "2027-02-03"}}, "2026-12-01", "2027-01-30",
			[]BillingEstimate{estimate("2026-12-01"), estimate("2027-02-04")}},
		{"signing comes in time for the money to arrive by the start day, whenever the work ends",
			[]PlannedInstallment{{Trigger: BillingTriggerQuoteConfirmed}, {}}, "2026-12-01", "",
			[]BillingEstimate{guess("2026-11-24"), {}}},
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

func TestInstallmentNameSaysWhichTradeItWaitsFor(t *testing.T) {
	trades := []string{"水電工程", "泥作", "木作", "油漆", "系統櫃", "工程"}
	for _, tt := range []struct {
		name   string
		kind   BillingTriggerKind
		trades []string
	}{
		{"工程款（油漆完工）", BillingTriggerTradeDone, []string{"油漆"}},
		{"工程款（第 3 期・水電泥作完成）", BillingTriggerTradeDone, []string{"水電工程", "泥作"}},
		{"泥水完工", BillingTriggerTradeDone, []string{"泥作"}},
		{"木作進場", BillingTriggerTradeStart, []string{"木作"}},
		{"水電完工木作進場", BillingTriggerNone, []string{"水電工程", "木作"}},
		{"工程款（工程完工）", BillingTriggerNone, []string{}},
		{"工程款（完成 1/3）", BillingTriggerTradeDone, []string{}},
		{"工程款（木作款）", BillingTriggerNone, []string{"木作"}},
	} {
		named := []string{}
		for _, trade := range trades {
			if InstallmentNamesTrade(tt.name, trade) {
				named = append(named, trade)
			}
		}
		if kind := InstallmentNamesTradeMoment(tt.name); kind != tt.kind || !slices.Equal(named, tt.trades) {
			t.Errorf("%s = %q %q, want %q %q", tt.name, kind, named, tt.kind, tt.trades)
		}
	}
}
