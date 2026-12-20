package store

import "testing"

func TestTaxPeriodOutputTotalsSubtractRefundsButKeepInvoiceCount(t *testing.T) {
	var income, refunds TaxPeriodTotals
	income.add(105000, 100000, 5000)
	income.add(21000, 20000, 1000)
	refunds.add(7000, 6667, 333)
	got := income.minus(refunds)
	want := TaxPeriodTotals{Count: 2, Amount: 119000, Net: 113333, Tax: 5667}
	if got != want {
		t.Fatalf("output = %+v, want %+v", got, want)
	}
	if got.Net+got.Tax != got.Amount {
		t.Fatalf("output net %d + tax %d != amount %d", got.Net, got.Tax, got.Amount)
	}
}
