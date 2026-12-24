package domain

import (
	"slices"
	"testing"
)

func TestCrewPaySharesFollowTheWorkOrder(t *testing.T) {
	entry := func(amount int64) CrewPayShare { return CrewPayShare{At: CrewPayAtEntry, Amount: amount} }
	finish := func(amount int64) CrewPayShare { return CrewPayShare{At: CrewPayAtFinish, Amount: amount} }
	installments := WorkOrderPaymentInstallments
	cases := map[string]struct {
		payment      WorkOrderPayment
		note         string
		stages       []WorkOrderStage
		agreed, left int64
		want         []CrewPayShare
		unread       bool
	}{
		"on finish":                        {payment: WorkOrderPaymentOnFinish, agreed: 90_000, left: 90_000, want: []CrewPayShare{finish(90_000)}},
		"no terms":                         {agreed: 90_000, left: 40_000, want: []CrewPayShare{finish(40_000)}},
		"nothing left":                     {payment: installments, note: "看情況", agreed: 90_000},
		"three tenths at entry":            {payment: installments, note: "進場 3 成、完工 7 成", agreed: 90_000, left: 90_000, want: []CrewPayShare{entry(27_000), finish(63_000)}},
		"percentages in full width":        {payment: installments, note: "開工付３０％，完工後付７０％。", agreed: 90_000, left: 90_000, want: []CrewPayShare{entry(27_000), finish(63_000)}},
		"chinese digits":                   {payment: installments, note: "進場先付三成 做完給七成", agreed: 90_000, left: 90_000, want: []CrewPayShare{entry(27_000), finish(63_000)}},
		"entry share partly paid":          {payment: installments, note: "進場3成、完工7成", agreed: 90_000, left: 70_000, want: []CrewPayShare{entry(7_000), finish(63_000)}},
		"entry share paid":                 {payment: installments, note: "進場3成、完工7成", agreed: 90_000, left: 50_000, want: []CrewPayShare{finish(50_000)}},
		"everything at entry":              {payment: installments, note: "進場 100%", agreed: 90_000, left: 90_000, want: []CrewPayShare{entry(90_000)}},
		"a share waits for acceptance":     {payment: installments, note: "完工 9 成、驗收後 1 成", agreed: 90_000, left: 90_000, want: []CrewPayShare{finish(90_000)}, unread: true},
		"shares that do not add up to all": {payment: installments, note: "進場 3 成、完工 6 成", agreed: 90_000, left: 90_000, want: []CrewPayShare{finish(90_000)}, unread: true},
		"free text":                        {payment: installments, note: "看進度付", agreed: 90_000, left: 90_000, want: []CrewPayShare{finish(90_000)}, unread: true},
		"stages win over the note": {payment: installments, note: "尾款匯款", stages: []WorkOrderStage{{CrewPayAtEntry, 30}, {CrewPayAtFinish, 60}, {CrewPayAtAcceptance, 10}}, agreed: 90_000, left: 90_000,
			want: []CrewPayShare{entry(27_000), finish(63_000)}},
		"a note without a number is unread": {payment: installments, note: "", agreed: 90_000, left: 90_000, want: []CrewPayShare{finish(90_000)}, unread: true},
	}
	for name, c := range cases {
		t.Run(name, func(t *testing.T) {
			got, understood := WorkOrderTerms{Payment: c.payment, PaymentNote: c.note, PayStages: c.stages}.CrewPayShares(c.agreed, c.left)
			if !slices.Equal(got, c.want) || understood == c.unread {
				t.Errorf("shares = %+v, understood %v, want %+v", got, understood, c.want)
			}
		})
	}
}
