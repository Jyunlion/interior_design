package domain

import (
	"math/rand"
	"slices"
	"testing"
)

func gapInstallment(id int64, name string, amount, percent int64, billOn, receiveOn string) GapInstallment {
	return GapInstallment{ID: id, Terms: InstallmentTerms{Name: name, Amount: amount, PercentMilli: percent * MilliPercent}, BillOn: billOn, ReceiveOn: receiveOn, Receives: amount, Open: true}
}

func fourPartPlan() CashGapPlan {
	plan := CashGapPlan{
		Today: "2027-01-01", Scheduled: true,
		Installments: []GapInstallment{
			gapInstallment(1, "簽約", 200_000, 20, "2027-01-25", "2027-02-01"),
			gapInstallment(2, "水電完成", 300_000, 30, "2027-02-20", "2027-02-27"),
			gapInstallment(3, "木作完成", 400_000, 40, "2027-03-30", "2027-04-06"),
			gapInstallment(4, "驗收尾款", 100_000, 10, "2027-04-20", "2027-04-27"),
		},
		Payments: []CashMove{{"2027-02-20", -350_000}, {"2027-03-30", -100_000}},
		Trades:   []GapTrade{{"水電", "2027-02-02", "2027-02-20"}, {"木作", "2027-03-02", "2027-03-30"}},
	}
	plan.Installments[1].Waits, plan.Installments[1].WaitsFor = BillingTriggerTradeDone, "水電"
	plan.Installments[2].Waits, plan.Installments[2].WaitsFor = BillingTriggerTradeDone, "木作"
	plan.Installments[3].Waits = BillingTriggerAccepted
	return plan
}

func TestLowestPointNamesTheInstallmentItComesBefore(t *testing.T) {
	low := fourPartPlan().Lowest()
	if low.On != "2027-02-20" || low.Amount != -150_000 || low.Before == nil || *low.Before != (NextInstallment{Number: 2, Name: "水電完成", On: "2027-02-27"}) {
		t.Fatalf("lowest = %+v before %+v", low, low.Before)
	}

	sameDay := CashGapPlan{Today: "2027-01-01", Opening: 5, Payments: []CashMove{{"2027-02-01", -200_000}}, Installments: fourPartPlan().Installments[:1]}
	if low := sameDay.Lowest(); low.On != "2027-01-01" || low.Amount != 5 {
		t.Fatalf("money in and out on the same day: %+v", low)
	}
	if suggestions := sameDay.Suggestions(); len(suggestions) != 0 {
		t.Fatalf("nothing is short, yet suggested %+v", suggestions)
	}

	last := CashGapPlan{Today: "2027-01-01", Payments: []CashMove{{"2027-02-02", -300_000}}, Installments: fourPartPlan().Installments[:1]}
	if low := last.Lowest(); low.Amount != -100_000 || low.Before != nil {
		t.Fatalf("after the last installment: %+v", low)
	}
}

func TestSuggestsBillingAtTheStartOfTheSameTrade(t *testing.T) {
	plan := fourPartPlan()
	suggestions := plan.Suggestions()
	if len(suggestions) != 2 {
		t.Fatalf("suggestions = %+v", suggestions)
	}
	earlier := suggestions[0].Changes
	if len(earlier) != 1 || earlier[0].ID != 2 || earlier[0].Number != 2 ||
		earlier[0].After != (InstallmentTerms{Name: "水電進場", Amount: 300_000, PercentMilli: 30_000, Kind: BillingTriggerTradeStart, Trade: "水電"}) {
		t.Fatalf("earlier = %+v", earlier)
	}
	if suggestions[0].Lowest.Amount != 0 {
		t.Fatalf("lowest after = %+v", suggestions[0].Lowest)
	}
	shifted := suggestions[1].Changes
	if len(shifted) != 2 || shifted[0].ID != 1 || shifted[0].After.Amount != 350_000 || shifted[0].After.PercentMilli != 35_000 || shifted[1].After.Amount != 150_000 || shifted[1].After.PercentMilli != 15_000 {
		t.Fatalf("shifted = %+v", shifted)
	}

	plan.Scheduled = false
	if after := plan.Suggestions()[0].Changes[0].After; after.Name != "水電進場" || after.Kind != BillingTriggerNone || after.Trade != "" {
		t.Fatalf("before a schedule exists only the name can say it: %+v", after)
	}
}

