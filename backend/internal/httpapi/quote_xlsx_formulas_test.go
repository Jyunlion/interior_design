package httpapi

import (
	"bytes"
	"testing"

	"github.com/xuri/excelize/v2"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/quotexlsx"
)

func mixedItems(seed int64) []domain.LineItem {
	trades := []string{"木作", "水電", "", "泥作"}
	items := []domain.LineItem{{Trade: "木作", QuantityMilli: 1005, UnitPrice: 100}, {Trade: "水電", QuantityMilli: -2500, UnitPrice: 3}}
	for i := range 2 + seed%9 {
		mix := (seed+3)*7919 + i*104729
		items = append(items, domain.LineItem{Trade: trades[mix%4], QuantityMilli: mix%60000 - 15000, UnitPrice: mix * 31 % 9000})
	}
	return items
}

func TestXLSXFormulasGiveTheSameWholeDollarsAsTheApp(t *testing.T) {
	t.Parallel()
	raw := excelize.Options{RawCellValue: true}
	for seed := range int64(40) {
		items := mixedItems(seed)
		rate := domain.BusinessTaxPercent * int(seed%2)
		amounts := domain.QuoteAmountsOf(items, seed*37, seed%3*211, rate)
		document := quotexlsx.Document{Title: "報價單", Subtotal: amounts.Subtotal, Discount: amounts.Discount, DesignCredit: amounts.DesignCredit, TaxRate: rate, Tax: amounts.Tax, Total: amounts.Total}
		for _, item := range items {
			document.Lines = append(document.Lines, quotexlsx.Line{Trade: item.Trade, QuantityMilli: item.QuantityMilli, UnitPrice: item.UnitPrice, Amount: item.Amount()})
		}
		var buffer bytes.Buffer
		if err := document.Write(&buffer); err != nil {
			t.Fatal(err)
		}
		file, err := excelize.OpenReader(&buffer)
		if err != nil {
			t.Fatal(err)
		}
		rows, err := file.GetRows(document.Title, raw)
		if err != nil {
			t.Fatal(err)
		}
		formulas := 0
		for row := range rows {
			ref, _ := excelize.CoordinatesToCellName(8, row+1)
			formula, _ := file.GetCellFormula(document.Title, ref)
			if formula == "" {
				continue
			}
			formulas++
			stored, _ := file.GetCellValue(document.Title, ref, raw)
			computed, err := file.CalcCellValue(document.Title, ref, raw)
			if err != nil || stored == "" || stored != computed {
				t.Errorf("seed %d %s =%s computes %s, the app says %s (%v)", seed, ref, formula, computed, stored, err)
			}
		}
		want := len(items) + len(quotexlsx.GroupByTrade(document.Lines)) + 2
		if amounts.Tax != 0 {
			want++
		}
		if formulas != want {
			t.Errorf("seed %d: %d formulas, want %d", seed, formulas, want)
		}
		_ = file.Close()
	}
}
