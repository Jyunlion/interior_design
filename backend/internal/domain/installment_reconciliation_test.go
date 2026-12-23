package domain

import "testing"

func TestReconcileInstallments(t *testing.T) {
	t.Parallel()
	cases := []struct {
		name  string
		quote QuotedInstallments
		want  string
	}{
		{"nothing to explain", QuotedInstallments{QuoteTotal: 2765000, Amounts: []int64{1000000, 1765000}}, ""},
		{"signed change orders", QuotedInstallments{QuoteTotal: 2765000, SignedChanges: 90000, Amounts: []int64{553000, 553000, 553000, 553000, 553000, 90000}},
			"報價 NT$ 2,765,000 ＋ 已簽變更單 NT$ 90,000 ＝ 各期合計 NT$ 2,855,000"},
		{"signed reductions", QuotedInstallments{QuoteTotal: 2765000, SignedChanges: -30000, Amounts: []int64{1000000, 1735000}},
			"報價 NT$ 2,765,000 － 已簽變更單減少 NT$ 30,000 ＝ 各期合計 NT$ 2,735,000"},
		{"instalments left without tax", QuotedInstallments{QuoteTotal: 105000, Tax: 5000, Amounts: []int64{60000, 40000}},
			"報價 NT$ 105,000 － 各期還沒加的營業稅 NT$ 5,000 ＝ 各期合計 NT$ 100,000"},
		{"instalments left before the design fee credit", QuotedInstallments{QuoteTotal: 270000, DesignCredit: 30000, Amounts: []int64{150000, 150000}},
			"報價 NT$ 270,000 ＋ 各期還沒扣的設計費折抵 NT$ 30,000 ＝ 各期合計 NT$ 300,000"},
		{"instalments left before credit and tax", QuotedInstallments{QuoteTotal: 283500, Tax: 13500, DesignCredit: 30000, Amounts: []int64{300000}},
			"報價 NT$ 283,500 ＋ 各期還沒扣的設計費折抵 NT$ 30,000 － 各期還沒加的營業稅 NT$ 13,500 ＝ 各期合計 NT$ 300,000"},
		{"rounding down", QuotedInstallments{QuoteTotal: 100000, Amounts: []int64{33333, 33333, 33333}},
			"報價 NT$ 100,000 － 各期尾數捨去 NT$ 1 ＝ 各期合計 NT$ 99,999"},
		{"rounding up", QuotedInstallments{QuoteTotal: 200000, Amounts: []int64{66667, 66667, 66667}},
			"報價 NT$ 200,000 ＋ 各期尾數進位 NT$ 1 ＝ 各期合計 NT$ 200,001"},
		{"changes and a part not planned yet", QuotedInstallments{QuoteTotal: 210000, SignedChanges: 21000, Amounts: []int64{63000, 84000}},
			"報價 NT$ 210,000 ＋ 已簽變更單 NT$ 21,000 － 還沒排進各期的金額 NT$ 84,000 ＝ 各期合計 NT$ 147,000"},
		{"billed more than the quote now asks", QuotedInstallments{QuoteTotal: 140000, Amounts: []int64{147000}},
			"報價 NT$ 140,000 ＋ 各期多排的金額 NT$ 7,000 ＝ 各期合計 NT$ 147,000"},
	}
	for _, test := range cases {
		t.Run(test.name, func(t *testing.T) {
			t.Parallel()
			if got := test.quote.Reconcile(); got.Text != test.want {
				t.Fatalf("got  %s\nwant %s", got.Text, test.want)
			}
		})
	}
}

func TestReconciliationBesideAnotherQuoteVersion(t *testing.T) {
	t.Parallel()
	withChanges := QuotedInstallments{Version: 3, QuoteTotal: 2700000, SignedChanges: 90000, Amounts: []int64{2790000}}.Reconcile()
	plain := QuotedInstallments{Version: 3, QuoteTotal: 2700000, Amounts: []int64{2700000}}.Reconcile()
	cases := []struct {
		found          InstallmentReconciliation
		version, total int64
		want           string
	}{
		{withChanges, 3, 2700000, "報價 NT$ 2,700,000 ＋ 已簽變更單 NT$ 90,000 ＝ 各期合計 NT$ 2,790,000"},
		{withChanges, 4, 2765000, "各期目前照第 3 版報價排：報價 NT$ 2,700,000 ＋ 已簽變更單 NT$ 90,000 ＝ 各期合計 NT$ 2,790,000"},
		{plain, 4, 2765000, "各期目前照第 3 版報價排，合計 NT$ 2,700,000"},
		{plain, 4, 2700000, ""},
	}
	for _, test := range cases {
		if got := test.found.TextBeside(test.version, test.total); got != test.want {
			t.Errorf("got  %s\nwant %s", got, test.want)
		}
	}
}
