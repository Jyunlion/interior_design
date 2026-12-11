package store

import (
	"encoding/json"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

func TestSnapshotsWithoutAdvancesStillMatch(t *testing.T) {
	current := domain.NewSettlement(domain.SettlementQuote{Version: 1, Subtotal: 100000, Total: 100000}, nil,
		[]domain.SettlementPayment{{Name: "全款", Amount: 100000, PaidAmount: 100000, PaidOn: "2026-11-01"}}, nil)
	encoded, err := json.Marshal(current)
	if err != nil {
		t.Fatal(err)
	}
	var fields map[string]any
	if err := json.Unmarshal(encoded, &fields); err != nil {
		t.Fatal(err)
	}
	for _, key := range []string{"advances", "advancePayments", "advanceTotal", "advancePaidTotal", "advanceBalance"} {
		delete(fields, key)
	}
	old, err := json.Marshal(fields)
	if err != nil {
		t.Fatal(err)
	}
	same, err := sameSettlement(string(old), current)
	if err != nil || !same {
		t.Fatalf("old snapshot should equal current without advances: %v %v", same, err)
	}
	decoded, err := decodeSettlement(string(old))
	if err != nil || decoded.Advances == nil || decoded.AdvancePayments == nil {
		t.Fatalf("old snapshot should decode with empty advances: %+v %v", decoded, err)
	}
	withAdvance := current.WithAdvances([]domain.SettlementAdvance{{SpentOn: "2026-10-01", Payee: "全國電子", Amount: 30000}}, nil)
	if same, _ := sameSettlement(string(old), withAdvance); same {
		t.Fatal("a new advance must mark the old snapshot changed")
	}
}