func TestSeveralInstallmentsMoveTogetherWhenOneIsNotEnough(t *testing.T) {
	plan := fourPartPlan()
	plan.Payments[1].Amount = -300_000
	suggestion := plan.Suggestions()[0]
	names := []string{}
	for _, change := range suggestion.Changes {
		names = append(names, change.After.Name)
	}
	if !slices.Equal(names, []string{"水電進場", "木作進場"}) || suggestion.Lowest.Amount != 0 {
		t.Fatalf("suggestion = %+v", suggestion)
	}
}

func TestSuggestionsLeaveBilledAndRetentionAlone(t *testing.T) {
	plan := fourPartPlan()
	plan.Billing = true
	for _, suggestion := range plan.Suggestions() {
		for _, change := range suggestion.Changes {
			if change.Before.Amount != change.After.Amount {
				t.Fatalf("amounts moved after billing started: %+v", suggestion)
			}
		}
	}
	plan.Installments[1].Open = false
	if suggestions := plan.Suggestions(); len(suggestions) != 0 {
		t.Fatalf("suggested %+v while the installment is closed", suggestions)
	}
}

func TestInstallmentWithoutATradeIsBilledWhenALaterTradeStarts(t *testing.T) {
	plan := fourPartPlan()
	plan.Installments[1].Terms.Name, plan.Installments[1].Waits, plan.Installments[1].WaitsFor = "完成 1/3", BillingTriggerNone, ""
	if after := plan.Suggestions()[0].Changes[0].After; after.Name != "水電進場" || after.Trade != "水電" {
		t.Fatalf("after = %+v", after)
	}
	plan.Installments[1].Terms.Name = "第二期款"
	if after := plan.Suggestions()[0].Changes[0].After; after.Name != "第二期款" || after.Trade != "水電" {
		t.Fatalf("a name that says no moment stays: %+v", after)
	}
}

func TestEverySuggestionRaisesTheLowestPointAndKeepsTheTotal(t *testing.T) {
	random := rand.New(rand.NewSource(701)) //nolint:gosec
	suggested := 0
	for range 3000 {
		plan := fourPartPlan()
		plan.Billing, plan.Scheduled = random.Intn(3) == 0, random.Intn(3) > 0
		plan.Opening = random.Int63n(200_000) - 50_000
		plan.Installments[random.Intn(4)].Open = random.Intn(2) == 0
		for i := range plan.Payments {
			plan.Payments[i].Amount = -random.Int63n(700_000)
		}
		if random.Intn(2) == 0 {
			plan.Installments[random.Intn(4)].Terms.PercentMilli = 0
		}
		low := plan.Lowest()
		for _, suggestion := range plan.Suggestions() {
			suggested++
			if suggestion.Lowest.Amount <= low.Amount || low.Amount >= 0 {
				t.Fatalf("low %+v, suggestion %+v", low, suggestion)
			}
			var before, after int64
			for _, change := range suggestion.Changes {
				before, after = before+change.Before.Amount, after+change.After.Amount
				index := slices.IndexFunc(plan.Installments, func(i GapInstallment) bool { return i.ID == change.ID })
				if !plan.Installments[index].Open || change.After.Amount <= 0 {
					t.Fatalf("changed %+v", change)
				}
			}
			if before != after {
				t.Fatalf("the total moved from %d to %d", before, after)
			}
		}
	}
	if suggested < 500 {
		t.Fatalf("only %d suggestions were tried", suggested)
	}
}
