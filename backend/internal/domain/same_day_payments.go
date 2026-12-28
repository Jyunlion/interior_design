package domain

const AskBookkeeperFrom = 20000

type UninvoicedPayment struct {
	ExpenseID int64
	Payee     string
	Amount    int64
	Paid      bool
	DueOn     string
	Place     WorkPlace
}

type PaymentsOfDay struct {
	PayOn string
	Count int
	Total int64

	NameOnly bool
}

func (payment UninvoicedPayment) payOn(today string) string {
	if payment.Paid || payment.DueOn <= today {
		return today
	}
	return payment.DueOn
}

func (payment UninvoicedPayment) hasPayday() bool {
	return payment.Paid || payment.DueOn != ""
}

func ReachedTogether(payments []UninvoicedPayment, book PayeeBook, today string) map[int64]PaymentsOfDay {
	type personDay struct{ person, day string }
	dayOf := func(payment UninvoicedPayment) personDay {
		return personDay{book.PersonKeyAt(payment.Payee, payment.Place), payment.payOn(today)}
	}
	sums, places := map[personDay]PaymentsOfDay{}, map[personDay][]WorkPlace{}
	for _, payment := range payments {
		if payment.Amount < AskBookkeeperFrom && payment.hasPayday() {
			day := dayOf(payment)
			sum := sums[day]
			sums[day] = PaymentsOfDay{PayOn: payment.payOn(today), Count: sum.Count + 1, Total: sum.Total + payment.Amount}
			places[day] = append(places[day], payment.Place)
		}
	}
	reached := map[int64]PaymentsOfDay{}
	for _, payment := range payments {
		if payment.Paid || payment.Amount >= AskBookkeeperFrom {
			continue
		}
		together := sums[dayOf(payment)]
		if !payment.hasPayday() {
			together = PaymentsOfDay{PayOn: today, Count: together.Count + 1, Total: together.Total + payment.Amount}
		}
		if together.Count > 1 && together.Total >= AskBookkeeperFrom {
			together.NameOnly = book.SameByNameOnly(payment.Payee, append([]WorkPlace{payment.Place}, places[dayOf(payment)]...))
			reached[payment.ExpenseID] = together
		}
	}
	return reached
}
