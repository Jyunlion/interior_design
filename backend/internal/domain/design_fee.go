package domain

type DesignFeeMode string

const (
	DesignFeeByArea DesignFeeMode = "area"
	DesignFeeLump   DesignFeeMode = "lump"
)

type DesignFeeBasis struct {
	Mode      DesignFeeMode
	AreaMilli int64
	UnitPrice int64
	LumpSum   int64
	TaxRate   int
}

type DesignFeeAmounts struct {
	Fee   int64
	Tax   int64
	Total int64
}

const installmentRemainderSuffix = "（差額）"

const DesignTermsBlank = "＿＿＿＿"

const DefaultDesignTerms = `1. 本委託只包含上列設計服務，工程施工另外報價與簽約。
2. 超過包含的修改次數時，會先告知費用再修改。
3. 預計天數從收到第一期設計費後起算，等候確認的時間不計入。
4. 需要調整內容時，由設計師提出新版委託單，雙方確認後再進行。
5. 如果中途停止委託，已完成的部分怎麼計費、圖面怎麼交付：` + DesignTermsBlank

var DefaultDesignInstallments = []MilestoneTemplate{
	{Name: "設計簽約", Percent: 30},
	{Name: "平面圖定案", Percent: 40},
	{Name: "施工圖交付", Percent: 30},
}

func DesignFeeOf(basis DesignFeeBasis) DesignFeeAmounts {
	fee := basis.LumpSum
	if basis.Mode == DesignFeeByArea {
		fee = roundDiv(basis.AreaMilli*basis.UnitPrice, quantityScale)
	}
	tax := Tax(fee, basis.TaxRate)
	return DesignFeeAmounts{Fee: fee, Tax: tax, Total: fee + tax}
}

func InstallmentsAfterBilled(installments []MilestoneAmount, billed int64) []MilestoneAmount {
	remaining := []MilestoneAmount{}
	for _, installment := range installments {
		covered := min(billed, installment.Amount)
		billed -= covered
		if covered == installment.Amount {
			continue
		}
		if covered > 0 {
			installment.Name += installmentRemainderSuffix
			installment.Amount -= covered
		}
		remaining = append(remaining, installment)
	}
	return remaining
}

type BilledFee struct {
	Amount    int64
	Committed int64
}

func TrimBilledFees(fees []BilledFee, total int64) []int64 {
	amounts := make([]int64, len(fees))
	excess := -total
	for i, fee := range fees {
		amounts[i] = fee.Amount
		excess += fee.Amount
	}
	for i := len(fees) - 1; i >= 0 && excess > 0; i-- {
		cut := min(excess, max(fees[i].Amount-fees[i].Committed, 0))
		amounts[i] -= cut
		excess -= cut
	}
	return amounts
}
