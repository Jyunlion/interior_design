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

func TestWithImpliedAcceptanceKeepsWhatTheDesignerSet(t *testing.T) {
	t.Parallel()
	installments := []QuoteInstallment{
		{Name: "簽約", After: BillingTriggerQuoteConfirmed},
		{Name: "完工", After: BillingTriggerNone},
		{Name: "驗收", After: BillingTriggerTradeDone, Trade: "清潔"},
		{Name: "驗收點交"},
		{Name: "驗收", RetentionMonths: 12},
	}
	after := []BillingTriggerKind{}
	for _, installment := range WithImpliedAcceptance(installments) {
		after = append(after, installment.After)
	}
	want := []BillingTriggerKind{BillingTriggerQuoteConfirmed, BillingTriggerNone, BillingTriggerTradeDone, BillingTriggerAccepted, BillingTriggerNone}
	if !slices.Equal(after, want) || installments[3].After != BillingTriggerNone {
		t.Fatalf("after = %v, want %v", after, want)
	}
}
