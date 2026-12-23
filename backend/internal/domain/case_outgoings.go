package domain

type CrewOutgoing struct {
	AssignmentID int64
	Claimed      int64
	Agreed       int64
	AgreedLeft   int64
	StillOpen    bool
}

type TradeOutgoing struct {
	Trade            string
	Crews            []CrewOutgoing
	NotAgreed        int64
	CostUnknown      bool
	MaterialsMissing bool
}

func (t TradeOutgoing) Total() int64 {
	total := t.NotAgreed
	for _, crew := range t.Crews {
		total += crew.Claimed + crew.AgreedLeft
	}
	return total
}

func CaseOutgoingsOf(input CaseProfitInput) []TradeOutgoing {
	ledger, _ := settledLedgerOf(input)
	agreedLeft := ledger.agreedLeftByAssignment()
	crews := map[string][]CrewOutgoing{}
	for _, crew := range input.Crews {
		key := TradeKey(crew.Trade)
		crews[key] = append(crews[key], CrewOutgoing{
			AssignmentID: crew.AssignmentID, Claimed: crew.PendingClaims, Agreed: crew.Agreed, AgreedLeft: agreedLeft[crew.AssignmentID], StillOpen: crew.StillOpen,
		})
	}
	outgoings := make([]TradeOutgoing, 0, len(ledger.trades))
	for _, trade := range ledger.trades {
		outgoing := TradeOutgoing{Trade: trade.Trade, Crews: crews[TradeKey(trade.Trade)]}
		if !input.Completed {
			outgoing.NotAgreed = max(0, trade.Cost-trade.Spent-trade.PendingClaims-trade.AgreedLeft)
			outgoing.CostUnknown, outgoing.MaterialsMissing = trade.Unknown, trade.MaterialsMissing
		}
		outgoings = append(outgoings, outgoing)
	}
	return outgoings
}

func (l *profitLedger) agreedLeftByAssignment() map[int64]int64 {
	left := map[int64]int64{}
	for _, commitments := range l.commitments {
		for _, commitment := range commitments {
			for i, amount := range commitment.leftByVisit() {
				left[commitment.visits[i].assignmentID] = amount
			}
		}
	}
	return left
}
