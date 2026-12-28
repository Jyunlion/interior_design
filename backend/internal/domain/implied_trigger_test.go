package domain

import (
	"slices"
	"testing"
)

func TestBilledOnAcceptance(t *testing.T) {
	t.Parallel()
	always := []string{"完工驗收", "驗收點交", "驗收尾款", "驗收", "完工驗收款", "第三期（完工驗收）", "第 3 期 驗收完成後 30%", "工程驗收", "尾款（驗收後）"}
	onceAccepted := []string{"完工", "尾款", "完工款", "工程尾款", "第5期 完工"}
	never := []string{"", "第 3 期", "木作完成", "木作驗收", "水電完工", "完工前", "驗收前", "初驗", "未驗收", "驗收後 30 天", "保固金", "驗收保固金", "保留款", "完成 2/3", "交屋", "設計費尾款", "追加 #1 吊櫃", "簽約"}
	for _, name := range always {
		if !BilledOnAcceptance(name, false) || !BilledOnAcceptance(name, true) {
			t.Errorf("%q should wait for acceptance", name)
		}
	}
	for _, name := range onceAccepted {
		if BilledOnAcceptance(name, false) || !BilledOnAcceptance(name, true) {
			t.Errorf("%q should only become billable once the case is accepted", name)
		}
	}
	for _, name := range never {
		if BilledOnAcceptance(name, false) || BilledOnAcceptance(name, true) {
			t.Errorf("%q does not clearly mean acceptance", name)
		}
	}
}

func TestWithImpliedTriggersKeepsWhatTheDesignerSet(t *testing.T) {
	t.Parallel()
	installments := []QuoteInstallment{
		{Name: "簽約", After: BillingTriggerQuoteConfirmed},
		{Name: "完工", After: BillingTriggerNone},
		{Name: "驗收", After: BillingTriggerTradeDone, Trade: "清潔"},
		{Name: "驗收點交"},
		{Name: "驗收", RetentionMonths: 12},
		{Name: "泥作進場"},
		{Name: "泥作進場", After: BillingTriggerTradeDone, Trade: "木作"},
		{Name: "泥作進場", RetentionMonths: 12},
	}
	after := []BillingTriggerKind{}
	for _, installment := range WithImpliedTriggers(installments) {
		after = append(after, installment.After)
	}
	want := []BillingTriggerKind{BillingTriggerQuoteConfirmed, BillingTriggerNone, BillingTriggerTradeDone, BillingTriggerAccepted, BillingTriggerNone, BillingTriggerTradeStart, BillingTriggerTradeDone, BillingTriggerNone}
	if !slices.Equal(after, want) || installments[3].After != BillingTriggerNone {
		t.Fatalf("after = %v, want %v", after, want)
	}
}

func TestBilledOnTrade(t *testing.T) {
	t.Parallel()
	type billed struct {
		kind  BillingTriggerKind
		trade string
	}
	for name, want := range map[string]billed{
		"泥作進場":             {BillingTriggerTradeStart, "泥作"},
		"木作完工":             {BillingTriggerTradeDone, "木作"},
		"木作工程完工款":          {BillingTriggerTradeDone, "木作工程"},
		"第 2 期：水電完成 30％":   {BillingTriggerTradeDone, "水電"},
		"工程款（第 3 期・泥水進場後）": {BillingTriggerTradeStart, "泥水"},
		"油漆 開工":            {BillingTriggerTradeStart, "油漆"},
	} {
		if kind, trade := BilledOnTrade(name); kind != want.kind || trade != want.trade {
			t.Errorf("%q = %q %q, want %+v", name, kind, trade, want)
		}
	}
	for _, name := range []string{"", "進場", "完工", "工程完工", "開工", "簽約開工", "木作", "木作驗收", "泥作進場前", "未完工", "木作未完工", "泥作完工後 7 天", "水電完工木作進場", "水電泥作完成", "木作完成 1/3", "全室完工", "設計完成"} {
		if kind, trade := BilledOnTrade(name); kind != BillingTriggerNone || trade != "" {
			t.Errorf("%q = %q %q, want nothing", name, kind, trade)
		}
	}
}
