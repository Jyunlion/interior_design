package domain

import (
	"slices"
	"testing"
)

func order(series int, total int64, confirmed bool, payment WorkOrderPayment, stages ...WorkOrderStage) WorkOrderState {
	return WorkOrderState{Series: series, Total: total, Confirmed: confirmed, Payment: payment, PayStages: stages}
}

func TestAgreedPaySplitAddsUpToTheAgreedPay(t *testing.T) {
	entry := func(percent int64) WorkOrderStage { return WorkOrderStage{At: CrewPayAtEntry, Percent: percent} }
	finish := func(percent int64) WorkOrderStage { return WorkOrderStage{At: CrewPayAtFinish, Percent: percent} }
	acceptance := func(percent int64) WorkOrderStage {
		return WorkOrderStage{At: CrewPayAtAcceptance, Percent: percent}
	}
	stage := func(at CrewPayMoment, percent, amount int64) CrewPayStage {
		return CrewPayStage{At: at, Percent: percent, Amount: amount}
	}
	const parts, whole, unset = WorkOrderPaymentInstallments, WorkOrderPaymentOnFinish, WorkOrderPaymentUnset
	cases := map[string]struct {
		orders  []WorkOrderState
		want    []CrewPayStage
		unknown bool
	}{
		"no work order":            {},
		"how to pay is not said":   {orders: []WorkOrderState{order(0, 65_000, true, unset)}},
		"all at once when done":    {orders: []WorkOrderState{order(0, 65_000, true, whole)}, want: []CrewPayStage{stage(CrewPayAtFinish, 100, 65_000)}},
		"old free text":            {orders: []WorkOrderState{order(0, 65_000, true, parts)}, unknown: true},
		"free text not signed yet": {orders: []WorkOrderState{order(0, 65_000, false, parts)}, unknown: true},
		"stages not signed yet":    {orders: []WorkOrderState{order(0, 65_000, false, parts, entry(30), finish(70))}, unknown: true},
		"two stages":               {orders: []WorkOrderState{order(0, 65_000, true, parts, entry(30), finish(70))}, want: []CrewPayStage{stage(CrewPayAtEntry, 30, 19_500), stage(CrewPayAtFinish, 70, 45_500)}},
		"odd dollars land in later stages": {orders: []WorkOrderState{order(0, 100, true, parts, entry(33), finish(33), acceptance(34))},
			want: []CrewPayStage{stage(CrewPayAtEntry, 33, 33), stage(CrewPayAtFinish, 33, 33), stage(CrewPayAtAcceptance, 34, 34)}},
		"half dollars do not add a dollar": {orders: []WorkOrderState{order(0, 65_001, true, parts, entry(50), finish(50))},
			want: []CrewPayStage{stage(CrewPayAtEntry, 50, 32_501), stage(CrewPayAtFinish, 50, 32_500)}},
		"a stage worth nothing is left out": {orders: []WorkOrderState{order(0, 3, true, parts, entry(10), finish(90))}, want: []CrewPayStage{stage(CrewPayAtFinish, 90, 3)}},
		"the signed version counts until the new one is signed": {orders: []WorkOrderState{order(0, 65_000, true, parts, entry(30), finish(70)), order(0, 80_000, false, whole)},
			want: []CrewPayStage{stage(CrewPayAtEntry, 30, 19_500), stage(CrewPayAtFinish, 70, 45_500)}},
		"the newest signed version wins": {orders: []WorkOrderState{order(0, 65_000, true, parts), order(0, 60_000, true, parts, entry(50), finish(50))},
			want: []CrewPayStage{stage(CrewPayAtEntry, 50, 30_000), stage(CrewPayAtFinish, 50, 30_000)}},
		"an addition follows the first order": {orders: []WorkOrderState{order(0, 65_001, true, parts, entry(30), finish(70)), order(1, 3_333, true, unset)},
			want: []CrewPayStage{stage(CrewPayAtEntry, 30, 20_500), stage(CrewPayAtFinish, 70, 47_834)}},
		"an addition with its own split": {orders: []WorkOrderState{order(0, 65_000, true, parts, entry(30), finish(70)), order(1, 5_000, true, whole)},
			want: []CrewPayStage{stage(CrewPayAtEntry, 0, 19_500), stage(CrewPayAtFinish, 0, 50_500)}},
		"an unsigned addition does not count": {orders: []WorkOrderState{order(0, 65_000, true, parts, entry(30), finish(70)), order(1, 5_000, false, parts)},
			want: []CrewPayStage{stage(CrewPayAtEntry, 30, 19_500), stage(CrewPayAtFinish, 70, 45_500)}},
		"an addition in words":               {orders: []WorkOrderState{order(0, 65_000, true, whole), order(1, 5_000, true, parts)}, unknown: true},
		"an addition to an order without it": {orders: []WorkOrderState{order(0, 65_000, true, unset), order(1, 5_000, true, whole)}},
		"a deduction": {orders: []WorkOrderState{order(0, 65_000, true, parts, entry(30), finish(70)), order(1, -5_000, true, unset)},
			want: []CrewPayStage{stage(CrewPayAtEntry, 30, 18_000), stage(CrewPayAtFinish, 70, 42_000)}},
		"a deduction bigger than the last stage": {orders: []WorkOrderState{order(0, 100_000, true, parts, entry(90), finish(10)), order(1, -50_000, true, whole)},
			want: []CrewPayStage{stage(CrewPayAtEntry, 0, 50_000)}},
		"a deduction bigger than the first stage": {orders: []WorkOrderState{order(0, 100_000, true, parts, entry(30), finish(70)), order(1, -50_000, true, parts, entry(100))},
			want: []CrewPayStage{stage(CrewPayAtFinish, 0, 50_000)}},
	}
	for name, c := range cases {
		t.Run(name, func(t *testing.T) {
			got := AgreedPaySplit(c.orders)
			if !slices.Equal(got.Stages, c.want) || got.Unknown != c.unknown {
				t.Fatalf("split = %+v, want %+v in words %v", got, c.want, c.unknown)
			}
		})
	}
}

