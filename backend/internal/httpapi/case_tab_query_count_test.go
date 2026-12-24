package httpapi

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestCaseTabQueryCountsDoNotGrowWithRows(t *testing.T) {
	t.Parallel()
	tc, counter := newQueryCountingTestClient(t)
	tc.login()
	caseID := tc.caseWithConfirmedQuote(100000)
	milestones := tc.setMilestones(caseID, 40000, 30000, 20000, 10000)
	tc.requestPayment(milestones[0].ID)
	paths := []string{
		fmt.Sprintf("/api/cases/%d/quotes", caseID),
		fmt.Sprintf("/api/cases/%d/payments", caseID),
		fmt.Sprintf("/api/cases/%d/proposals", caseID),
		fmt.Sprintf("/api/cases/%d/design-agreements", caseID),
		fmt.Sprintf("/api/cases/%d/design-steps", caseID),
		fmt.Sprintf("/api/cases/%d/selection-orders", caseID),
		fmt.Sprintf("/api/cases/%d/material-orders", caseID),
		fmt.Sprintf("/api/cases/%d/design-overview", caseID),
		fmt.Sprintf("/api/cases/%d/cover", caseID),
	}
	orderSelection := func(spec string) {
		selection := tc.addSelection(caseID, store.SelectionInput{Location: spec, Item: "地磚", Spec: spec, Trade: "泥作"})
		tc.confirmSelections(caseID, selection.ID)
		tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/selection-orders", caseID), store.SelectionOrdersInput{Orders: []store.SelectionOrderInput{{SelectionID: selection.ID}}}, http.StatusCreated, nil)
	}
	orderSelection("霧面灰")
	tc.addSelection(caseID, store.SelectionInput{Item: "壁磚", Spec: "白", Trade: "泥作"})
	tc.confirmSelections(caseID)
	photo := tc.uploadPhoto(caseID).ID
	board := proposalInput(proposalOption("木質", photo), proposalOption("純白", photo))
	tc.sentProposal(caseID, board)
	tc.sentAgreement(caseID, agreementInput())
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/design-steps", caseID), store.DesignStepInput{Name: "丈量", DueOn: "2026-12-01"}, http.StatusCreated, nil)
	queriesOf := func(path string) int64 {
		before := counter.count.Load()
		tc.do(http.MethodGet, path, nil, http.StatusOK, nil)
		return counter.count.Load() - before
	}
	few := map[string]int64{}
	for _, path := range paths {
		few[path] = queriesOf(path)
	}

	tc.confirmedQuoteVersion(caseID, item("木作", "系統櫃", "式", 1000, 120000))
	tc.confirmedQuoteVersion(caseID, item("木作", "系統櫃", "式", 1000, 130000))
	tc.requestPayment(milestones[1].ID)
	tc.requestPayment(milestones[2].ID)
	tc.sentProposal(caseID, board)
	tc.sentProposal(caseID, board)
	tc.sentAgreement(caseID, agreementInput())
	for _, dueOn := range []string{"2026-12-08", "2026-12-15"} {
		tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/design-steps", caseID), store.DesignStepInput{Name: "平面配置", DueOn: dueOn}, http.StatusCreated, nil)
	}

	orderSelection("米白")
	tc.addSelection(caseID, store.SelectionInput{Item: "門檻", Spec: "黑", Trade: "泥作"})
	tc.confirmSelections(caseID)
	for _, path := range paths {
		if many := queriesOf(path); many != few[path] {
			t.Fatalf("GET %s ran %d queries with few rows and %d with more", path, few[path], many)
		}
	}
}

func TestQuoteAndPaymentListsKeepShareTokens(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.caseWithConfirmedQuote(100000)
	sent := tc.draftQuoteVersion(caseID, item("木作", "系統櫃", "式", 1000, 120000))
	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/send", sent.ID), nil, http.StatusOK, &sent)
	milestones := tc.setMilestones(caseID, 60000, 40000)
	requested := tc.requestPayment(milestones[0].ID)

	var quotes []store.Quote
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/quotes", caseID), nil, http.StatusOK, &quotes)
	if len(quotes) != 2 || quotes[0].ID != sent.ID || quotes[0].Version != 2 || quotes[1].Version != 1 {
		t.Fatalf("quotes = %+v", quotes)
	}
	for _, quote := range quotes {
		var single store.Quote
		tc.do(http.MethodGet, fmt.Sprintf("/api/quotes/%d", quote.ID), nil, http.StatusOK, &single)
		if quote.ShareToken == "" || quote.ShareToken != single.ShareToken || len(quote.Items) != len(single.Items) || quote.Total != single.Total {
			t.Fatalf("listed quote %+v differs from %+v", quote, single)
		}
	}
	listed := tc.milestones(caseID)
	if listed[0].ShareToken == "" || listed[0].ShareToken != requested.ShareToken || listed[1].ShareToken != "" {
		t.Fatalf("milestone tokens = %q, %q; requested %q", listed[0].ShareToken, listed[1].ShareToken, requested.ShareToken)
	}
}
