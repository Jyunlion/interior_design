package domain

import "strings"

type DepositConfidence string

const (
	DepositRecorded   DepositConfidence = "recorded"
	DepositAmountTail DepositConfidence = "amount_tail"
	DepositAmountOnly DepositConfidence = "amount"
	DepositPartial    DepositConfidence = "partial"
	DepositNoMatch    DepositConfidence = "none"
	DepositAmbiguous  DepositConfidence = "ambiguous"
)

type DepositCandidate struct {
	Amount       int64
	Tails        []string
	AllowPartial bool
	CaseID       int64
	ClientName   string
	CaseName     string
	Reported     bool
}

type RecordedDeposit struct {
	Date       string
	Amount     int64
	Tail       string
	ClientName string
	CaseName   string
}

func (r RecordedDeposit) covers(deposit BankDeposit) bool {
	return r.Date == deposit.Date && r.Amount == deposit.Amount && tailsAgree(r.Tail, deposit.Tail)
}

type DepositMatch struct {
	Confidence   DepositConfidence
	Candidate    int
	Alternatives []int
	NameMatch    bool
	Recorded     *int
}

const (
	fitReported = 1 << iota
	fitName
	fitTail
	fitBest = fitTail | fitName | fitReported
)

type depositMatcher struct {
	deposits   []BankDeposit
	candidates []DepositCandidate
	owners     []nameOwner
	used       []bool
	matches    []DepositMatch
}

func MatchDeposits(deposits []BankDeposit, candidates []DepositCandidate, recorded []RecordedDeposit) []DepositMatch {
	m := depositMatcher{
		deposits:   deposits,
		candidates: candidates,
		owners:     make([]nameOwner, len(deposits)),
		used:       make([]bool, len(candidates)),
		matches:    make([]DepositMatch, len(deposits)),
	}
	for i, deposit := range deposits {
		m.matches[i] = DepositMatch{Confidence: DepositNoMatch, Candidate: -1}
		m.owners[i] = namedCase(deposit.Memo, candidates)
	}
	m.markRecorded(recorded)
	for level := fitBest; level >= 0; level-- {
		m.assignFullAmounts(level)
	}
	m.assignPartials()
	m.listAlternatives()
	return m.matches
}

func (m *depositMatcher) markRecorded(recorded []RecordedDeposit) {
	usedRecords := make([]bool, len(recorded))
	for level := fitTail | fitName; level >= 0; level-- {
		for i, deposit := range m.deposits {
			if m.matches[i].Confidence == DepositRecorded {
				continue
			}
			for j, record := range recorded {
				if !usedRecords[j] && record.covers(deposit) && recordFit(deposit, record) == level {
					usedRecords[j] = true
					m.matches[i].Confidence, m.matches[i].Recorded = DepositRecorded, &j
					break
				}
			}
		}
	}
}

func recordFit(deposit BankDeposit, record RecordedDeposit) int {
	score := 0
	if deposit.Tail != "" && record.Tail == deposit.Tail {
		score |= fitTail
	}
	if mentionsCandidate(strings.ToLower(deposit.Memo), DepositCandidate{ClientName: record.ClientName, CaseName: record.CaseName}) {
		score |= fitName
	}
	return score
}

func (m *depositMatcher) fit(i, j int) int {
	deposit, candidate := m.deposits[i], m.candidates[j]
	score := 0
	if deposit.Tail != "" && hasTail(candidate.Tails, deposit.Tail) {
		score |= fitTail
	}
	if m.owners[i].is(candidate.CaseID) {
		score |= fitName
	}
	if candidate.Reported {
		score |= fitReported
	}
	return score
}

func (m *depositMatcher) assignFullAmounts(level int) {
	for i, deposit := range m.deposits {
		if m.matches[i].Confidence != DepositNoMatch {
			continue
		}
		best, tied := -1, []int{}
		for j, candidate := range m.candidates {
			if m.used[j] || candidate.Amount != deposit.Amount {
				continue
			}
			switch score := m.fit(i, j); {
			case score > best:
				best, tied = score, []int{j}
			case score == best:
				tied = append(tied, j)
			}
		}
		if best != level {
			continue
		}
		if m.spansCases(tied) {
			m.matches[i].Confidence = DepositAmbiguous
			continue
		}
		confidence := DepositAmountOnly
		if best&fitTail != 0 {
			confidence = DepositAmountTail
		}
		m.take(i, tied[0], confidence, best&fitName != 0)
	}
}

func (m *depositMatcher) spansCases(indexes []int) bool {
	for _, j := range indexes[1:] {
		if m.candidates[j].CaseID != m.candidates[indexes[0]].CaseID {
			return true
		}
	}
	return false
}

func (m *depositMatcher) take(i, j int, confidence DepositConfidence, nameMatch bool) {
	m.used[j] = true
	m.matches[i].Confidence, m.matches[i].Candidate, m.matches[i].NameMatch = confidence, j, nameMatch
}

func (m *depositMatcher) assignPartials() {
	m.assignPartialsBy(func(i, j int) bool { return m.fit(i, j)&fitTail != 0 })
	m.assignPartialsBy(func(i, j int) bool { return m.fit(i, j)&fitName != 0 })
	for i, deposit := range m.deposits {
		if m.matches[i].Confidence != DepositNoMatch {
			continue
		}
		only, plausible := -1, 0
		for j, candidate := range m.candidates {
			if !m.used[j] && partialPlausible(deposit, candidate) {
				only = j
				plausible++
			}
		}
		if plausible == 1 {
			m.take(i, only, DepositPartial, false)
		}
	}
}

func (m *depositMatcher) assignPartialsBy(qualifies func(i, j int) bool) {
	for i, deposit := range m.deposits {
		if m.matches[i].Confidence != DepositNoMatch {
			continue
		}
		chosen := -1
		for j, candidate := range m.candidates {
			if m.used[j] || !partialFits(deposit, candidate) || !qualifies(i, j) {
				continue
			}
			if chosen < 0 || (m.fit(i, j)&fitName != 0 && m.fit(i, chosen)&fitName == 0) {
				chosen = j
			}
		}
		if chosen >= 0 {
			m.take(i, chosen, DepositPartial, m.fit(i, chosen)&fitName != 0)
		}
	}
}

func (m *depositMatcher) listAlternatives() {
	for i, deposit := range m.deposits {
		match := &m.matches[i]
		if match.Confidence == DepositRecorded {
			continue
		}
		alternatives := []int{}
		for j, candidate := range m.candidates {
			if j == match.Candidate {
				continue
			}
			if candidate.Amount == deposit.Amount || (match.Confidence == DepositPartial && partialFits(deposit, candidate)) {
				alternatives = append(alternatives, j)
			}
		}
		match.Alternatives = alternatives
	}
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
