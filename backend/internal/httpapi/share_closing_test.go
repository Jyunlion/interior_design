package httpapi

import (
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestClosingPackNeedsAcceptanceAndProgressLink(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.caseWithConfirmedQuote(100000)
	progress := tc.progressToken(caseID)
	client := tc.anonymous()

	client.do(http.MethodGet, "/api/share/"+progress+"/closing", nil, http.StatusNotFound, nil)
	var before shareView
	client.do(http.MethodGet, "/api/share/"+progress, nil, http.StatusOK, &before)
	if before.Progress.AcceptedAt != nil {
		t.Fatalf("acceptedAt before acceptance = %v", before.Progress.AcceptedAt)
	}

	tc.acceptCase(caseID)
	var closing shareClosing
	client.do(http.MethodGet, "/api/share/"+progress+"/closing", nil, http.StatusOK, &closing)
	if closing.Handover != nil || closing.Settlement != nil {
		t.Fatalf("closing before handover or settlement = %+v", closing)
	}
	var after shareView
	client.do(http.MethodGet, "/api/share/"+progress, nil, http.StatusOK, &after)
	if after.Progress.AcceptedAt == nil || after.Progress.AcceptedBy != "業主" {
		t.Fatalf("progress acceptance = %v %q", after.Progress.AcceptedAt, after.Progress.AcceptedBy)
	}

	var acceptance shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/acceptance-link", caseID), nil, http.StatusOK, &acceptance)
	client.do(http.MethodGet, "/api/share/"+acceptance.Token+"/closing", nil, http.StatusNotFound, nil)
}

func TestClosingPackListsSignedHandoverAndConfirmedSettlement(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.caseWithConfirmedQuote(100000)
	progress := tc.progressToken(caseID)
	tc.acceptCase(caseID)
	client := tc.anonymous()
	key := tc.handoverItem(caseID, store.HandoverItemInput{Name: "大門鑰匙", Quantity: 3, Note: "含磁扣"})
	handover := tc.handoverLink(caseID)
	client.do(http.MethodPost, fmt.Sprintf("/api/share/%s/handover-items/%d/received", handover, key.ID), map[string]bool{"received": true}, http.StatusOK, nil)
	signature, _ := signaturePNG(t)
	client.do(http.MethodPost, "/api/share/"+handover+"/confirm", map[string]string{"name": "王小姐", "signature": signature}, http.StatusOK, nil)

	var record store.SettlementRecord
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/settlement", caseID), nil, http.StatusOK, &record)
	var closing shareClosing
	client.do(http.MethodGet, "/api/share/"+progress+"/closing", nil, http.StatusOK, &closing)
	if closing.Settlement != nil {
		t.Fatalf("unconfirmed settlement shown: %+v", closing.Settlement)
	}
	if closing.Handover == nil || closing.Handover.SignedBy != "王小姐" || len(closing.Handover.Items) != 1 || closing.Handover.Items[0].Name != "大門鑰匙" || closing.Handover.Items[0].ReceivedAt == nil {
		t.Fatalf("handover = %+v", closing.Handover)
	}

	client.do(http.MethodPost, "/api/share/"+record.ShareToken+"/confirm", map[string]string{"name": "王小姐", "signature": signature}, http.StatusOK, nil)
	client.do(http.MethodGet, "/api/share/"+progress+"/closing", nil, http.StatusOK, &closing)
	if closing.Settlement == nil || closing.Settlement.ConfirmedAt == nil || closing.Settlement.ShareToken != "" {
		t.Fatalf("settlement = %+v", closing.Settlement)
	}
}

func TestClosingPackQueryCountStaysWithinBudget(t *testing.T) {
	t.Parallel()
	tc, counter := newQueryCountingTestClient(t)
	tc.login()
	caseID := tc.caseWithConfirmedQuote(100000)
	progress := tc.progressToken(caseID)
	tc.acceptCase(caseID)
	for i := range 6 {
		tc.handoverItem(caseID, store.HandoverItemInput{Name: fmt.Sprintf("鑰匙%d", i), Quantity: 1})
	}
	mark := counter.mark()
	tc.anonymous().do(http.MethodGet, "/api/share/"+progress+"/closing", nil, http.StatusOK, nil)
	statements := counter.since(mark)
	if len(statements) > 15 {
		t.Errorf("closing pack ran %d queries, budget 15:\n%s", len(statements), strings.Join(statements, "\n"))
	}
	if loads := caseLoads(statements); loads != 1 {
		t.Errorf("closing pack loaded the case %d times, want once", loads)
	}
}
