package domain

type DepositConfidence string

const (
	DepositRecorded   DepositConfidence = "recorded"
	DepositAmountTail DepositConfidence = "amount_tail"
	DepositAmountOnly DepositConfidence = "amount"
	DepositNoMatch    DepositConfidence = "none"
)

type DepositCandidate struct {
	Amount int64
	Tails  []string
}

type RecordedDeposit struct {
	Date   string
	Amount int64
	Tail   string
}

type DepositMatch struct {
	Confidence   DepositConfidence
	Candidate    int
	Alternatives []int
}

func MatchDeposits(deposits []BankDeposit, candidates []DepositCandidate, recorded []RecordedDeposit) []DepositMatch {
	matches := make([]DepositMatch, len(deposits))
	for i := range matches {
		matches[i] = DepositMatch{Confidence: DepositNoMatch, Candidate: -1}
	}
	usedRecords := make([]bool, len(recorded))
	for i, deposit := range deposits {
		for j, record := range recorded {
			if !usedRecords[j] && record.Date == deposit.Date && record.Amount == deposit.Amount && tailsAgree(record.Tail, deposit.Tail) {
				usedRecords[j] = true
				matches[i].Confidence = DepositRecorded
				break
			}
		}
	}
	usedCandidates := make([]bool, len(candidates))
	assign := func(confidence DepositConfidence, fits func(BankDeposit, DepositCandidate) bool) {
		for i, deposit := range deposits {
			if matches[i].Confidence != DepositNoMatch {
				continue
			}
			for j, candidate := range candidates {
				if !usedCandidates[j] && candidate.Amount == deposit.Amount && fits(deposit, candidate) {
					usedCandidates[j] = true
					matches[i].Confidence, matches[i].Candidate = confidence, j
					break
				}
			}
		}
	}
	assign(DepositAmountTail, func(d BankDeposit, c DepositCandidate) bool { return d.Tail != "" && hasTail(c.Tails, d.Tail) })
	assign(DepositAmountOnly, func(d BankDeposit, c DepositCandidate) bool { return d.Tail == "" || !hasTail(c.Tails, d.Tail) })
	for i, deposit := range deposits {
		if matches[i].Confidence == DepositRecorded {
			continue
		}
		alternatives := []int{}
		for j, candidate := range candidates {
			if j != matches[i].Candidate && candidate.Amount == deposit.Amount {
				alternatives = append(alternatives, j)
			}
		}
		matches[i].Alternatives = alternatives
	}
	return matches
}

func tailsAgree(a, b string) bool {
	return a == "" || b == "" || a == b
}

func hasTail(tails []string, tail string) bool {
	for _, t := range tails {
		if t == tail {
			return true
		}
	}
	return false
}
