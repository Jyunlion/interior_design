package domain

import "testing"

func TestWorkOrderTotal(t *testing.T) {
	t.Parallel()
	lines := []WorkOrderLine{{QuantityMilli: 2500, UnitPrice: 333}, {QuantityMilli: -1000, UnitPrice: 100}}
	if total := (WorkOrderTerms{Mode: CrewPricePerUnit, Lines: lines, LumpSum: 9}).Total(); total != 733 {
		t.Fatalf("unit total = %d", total)
	}
	if total := (WorkOrderTerms{Mode: CrewPriceLumpSum, Lines: lines, LumpSum: 9}).Total(); total != 9 {
		t.Fatalf("lump total = %d", total)
	}
}

func TestAgreedWorkOrderPayCountsTheLastConfirmedVersions(t *testing.T) {
	t.Parallel()
	first, second := WorkOrderState{Series: 0, Total: 100, Confirmed: true}, WorkOrderState{Series: 0, Total: 120, Confirmed: true}
	extra, waiting := WorkOrderState{Series: 1, Total: 30, Confirmed: true}, WorkOrderState{Series: 2, Total: 999}
	for name, test := range map[string]struct {
		orders []WorkOrderState
		total  int64
		agreed bool
	}{
		"nothing confirmed": {[]WorkOrderState{waiting}, 0, false},
		"latest version":    {[]WorkOrderState{first, second}, 120, true},
		"with extras":       {[]WorkOrderState{first, extra, waiting}, 130, true},
		"edited but unsaid": {[]WorkOrderState{first, {Series: 0, Total: 500}}, 100, true},
	} {
		if total, agreed := AgreedWorkOrderPay(test.orders); total != test.total || agreed != test.agreed {
			t.Errorf("%s = %d %v", name, total, agreed)
		}
	}
}
