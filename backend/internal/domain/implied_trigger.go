package domain

import (
	"regexp"
	"slices"
	"strings"
)

const (
	ClosingInstallmentName    = `^(第 *[0-9一二三四五六七八九十]+ *期|[0-9.]+ *[%％]|工程|完工|竣工|驗收|點交|尾款|完成|通過|期款|款|後|及|與|和|並|[ 　()（）・．·/／、，,：:—-])+$`
	AcceptanceInstallmentName = `驗收|點交`
	CompletionInstallmentName = `完工|竣工|尾款`
)

var (
	closingInstallment    = regexp.MustCompile(ClosingInstallmentName)
	acceptanceInstallment = regexp.MustCompile(AcceptanceInstallmentName)
	completionInstallment = regexp.MustCompile(CompletionInstallmentName)
)

func BilledOnAcceptance(name string, accepted bool) bool {
	if !closingInstallment.MatchString(name) {
		return false
	}
	return acceptanceInstallment.MatchString(name) || (accepted && completionInstallment.MatchString(name))
}

var (
	besideTradeMoment = regexp.MustCompile(`第 *[0-9一二三四五六七八九十]+ *期|[0-9.]+ *%|工程款|期款|[ ()・．·/、,:—-]`)
	tradeMoment       = regexp.MustCompile(`^(.+?)(?:(` + TradeFinishedWords + `)|(?:` + TradeEntersWords + `))(?:後|時)?款?$`)

	installmentTrades = []string{"保護", "拆除", "水電", "泥作", "防水", "木作", "油漆", "系統櫃", "鋁窗", "空調", "冷氣", "地板", "木地板", "磁磚", "玻璃", "鐵件", "鐵", "石材", "燈具", "窗簾", "家具", "清潔", "廚具", "衛浴", "輕隔間", "天花板", "弱電", "壁紙", "消防"}
)

func BilledOnTrade(name string) (BillingTriggerKind, string) {
	parts := tradeMoment.FindStringSubmatch(besideTradeMoment.ReplaceAllString(halfWidth(name), ""))
	if parts == nil || !slices.Contains(installmentTrades, TradeKey(parts[1])) {
		return BillingTriggerNone, ""
	}
	if parts[2] != "" {
		return BillingTriggerTradeDone, strings.TrimSpace(parts[1])
	}
	return BillingTriggerTradeStart, strings.TrimSpace(parts[1])
}

func WithImpliedTriggers(installments []QuoteInstallment) []QuoteInstallment {
	implied := make([]QuoteInstallment, len(installments))
	for i, installment := range installments {
		if installment.After == BillingTriggerNone && installment.RetentionMonths == 0 {
			if BilledOnAcceptance(installment.Name, false) {
				installment.After = BillingTriggerAccepted
			} else {
				installment.After, installment.Trade = BilledOnTrade(installment.Name)
			}
		}
		implied[i] = installment
	}
	return implied
}
