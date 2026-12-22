package domain

import (
	"encoding/json"
	"os"
	"reflect"
	"strings"
	"testing"
)

type designFeeCase struct {
	Name      string        `json:"name"`
	FeeMode   DesignFeeMode `json:"feeMode"`
	AreaMilli int64         `json:"areaMilli"`
	UnitPrice int64         `json:"unitPrice"`
	LumpSum   int64         `json:"lumpSum"`
	TaxRate   int           `json:"taxRate"`
	Percents  []int64       `json:"percents"`
	Fee       int64         `json:"fee"`
	Tax       int64         `json:"tax"`
	Total     int64         `json:"total"`
	Amounts   []int64       `json:"amounts"`
}

func TestDesignFeeMatchesTheFrontendTable(t *testing.T) {
	raw, err := os.ReadFile("../../../frontend/src/lib/designFee.cases.json")
	if err != nil {
		t.Skip("frontend sources are not checked out")
	}
	var table struct {
		Fees []designFeeCase `json:"fees"`
	}
	if err := json.Unmarshal(raw, &table); err != nil {
		t.Fatal(err)
	}
	for _, tt := range table.Fees {
		t.Run(tt.Name, func(t *testing.T) {
			got := DesignFeeOf(DesignFeeBasis{Mode: tt.FeeMode, AreaMilli: tt.AreaMilli, UnitPrice: tt.UnitPrice, LumpSum: tt.LumpSum, TaxRate: tt.TaxRate})
			if want := (DesignFeeAmounts{Fee: tt.Fee, Tax: tt.Tax, Total: tt.Total}); got != want {
				t.Fatalf("amounts = %+v, want %+v", got, want)
			}
			templates := make([]MilestoneTemplate, len(tt.Percents))
			for i, percent := range tt.Percents {
				templates[i] = MilestoneTemplate{Percent: percent}
			}
			amounts := make([]int64, len(templates))
			for i, part := range SplitByTemplate(got.Total, templates) {
				amounts[i] = part.Amount
			}
			if !reflect.DeepEqual(amounts, tt.Amounts) {
				t.Fatalf("installments = %v, want %v", amounts, tt.Amounts)
			}
		})
	}
}

func TestInstallmentsAfterBilledKeepsTheNewTotal(t *testing.T) {
	installments := []MilestoneAmount{{Name: "簽約", Amount: 36000}, {Name: "平面圖", Amount: 48000}, {Name: "施工圖", Amount: 36000}}
	tests := []struct {
		name   string
		billed int64
		want   []MilestoneAmount
	}{
		{"nothing billed", 0, installments},
		{"first one billed at the old price", 30000, []MilestoneAmount{{Name: "簽約（差額）", Amount: 6000}, installments[1], installments[2]}},
		{"exactly one billed", 36000, installments[1:]},
		{"billed into the second one", 60000, []MilestoneAmount{{Name: "平面圖（差額）", Amount: 24000}, installments[2]}},
		{"everything billed", 120000, []MilestoneAmount{}},
		{"billed more than the new total", 150000, []MilestoneAmount{}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := InstallmentsAfterBilled(installments, tt.billed); !reflect.DeepEqual(got, tt.want) {
				t.Fatalf("got %+v, want %+v", got, tt.want)
			}
		})
	}
}

func TestDefaultDesignTermsMakeNoLegalClaims(t *testing.T) {
	for _, word := range []string{"法", "著作權", "違約", "賠償", "依規定"} {
		if strings.Contains(DefaultDesignTerms, word) {
			t.Errorf("default design terms mention %q", word)
		}
	}
	var percent int64
	for _, installment := range DefaultDesignInstallments {
		percent += installment.Percent
	}
	if percent != 100 {
		t.Fatalf("default installments add up to %d%%", percent)
	}
}
