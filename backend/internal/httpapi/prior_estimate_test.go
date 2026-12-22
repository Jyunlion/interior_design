package httpapi

import (
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestEstimateLeavesNonsenseRangesOutOfTheTotal(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	input := estimateInput(manualLine("水電", 500_000, 400_000), manualLine("木作", 400_000, 550_000), manualLine("油漆", 90_000, 0))
	input.TaxRate = 5
	saved := tc.saveEstimate(tc.startEstimate(tc.newCase("填反了")).ID, input, http.StatusOK)
	if saved.Lines[0].Low != 500_000 || saved.Lines[0].High != 400_000 || saved.Lines[2].Low != 90_000 {
		t.Fatalf("typed amounts are kept: %+v", saved.Lines)
	}
	if want := (domain.EstimateRange{Low: 420_000, High: 577_500}); saved.Total != want {
		t.Fatalf("total = %+v, want %+v", saved.Total, want)
	}
	tc.estimateAction(saved.ID, "send", http.StatusBadRequest)
}

func TestClientQuoteShowsOnlyTheEstimateThatWasSentBefore(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("先概算再報價")
	input := estimateInput(manualLine("水電", 310_000, 400_000), manualLine("木作", 400_000, 550_000))
	input.TaxRate = 5
	draft := tc.startEstimate(caseID)
	tc.saveEstimate(draft.ID, input, http.StatusOK)
	quote := tc.draftQuoteVersion(caseID, item("水電", "配線", "式", 1000, 1_200_000))
	quote = tc.quoteAction(quote.ID, "send", http.StatusOK)
	prior := func(token string) *sharePriorEstimate {
		t.Helper()
		return tc.shareView(token).PriorEstimate
	}
	if shown := prior(quote.ShareToken); shown != nil {
		t.Fatalf("a draft estimate reached the client: %+v", shown)
	}

	tc.quoteAction(quote.ID, "withdraw", http.StatusOK)
	sent := tc.estimateAction(draft.ID, "send", http.StatusOK)
	quote = tc.quoteAction(quote.ID, "send", http.StatusOK)
	want := sharePriorEstimate{Total: domain.EstimateRange{Low: 745_500, High: 997_500}, TaxRate: 5, Token: sent.ShareToken}
	if shown := prior(quote.ShareToken); shown == nil || *shown != want {
		t.Fatalf("prior estimate = %+v, want %+v", shown, want)
	}
	if body := tc.rawGet("/api/share/" + quote.ShareToken); strings.Contains(body, "更換建材") || strings.Contains(body, "margin") {
		t.Fatalf("the quote link carries more than the range: %s", body)
	}
	if view := tc.shareView(sent.ShareToken); view.PriorEstimate != nil || view.Estimate == nil {
		t.Fatalf("estimate link = %+v", view)
	}

	tc.estimateAction(sent.ID, "withdraw", http.StatusOK)
	if shown := prior(quote.ShareToken); shown != nil {
		t.Fatalf("a withdrawn estimate is still linked: %+v", shown)
	}
}

func TestClientQuoteIgnoresEstimatesAfterItAndAfterAContract(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("概算兩版")
	first := tc.sentEstimate(caseID, estimateInput(manualLine("水電", 310_000, 400_000)))
	quote := tc.draftQuoteVersion(caseID, item("水電", "配線", "式", 1000, 500_000))
	quote = tc.quoteAction(quote.ID, "send", http.StatusOK)
	*tc.clock = tc.clock.Add(time.Hour)
	tc.sentEstimate(caseID, estimateInput(manualLine("水電", 450_000, 600_000)))
	if shown := tc.shareView(quote.ShareToken).PriorEstimate; shown == nil || shown.Token != first.ShareToken {
		t.Fatalf("prior estimate = %+v, want the first version", shown)
	}

	tc.confirmQuoteLink(quote.ShareToken, http.StatusOK)
	var revised store.Quote
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/quotes", caseID), nil, http.StatusCreated, &revised)
	revised = tc.quoteAction(revised.ID, "send", http.StatusOK)
	if shown := tc.shareView(revised.ShareToken).PriorEstimate; shown != nil {
		t.Fatalf("a revision of a signed contract is compared with that contract, not %+v", shown)
	}
}
