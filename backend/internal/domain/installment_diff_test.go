package domain

import (
	"fmt"
	"strings"
	"testing"
)

func describeInstallments(diff *QuoteInstallmentDiff) string {
	if diff == nil {
		return "same"
	}
	var lines []string
	for _, change := range diff.Changed {
		line := fmt.Sprintf("%d%s %d(%d%%) → %d%s %d(%d%%)", change.Before.Number, change.Before.Name, change.Before.Amount, change.Before.Percent,
			change.After.Number, change.After.Name, change.After.Amount, change.After.Percent)
		if change.Moved {
			line += " moved"
		}
		lines = append(lines, line)
	}
	for _, added := range diff.Added {
		lines = append(lines, fmt.Sprintf("+%d%s %d(%d%%)", added.Number, added.Name, added.Amount, added.Percent))
	}
	for _, removed := range diff.Removed {
		lines = append(lines, fmt.Sprintf("-%d%s %d(%d%%)", removed.Number, removed.Name, removed.Amount, removed.Percent))
	}
	if diff.Rescaled > 0 {
		lines = append(lines, fmt.Sprintf("rescaled %d", diff.Rescaled))
	}
	return strings.Join(lines, "; ")
}

func plan(installments ...QuoteInstallment) []QuoteInstallment { return installments }

func period(name string, amount int64) QuoteInstallment {
	return QuoteInstallment{Name: name, Amount: amount}
}

func billed(name string, amount int64) QuoteInstallment {
	return QuoteInstallment{Name: name, Amount: amount, Billed: true}
}

func TestDiffInstallments(t *testing.T) {
	t.Parallel()
	before := plan(period("簽約", 30000), period("木作", 40000), period("完工", 30000))
	for name, tt := range map[string]struct {
		before, after []QuoteInstallment
		want          string
	}{
		"nothing planned":                    {nil, nil, "same"},
		"nothing changed":                    {before, plan(before...), "same"},
		"only the total changed":             {before, plan(period("簽約", 25000), period("木作", 33333), period("完工", 25000)), "rescaled 3"},
		"a dollar moved under one total":     {before, plan(period("簽約", 30001), period("木作", 39999), period("完工", 30000)), "1簽約 30000(30%) → 1簽約 30001(30%); 2木作 40000(40%) → 2木作 39999(40%)"},
		"shares changed with the total":      {before, plan(period("簽約", 40000), period("木作", 80000), period("完工", 80000)), "1簽約 30000(30%) → 1簽約 40000(20%); 3完工 30000(30%) → 3完工 80000(40%); rescaled 1"},
		"kept amount is a smaller share":     {before, plan(period("簽約", 30000), period("木作", 80000), period("完工", 40000)), "1簽約 30000(30%) → 1簽約 30000(20%); 2木作 40000(40%) → 2木作 80000(53%); 3完工 30000(30%) → 3完工 40000(27%)"},
		"renamed in place":                   {before, plan(period("簽約", 30000), period("泥作", 40000), period("完工", 30000)), "2木作 40000(40%) → 2泥作 40000(40%)"},
		"split into two":                     {before, plan(period("簽約", 30000), period("泥作", 20000), period("油漆", 20000), period("完工", 30000)), "+2泥作 20000(20%); +3油漆 20000(20%); -2木作 40000(40%)"},
		"added, the rest keep amounts":       {before, plan(period("簽約", 30000), period("木作", 40000), period("完工", 20000), period("保固", 10000)), "3完工 30000(30%) → 3完工 20000(20%); +4保固 10000(10%)"},
		"removed":                            {before, plan(period("簽約", 30000), period("完工", 70000)), "3完工 30000(30%) → 2完工 70000(70%); -2木作 40000(40%)"},
		"swapped":                            {before, plan(period("木作", 40000), period("簽約", 30000), period("完工", 30000)), "2木作 40000(40%) → 1木作 40000(40%) moved; 1簽約 30000(30%) → 2簽約 30000(30%) moved"},
		"first planned in the new version":   {nil, plan(period("簽約", 100)), "+1簽約 100(100%)"},
		"billed periods keep their amount":   {plan(billed("簽約", 30000), period("木作", 40000), period("完工", 30000)), plan(billed("簽約", 30000), period("木作", 51429), period("完工", 38571)), "rescaled 2"},
		"billed plan gets one more period":   {plan(billed("簽約", 30000), billed("完工", 70000)), plan(billed("簽約", 30000), billed("完工", 70000), period("報價第 2 版追加", 20000)), "+3報價第 2 版追加 20000(17%)"},
		"zero total":                         {before, plan(period("簽約", 0), period("木作", 0), period("完工", 0)), "rescaled 3"},
		"signed change orders are no change": {plan(QuoteInstallment{Name: "簽約", Amount: 50000}, QuoteInstallment{Name: "完工", Amount: 70000, ChangeOrders: 20000}), plan(QuoteInstallment{Name: "簽約", Amount: 50000}, QuoteInstallment{Name: "完工", Amount: 70000, ChangeOrders: 20000}), "same"},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			if got := describeInstallments(DiffInstallments(tt.before, tt.after)); got != tt.want {
				t.Fatalf("diff = %s\nwant   %s", got, tt.want)
			}
		})
	}
}

func TestDiffInstallmentsFollowsAnInstallmentByID(t *testing.T) {
	t.Parallel()
	diff := DiffInstallments(plan(QuoteInstallment{ID: 1, Name: "第 1 期", Amount: 50}, QuoteInstallment{ID: 2, Name: "第 2 期", Amount: 50}),
		plan(QuoteInstallment{ID: 1, Name: "第 1 期", Amount: 50}, QuoteInstallment{ID: 2, Name: "尾款", Amount: 50}))
	if got := describeInstallments(diff); got != "2第 2 期 50(50%) → 2尾款 50(50%)" {
		t.Fatalf("diff = %s", got)
	}
}

func TestDiffInstallmentsListsTimingUntilBilled(t *testing.T) {
	t.Parallel()
	before := QuoteInstallment{Name: "木作", Amount: 100, After: BillingTriggerTradeDone, Trade: "木作"}
	for _, after := range []QuoteInstallment{
		{Name: "木作", Amount: 100, After: BillingTriggerTradeStart, Trade: "木作"},
		{Name: "木作", Amount: 100, After: BillingTriggerTradeDone, Trade: "泥作"},
		{Name: "木作", Amount: 100},
		{Name: "木作", Amount: 100, RetentionMonths: 12},
	} {
		diff := DiffInstallments(plan(before), plan(after))
		if diff == nil || len(diff.Changed) != 1 || diff.Changed[0].Before.Trade != "木作" || diff.Changed[0].After.After != after.After || diff.Changed[0].After.RetentionMonths != after.RetentionMonths {
			t.Errorf("timing %+v: diff = %+v", after, diff)
		}
	}
	if diff := DiffInstallments(plan(before), plan(QuoteInstallment{Name: "木作", Amount: 100, Billed: true})); diff != nil {
		t.Errorf("a billed installment has no timing left to change: %+v", diff)
	}
}
