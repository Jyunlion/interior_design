package httpapi

import (
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestRecentClientActivity(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.caseWithConfirmedQuote(100000)
	*tc.clock = tc.clock.Add(time.Hour)
	tc.approvedChangeOrder(caseID, "加做書櫃", 1000, 12000)
	*tc.clock = tc.clock.Add(time.Hour)
	var rejected store.ChangeOrder
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/change-orders", caseID), map[string]any{
		"title": "全熱交換器", "items": []map[string]any{item("空調", "全熱交換器", "台", 1000, 50000)},
	}, http.StatusCreated, &rejected)
	tc.do(http.MethodPost, fmt.Sprintf("/api/change-orders/%d/send", rejected.ID), nil, http.StatusOK, &rejected)
	tc.anonymous().do(http.MethodPost, "/api/share/"+rejected.ShareToken+"/reject", map[string]string{"name": "業主", "reason": "預算不足"}, http.StatusOK, nil)
	*tc.clock = tc.clock.Add(time.Hour)
	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/acceptance-link", caseID), nil, http.StatusOK, &link)
	tc.anonymous().do(http.MethodPost, "/api/share/"+link.Token+"/confirm", map[string]string{"name": "業主"}, http.StatusOK, nil)

	var activities []store.Activity
	tc.do(http.MethodGet, "/api/activity", nil, http.StatusOK, &activities)
	got := []string{}
	for _, activity := range activities {
		got = append(got, string(activity.Kind)+":"+activity.Title+":"+activity.Detail)
	}
	want := "[case_accepted:驗收: change_order_rejected:#2 全熱交換器:預算不足 change_order_approved:#1 加做書櫃: quote_confirmed:第 1 版報價:]"
	if fmt.Sprint(got) != want {
		t.Fatalf("activity = %v", got)
	}

	*tc.clock = tc.clock.Add(15 * 24 * time.Hour)
	tc.login()
	tc.do(http.MethodGet, "/api/activity", nil, http.StatusOK, &activities)
	if len(activities) != 0 {
		t.Fatalf("old activity should drop off: %+v", activities)
	}
}

func TestAnsweredSelectionsStayInTheActivityUnderManyClaims(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	client := tc.newCase("林宅")
	tc.newSelection(client, store.SelectionInput{Item: "地磚", Spec: "冠軍 60x60 霧面灰"})
	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/selections-link", client), nil, http.StatusOK, &link)
	tc.anonymous().do(http.MethodPost, "/api/share/"+link.Token+"/confirm", confirmRequest{Name: "林小姐", Choices: tc.waitingSelections(client), Seen: tc.seenSelections(link.Token)}, http.StatusOK, nil)
	building := tc.newCase("王宅")
	for i := range 65 {
		*tc.clock = tc.clock.Add(time.Minute)
		tc.claimOnNewLink(building, "木作", "阿木", "阿木", int64(1000+i), "請款")
	}

	var activities []store.Activity
	tc.do(http.MethodGet, "/api/activity", nil, http.StatusOK, &activities)
	if len(activities) != 60 {
		t.Fatalf("activities = %d, want the 60 the feed holds", len(activities))
	}
	if oldest := activities[59]; oldest.Kind != store.ActivitySelectionsConfirmed || oldest.CaseID != client {
		t.Fatalf("the client's choice was pushed out by claims, the oldest is %+v", oldest)
	}
	for i := range 58 {
		if activities[i].Kind != store.ActivityCrewClaim || !activities[i].At.After(activities[i+1].At) {
			t.Fatalf("activity %d = %+v, want the newest claims first", i, activities[i])
		}
	}
}

func TestClientActivityCarriesTheCaseClientName(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "陳宅", "clientName": " 陳大文 "}, http.StatusCreated, &c)
	draft := tc.draftQuoteVersion(c.ID, item("木作", "系統櫃", "式", 1000, 300000))
	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/send", draft.ID), nil, http.StatusOK, &draft)
	tc.anonymous().do(http.MethodPost, "/api/share/"+draft.ShareToken+"/confirm", map[string]string{"name": "陳先生"}, http.StatusOK, nil)
	*tc.clock = tc.clock.Add(time.Hour)
	tc.reportCrewDone(tc.scheduleTrade(c.ID, "木作", "2026-12-01"))

	var activities []store.Activity
	tc.do(http.MethodGet, "/api/activity", nil, http.StatusOK, &activities)
	if len(activities) != 2 {
		t.Fatalf("activities = %+v", activities)
	}
	if crew := activities[0]; crew.Kind != store.ActivityCrewDone || crew.By != "阿明" || crew.ClientName != "" {
		t.Fatalf("crew activity = %+v, want no client name", crew)
	}
	if quote := activities[1]; quote.Kind != store.ActivityQuoteConfirmed || quote.By != "陳先生" || quote.ClientName != "陳大文" {
		t.Fatalf("quote activity = %+v, want the case client name beside the signer", quote)
	}
}
