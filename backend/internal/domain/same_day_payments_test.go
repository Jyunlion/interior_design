package domain

import (
	"maps"
	"testing"
)

func TestReachedTogether(t *testing.T) {
	t.Parallel()
	book := NewPayeeBook([]CrewNames{{ID: 1, Name: "阿明", Names: []string{"阿明", "水電阿明"}}})
	pay := func(id int64, payee string, amount int64, dueOn string) UninvoicedPayment {
		return UninvoicedPayment{ExpenseID: id, Payee: payee, Amount: amount, DueOn: dueOn}
	}
	paid := func(id, amount int64) UninvoicedPayment {
		return UninvoicedPayment{ExpenseID: id, Payee: "阿明", Amount: amount, Paid: true}
	}
	const today, later = "2026-12-01", "2026-12-05"
	for name, tc := range map[string]struct {
		payments []UninvoicedPayment
		want     map[int64]PaymentsOfDay
	}{
		"exactly the limit under two names of one person": {
			[]UninvoicedPayment{pay(1, "阿明", 12000, later), pay(2, "水電阿明", 8000, later)},
			map[int64]PaymentsOfDay{1: {later, 2, 20000}, 2: {later, 2, 20000}},
		},
		"one dollar under the limit": {[]UninvoicedPayment{pay(1, "阿明", 12000, later), pay(2, "阿明", 7999, later)}, nil},
		"another day":                {[]UninvoicedPayment{pay(1, "阿明", 12000, later), pay(2, "阿明", 12000, "2026-12-06")}, nil},
		"another person":             {[]UninvoicedPayment{pay(1, "阿明", 12000, later), pay(2, "阿華", 12000, later)}, nil},
		"overdue ones are all paid today": {
			[]UninvoicedPayment{pay(1, "阿明", 12000, "2026-11-20"), pay(2, "阿明", 9000, today)},
			map[int64]PaymentsOfDay{1: {today, 2, 21000}, 2: {today, 2, 21000}},
		},
		"no pay date is not a shared pay date": {[]UninvoicedPayment{pay(1, "阿明", 12000, ""), pay(2, "阿明", 12000, "")}, nil},
		"no pay date after one was paid today": {
			[]UninvoicedPayment{paid(1, 12000), pay(2, "阿明", 9000, ""), pay(3, "阿明", 9000, later)},
			map[int64]PaymentsOfDay{2: {today, 2, 21000}},
		},
		"one that reaches the limit alone has its own reminder": {[]UninvoicedPayment{pay(1, "阿明", 30000, later), pay(2, "阿明", 5000, later)}, nil},
	} {
		if got := ReachedTogether(tc.payments, book, today); !maps.Equal(got, tc.want) {
			t.Errorf("%s: got %+v, want %+v", name, got, tc.want)
		}
	}
}
