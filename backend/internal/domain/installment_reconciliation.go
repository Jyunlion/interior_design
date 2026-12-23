package domain

import (
	"strconv"
	"strings"
)

type QuotedInstallments struct {
	Version       int64
	QuoteTotal    int64
	Tax           int64
	DesignCredit  int64
	SignedChanges int64
	Amounts       []int64
}

type InstallmentReconciliation struct {
	Version int64  `json:"version"`
	Total   int64  `json:"total"`
	Text    string `json:"text,omitempty"`

	OtherVersionText string `json:"otherVersionText"`
}

func (r InstallmentReconciliation) TextBeside(version, quoteTotal int64) string {
	switch {
	case r.Version == version:
		return r.Text
	case r.Total == quoteTotal:
		return ""
	}
	return r.OtherVersionText
}

type reconciledTerm struct {
	added, reduced string
	amount         int64
}

func (q QuotedInstallments) Reconcile() InstallmentReconciliation {
	found := InstallmentReconciliation{Version: q.Version}
	for _, amount := range q.Amounts {
		found.Total += amount
	}
	plannedBy := "各期目前照第 " + strconv.FormatInt(q.Version, 10) + " 版報價排"
	if found.Total == q.QuoteTotal {
		found.OtherVersionText = plannedBy + "，合計 " + moneyText(found.Total)
		return found
	}
	var text strings.Builder
	text.WriteString("報價 " + moneyText(q.QuoteTotal))
	for _, term := range append([]reconciledTerm{{"已簽變更單", "已簽變更單減少", q.SignedChanges}}, q.unexplainedTerms(found.Total-q.QuoteTotal-q.SignedChanges)...) {
		switch {
		case term.amount > 0:
			text.WriteString(" ＋ " + term.added + " " + moneyText(term.amount))
		case term.amount < 0:
			text.WriteString(" － " + term.reduced + " " + moneyText(-term.amount))
		}
	}
	text.WriteString(" ＝ 各期合計 " + moneyText(found.Total))
	found.Text = text.String()
	found.OtherVersionText = plannedBy + "：" + found.Text
	return found
}

func (q QuotedInstallments) unexplainedTerms(rest int64) []reconciledTerm {
	tax := reconciledTerm{reduced: "各期還沒加的營業稅", amount: -q.Tax}
	credit := reconciledTerm{added: "各期還沒扣的設計費折抵", amount: q.DesignCredit}
	switch {
	case rest == 0:
		return nil
	case rest == tax.amount:
		return []reconciledTerm{tax}
	case rest == credit.amount:
		return []reconciledTerm{credit}
	case rest == credit.amount+tax.amount:
		return []reconciledTerm{credit, tax}
	case max(rest, -rest) <= int64(len(q.Amounts)):
		return []reconciledTerm{{"各期尾數進位", "各期尾數捨去", rest}}
	}
	return []reconciledTerm{{"各期多排的金額", "還沒排進各期的金額", rest}}
}

func moneyText(amount int64) string {
	digits := strconv.FormatInt(amount, 10)
	for i := len(digits) - 3; i > 0; i -= 3 {
		digits = digits[:i] + "," + digits[i:]
	}
	return "NT$ " + digits
}
