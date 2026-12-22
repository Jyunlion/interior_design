package domain

import (
	"encoding/json"
	"os"
	"testing"
)

type designCreditCase struct {
	Name     string           `json:"name"`
	Mode     DesignCreditMode `json:"mode"`
	Percent  int64            `json:"percent"`
	Amount   int64            `json:"amount"`
	Fee      int64            `json:"fee"`
	Agreed   int64            `json:"agreed"`
	Subtotal int64            `json:"subtotal"`
	Discount int64            `json:"discount"`
	TaxRate  int              `json:"taxRate"`
	Credit   int64            `json:"credit"`
	Tax      int64            `json:"tax"`
	Total    int64            `json:"total"`
}

func TestDesignCreditMatchesTheFrontendTable(t *testing.T) {
	raw, err := os.ReadFile("../../../frontend/src/lib/designCredit.cases.json")
	if err != nil {
		t.Skip("frontend sources are not checked out")
	}
	var table struct {
		Cases []designCreditCase `json:"cases"`
	}
	if err := json.Unmarshal(raw, &table); err != nil {
		t.Fatal(err)
	}
	for _, tt := range table.Cases {
		t.Run(tt.Name, func(t *testing.T) {
			agreed := DesignCreditOf(DesignCreditTerms{Mode: tt.Mode, Percent: tt.Percent, Amount: tt.Amount}, tt.Fee)
			if agreed != tt.Agreed {
				t.Fatalf("agreed = %d, want %d", agreed, tt.Agreed)
			}
			sign := int64(1)
			if tt.Subtotal < 0 {
				sign = -1
			}
			items := []LineItem{{QuantityMilli: sign * quantityScale, UnitPrice: sign * tt.Subtotal}}
			want := QuoteAmounts{Subtotal: tt.Subtotal, Discount: tt.Discount, DesignCredit: tt.Credit, Tax: tt.Tax, Total: tt.Total}
			if got := QuoteAmountsOf(items, tt.Discount, agreed, tt.TaxRate); got != want {
				t.Fatalf("amounts = %+v, want %+v", got, want)
			}
		})
	}
}

func TestQuoteDiffShowsTheDesignCreditApartFromTheDiscount(t *testing.T) {
	items := []LineItem{{Name: "系統櫃", QuantityMilli: quantityScale, UnitPrice: 200000}}
	diff := DiffQuotes(
		QuoteSide{Version: 1, Items: items, Discount: 5000, TaxRate: BusinessTaxPercent},
		QuoteSide{Version: 2, Items: items, Discount: 5000, DesignCredit: 30000, TaxRate: BusinessTaxPercent})
	if diff.CreditBefore != 0 || diff.CreditAfter != 30000 || diff.DiscountBefore != diff.DiscountAfter || diff.TotalDelta != -31500 || diff.TaxAfter != 8250 {
		t.Fatalf("diff = %+v", diff)
	}
}
