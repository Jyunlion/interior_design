package httpapi

import (
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestRepeatedOpensWithinTenMinutesCountAsOneVisit(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "重複開啟"}, http.StatusCreated, &c)
	var progress shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", c.ID), nil, http.StatusOK, &progress)
	linkOpensPath := fmt.Sprintf("/api/cases/%d/link-opens", c.ID)
	client := tc.anonymous()

	firstVisit := *tc.clock
	client.do(http.MethodGet, "/api/share/"+progress.Token, nil, http.StatusOK, nil)
	*tc.clock = tc.clock.Add(time.Minute)
	client.do(http.MethodGet, "/api/share/"+progress.Token, nil, http.StatusOK, nil)
	*tc.clock = tc.clock.Add(9*time.Minute - time.Second)
	client.do(http.MethodGet, "/api/share/"+progress.Token, nil, http.StatusOK, nil)

	var opens []store.LinkOpen
	tc.do(http.MethodGet, linkOpensPath, nil, http.StatusOK, &opens)
	if len(opens) != 1 || opens[0].OpenCount != 1 || !opens[0].FirstOpenedAt.Equal(firstVisit) || !opens[0].LastOpenedAt.Equal(firstVisit) {
		t.Fatalf("opens within ten minutes = %+v, want one visit at %v", opens, firstVisit)
	}

	*tc.clock = firstVisit.Add(10 * time.Minute)
	secondVisit := *tc.clock
	client.do(http.MethodGet, "/api/share/"+progress.Token, nil, http.StatusOK, nil)
	tc.do(http.MethodGet, linkOpensPath, nil, http.StatusOK, &opens)
	if len(opens) != 1 || opens[0].OpenCount != 2 || !opens[0].FirstOpenedAt.Equal(firstVisit) || !opens[0].LastOpenedAt.Equal(secondVisit) {
		t.Fatalf("opens after ten minutes = %+v, want second visit at %v", opens, secondVisit)
	}
}

func TestReceiptOpenRightAfterPaymentIsRecordedDespiteRecentOpen(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	var home store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "收據宅", "clientName": "陳先生"}, http.StatusCreated, &home)
	tc.confirmedQuoteVersion(home.ID, item("木作", "系統櫃", "式", 1000, 300000))
	first := tc.setMilestones(home.ID, 300000)[0].ID
	var requested store.PaymentMilestone
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/request", first), nil, http.StatusOK, &requested)
	linkOpensPath := fmt.Sprintf("/api/cases/%d/link-opens", home.ID)
	client := tc.anonymous()

	client.do(http.MethodGet, "/api/share/"+requested.ShareToken, nil, http.StatusOK, nil)
	*tc.clock = tc.clock.Add(2 * time.Minute)
	recordedAt := *tc.clock
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/paid", first), store.PaymentInput{PaidAmount: 300000, PaidOn: "2026-12-02"}, http.StatusOK, nil)

	*tc.clock = tc.clock.Add(3 * time.Minute)
	receiptOpen := *tc.clock
	client.do(http.MethodGet, "/api/share/"+requested.ShareToken, nil, http.StatusOK, nil)
	var opens []store.LinkOpen
	tc.do(http.MethodGet, linkOpensPath, nil, http.StatusOK, &opens)
	if len(opens) != 1 || !opens[0].LastOpenedAt.Equal(receiptOpen) || !opens[0].LastOpenedAt.After(recordedAt) || opens[0].OpenCount != 2 {
		t.Fatalf("opens after receipt = %+v, want last open %v", opens, receiptOpen)
	}

	*tc.clock = tc.clock.Add(time.Minute)
	client.do(http.MethodGet, "/api/share/"+requested.ShareToken, nil, http.StatusOK, nil)
	tc.do(http.MethodGet, linkOpensPath, nil, http.StatusOK, &opens)
	if len(opens) != 1 || !opens[0].LastOpenedAt.Equal(receiptOpen) || opens[0].OpenCount != 2 {
		t.Fatalf("repeat receipt open = %+v, want still deduped", opens)
	}
}
