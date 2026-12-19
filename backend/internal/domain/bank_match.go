package domain

type DepositConfidence string

const (
	DepositRecorded   DepositConfidence = "recorded"
	DepositAmountTail DepositConfidence = "amount_tail"
	DepositAmountOnly DepositConfidence = "amount"
	DepositPartial    DepositConfidence = "partial"
	DepositNoMatch    DepositConfidence = "none"
)

type DepositCandidate struct {
	Amount       int64
	Tails        []string
	AllowPartial bool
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
	assignPartials(deposits, candidates, usedCandidates, matches)
	for i, deposit := range deposits {
		if matches[i].Confidence == DepositRecorded {
			continue
		}
		alternatives := []int{}
		for j, candidate := range candidates {
			if j == matches[i].Candidate {
				continue
			}
			if candidate.Amount == deposit.Amount || (matches[i].Confidence == DepositPartial && partialFits(deposit, candidate)) {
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

func partialFits(deposit BankDeposit, candidate DepositCandidate) bool {
	return candidate.AllowPartial && deposit.Amount < candidate.Amount
}

func partialPlausible(deposit BankDeposit, candidate DepositCandidate) bool {
	return partialFits(deposit, candidate) && (deposit.Tail == "" || len(candidate.Tails) == 0 || hasTail(candidate.Tails, deposit.Tail))
}

func assignPartials(deposits []BankDeposit, candidates []DepositCandidate, used []bool, matches []DepositMatch) {
	for i, deposit := range deposits {
		if matches[i].Confidence != DepositNoMatch || deposit.Tail == "" {
			continue
		}
		for j, candidate := range candidates {
			if !used[j] && partialFits(deposit, candidate) && hasTail(candidate.Tails, deposit.Tail) {
				used[j] = true
				matches[i].Confidence, matches[i].Candidate = DepositPartial, j
				break
			}
		}
	}
	for i, deposit := range deposits {
		if matches[i].Confidence != DepositNoMatch {
			continue
		}
		only := -1
		plausible := 0
		for j, candidate := range candidates {
			if !used[j] && partialPlausible(deposit, candidate) {
				only = j
				plausible++
			}
		}
		if plausible == 1 {
			used[only] = true
			matches[i].Confidence, matches[i].Candidate = DepositPartial, only
		}
	}
}
