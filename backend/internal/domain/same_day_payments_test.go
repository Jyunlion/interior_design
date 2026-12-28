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
			map[int64]PaymentsOfDay{1: {PayOn: later, Count: 2, Total: 20000}, 2: {PayOn: later, Count: 2, Total: 20000}},
		},
		"one dollar under the limit": {[]UninvoicedPayment{pay(1, "阿明", 12000, later), pay(2, "阿明", 7999, later)}, nil},
		"another day":                {[]UninvoicedPayment{pay(1, "阿明", 12000, later), pay(2, "阿明", 12000, "2026-12-06")}, nil},
		"another person":             {[]UninvoicedPayment{pay(1, "阿明", 12000, later), pay(2, "阿華", 12000, later)}, nil},
		"overdue ones are all paid today": {
			[]UninvoicedPayment{pay(1, "阿明", 12000, "2026-11-20"), pay(2, "阿明", 9000, today)},
			map[int64]PaymentsOfDay{1: {PayOn: today, Count: 2, Total: 21000}, 2: {PayOn: today, Count: 2, Total: 21000}},
		},
		"no pay date is not a shared pay date": {[]UninvoicedPayment{pay(1, "阿明", 12000, ""), pay(2, "阿明", 12000, "")}, nil},
		"no pay date after one was paid today": {
			[]UninvoicedPayment{paid(1, 12000), pay(2, "阿明", 9000, ""), pay(3, "阿明", 9000, later)},
			map[int64]PaymentsOfDay{2: {PayOn: today, Count: 2, Total: 21000}},
		},
		"one that reaches the limit alone has its own reminder": {[]UninvoicedPayment{pay(1, "阿明", 30000, later), pay(2, "阿明", 5000, later)}, nil},
	} {
		if got := ReachedTogether(tc.payments, book, today); !maps.Equal(got, tc.want) {
			t.Errorf("%s: got %+v, want %+v", name, got, tc.want)
		}
	}
}

func TestReachedTogetherKeepsNamesakesApart(t *testing.T) {
	t.Parallel()
	const today = "2026-12-01"
	lin, wang := WorkPlace{CaseID: 1, Trade: "水電"}, WorkPlace{CaseID: 2, Trade: "水電"}
	payments := []UninvoicedPayment{
		{ExpenseID: 1, Payee: "陳師傅", Amount: 12000, DueOn: today, Place: lin},
		{ExpenseID: 2, Payee: "陳師傅", Amount: 9000, DueOn: today, Place: wang},
	}
	phone := func(place WorkPlace, number string) VisitPhone {
		return VisitPhone{WorkPlace: place, Name: "陳師傅", Phone: number}
	}
	for name, tc := range map[string]struct {
		book PayeeBook
		want *PaymentsOfDay
	}{
		"nothing but the name":  {NewPayeeBook(nil), &PaymentsOfDay{PayOn: today, Count: 2, Total: 21000, NameOnly: true}},
		"one phone in one case": {NewPayeeBook(nil, phone(lin, "0911")), &PaymentsOfDay{PayOn: today, Count: 2, Total: 21000, NameOnly: true}},
		"the same phone":        {NewPayeeBook(nil, phone(lin, "0911"), phone(wang, "0911")), &PaymentsOfDay{PayOn: today, Count: 2, Total: 21000}},
		"two phones":            {NewPayeeBook(nil, phone(lin, "0911"), phone(wang, "0922")), nil},
		"in the contact book":   {NewPayeeBook([]CrewNames{{ID: 1, Name: "陳師傅", Names: []string{"陳師傅"}}}, phone(lin, "0911"), phone(wang, "0922")), &PaymentsOfDay{PayOn: today, Count: 2, Total: 21000}},
		"two crews of one name": {NewPayeeBook([]CrewNames{{ID: 1, Names: []string{"陳師傅"}}, {ID: 2, Names: []string{"陳師傅"}}}), nil},
	} {
		want := map[int64]PaymentsOfDay{}
		if tc.want != nil {
			want[1], want[2] = *tc.want, *tc.want
		}
		if got := ReachedTogether(payments, tc.book, today); !maps.Equal(got, want) {
			t.Errorf("%s: got %+v, want %+v", name, got, want)
		}
	}
}