func TestAgreedPaySplitNeverLosesADollar(t *testing.T) {
	stages := []WorkOrderStage{{CrewPayAtEntry, 33}, {CrewPayAtFinish, 56}, {CrewPayAtAcceptance, 11}}
	for total := int64(1); total <= 2_000; total++ {
		orders := []WorkOrderState{order(0, total, true, WorkOrderPaymentInstallments, stages...), order(1, total/3, true, WorkOrderPaymentUnset), order(2, -total/7, true, WorkOrderPaymentOnFinish)}
		agreed, _ := AgreedWorkOrderPay(orders)
		split := AgreedPaySplit(orders).Stages
		if sum := CrewPayDueBy(split, CrewPayAtAcceptance); sum != agreed {
			t.Fatalf("total %d: stages %+v add up to %d, want %d", total, split, sum, agreed)
		}
		if slices.ContainsFunc(split, func(stage CrewPayStage) bool { return stage.Amount <= 0 }) {
			t.Fatalf("total %d: stages %+v", total, split)
		}
	}
}

func TestCrewPayDueByCountsOnlyReachedStages(t *testing.T) {
	stages := []CrewPayStage{{CrewPayAtEntry, 30, 30}, {CrewPayAtFinish, 60, 60}, {CrewPayAtAcceptance, 10, 10}}
	for moment, want := range map[CrewPayMoment]int64{"": 0, CrewPayAtEntry: 30, CrewPayAtFinish: 90, CrewPayAtAcceptance: 100} {
		if got := CrewPayDueBy(stages, moment); got != want {
			t.Errorf("due by %q = %d, want %d", moment, got, want)
		}
	}
}

func TestValidWorkOrderStages(t *testing.T) {
	cases := map[string]struct {
		stages []WorkOrderStage
		want   bool
	}{
		"adds up":       {[]WorkOrderStage{{CrewPayAtEntry, 30}, {CrewPayAtAcceptance, 70}}, true},
		"one stage":     {[]WorkOrderStage{{CrewPayAtFinish, 100}}, true},
		"short":         {[]WorkOrderStage{{CrewPayAtEntry, 30}, {CrewPayAtFinish, 60}}, false},
		"over":          {[]WorkOrderStage{{CrewPayAtEntry, 50}, {CrewPayAtFinish, 60}}, false},
		"zero":          {[]WorkOrderStage{{CrewPayAtEntry, 0}, {CrewPayAtFinish, 100}}, false},
		"negative":      {[]WorkOrderStage{{CrewPayAtEntry, -10}, {CrewPayAtFinish, 110}}, false},
		"twice":         {[]WorkOrderStage{{CrewPayAtEntry, 50}, {CrewPayAtEntry, 50}}, false},
		"out of order":  {[]WorkOrderStage{{CrewPayAtFinish, 50}, {CrewPayAtEntry, 50}}, false},
		"unknown":       {[]WorkOrderStage{{"halfway", 100}}, false},
		"nothing given": {nil, false},
	}
	for name, c := range cases {
		if got := ValidWorkOrderStages(c.stages); got != c.want {
			t.Errorf("%s = %v, want %v", name, got, c.want)
		}
	}
}
