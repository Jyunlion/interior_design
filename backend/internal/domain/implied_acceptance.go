package domain

import "regexp"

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

func WithImpliedAcceptance(installments []QuoteInstallment) []QuoteInstallment {
	implied := make([]QuoteInstallment, len(installments))
	for i, installment := range installments {
		if installment.After == BillingTriggerNone && installment.RetentionMonths == 0 && BilledOnAcceptance(installment.Name, false) {
			installment.After = BillingTriggerAccepted
		}
		implied[i] = installment
	}
	return implied
}
