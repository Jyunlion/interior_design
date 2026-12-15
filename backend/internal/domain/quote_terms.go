package domain

import (
	"fmt"
	"regexp"
)

const (
	MaxQuoteTermsLength = 2000
	DefaultQuoteTerms   = `1. 本報價未含 5% 營業稅，如需開立發票另計。
2. 報價有效期限 30 天。
3. 施工中如有追加減，以變更單經業主簽認後另計。
4. 付款依合約分期辦理。`
)

var quoteValidityTerm = regexp.MustCompile(`報價有效期限 \d+ 天`)

func WithQuoteValidDays(terms string, days int) string {
	return quoteValidityTerm.ReplaceAllString(terms, fmt.Sprintf("報價有效期限 %d 天", days))
}
