package httpapi

import (
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestClientSeesNoPlannedFinishOrDeliveryDeadlineAfterAcceptance(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	client := tc.anonymous()
	caseID := tc.newCase("王宅")
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d", caseID), map[string]any{"name": "王宅", "startOn": "2026-11-02", "finishOn": "2026-12-24"}, http.StatusOK, nil)
	quote := tc.confirmedQuoteVersion(caseID, costedItem("水電", "插座", "個", 1000, "", ""))
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/client-items", caseID), store.ClientItemInput{Name: "冰箱", Quantity: 1, NeededBy: "2026-11-30"}, http.StatusCreated, nil)
	progress := tc.progressToken(caseID)

	var before shareView
	client.do(http.MethodGet, "/api/share/"+progress, nil, http.StatusOK, &before)
	if before.Case.FinishOn != "2026-12-24" || !slices.Contains(progressTodoKinds(before), "client_item:冰箱") {
		t.Fatalf("before acceptance the plan and deadline are shown: %+v", before.Case)
	}

	tc.acceptCase(caseID)
	for _, token := range []string{progress, quote.ShareToken} {
		_, body := client.shareGet("/api/share/" + token)
		for _, stale := range []string{"finishOn", "2026-12-24", "2026-11-30", `"client_item"`} {
			if strings.Contains(body, stale) {
				t.Fatalf("share view after acceptance still has %q: %s", stale, body)
			}
		}
	}
	if summary := tc.listedCases()[caseID]; summary.ClientItemsDue != 0 {
		t.Fatalf("accepted case still has %d client items due", summary.ClientItemsDue)
	}
}

func TestSignedAcceptanceGivesTheWarrantyEndAndProgressLink(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	client := tc.anonymous()
	caseID := tc.newCase("王宅")
	progress := tc.progressToken(caseID)
	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/acceptance-link", caseID), nil, http.StatusOK, &link)
	type nextSteps struct {
		ProgressToken string `json:"progressToken"`
		Acceptance    struct {
			WarrantyEndsOn string `json:"warrantyEndsOn"`
		} `json:"acceptance"`
	}
	var before, after nextSteps
	client.do(http.MethodGet, "/api/share/"+link.Token, nil, http.StatusOK, &before)
	if before != (nextSteps{}) {
		t.Fatalf("next steps before signing = %+v", before)
	}
	client.do(http.MethodPost, "/api/share/"+link.Token+"/confirm", map[string]string{"name": "業主"}, http.StatusOK, &after)
	var c store.Case
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", caseID), nil, http.StatusOK, &c)
	if c.Warranty == nil || after.Acceptance.WarrantyEndsOn != c.Warranty.EndsOn || after.ProgressToken != progress {
		t.Fatalf("next steps after signing = %+v, warranty %+v", after, c.Warranty)
	}
}
