package httpapi

import (
	"encoding/json"
	"fmt"
	"net/http"
	"regexp"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) crewLink(caseID int64, trade string) string {
	tc.t.Helper()
	var assignment store.CrewAssignment
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", caseID), map[string]any{
		"trade": trade, "crewName": "李師傅", "crewPhone": "0911222333", "startsOn": "2026-12-14", "endsOn": "2026-12-18",
	}, http.StatusCreated, &assignment)
	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/link", assignment.ID), nil, http.StatusOK, &link)
	return link.Token
}

func (tc *testClient) decidedChangeOrder(caseID int64, title, reason string, approve bool, items ...map[string]any) {
	tc.t.Helper()
	var order store.ChangeOrder
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/change-orders", caseID), map[string]any{"title": title, "reason": reason, "items": items}, http.StatusCreated, &order)
	tc.do(http.MethodPost, fmt.Sprintf("/api/change-orders/%d/send", order.ID), nil, http.StatusOK, &order)
	if approve {
		tc.anonymous().do(http.MethodPost, "/api/share/"+order.ShareToken+"/confirm", map[string]string{"name": "業主"}, http.StatusOK, nil)
	}
}

func costedItem(trade, name, unit string, quantityMilli int64, brandModel, note string) map[string]any {
	line := item(trade, name, unit, quantityMilli, 12345)
	line["brandModel"] = brandModel
	line["note"] = note
	line["unitCost"] = 8888
	return line
}

func TestCrewLinkListsWorkItemsOfItsTradeWithoutMoney(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	client := tc.anonymous()
	caseID := tc.newCase("林宅")
	token := tc.crewLink(caseID, "木作")

	var view shareView
	client.do(http.MethodGet, "/api/share/"+token, nil, http.StatusOK, &view)
	if view.Crew.Work.HasConfirmedQuote || view.Crew.Work.Items == nil || len(view.Crew.Work.Items) != 0 {
		t.Fatalf("work before any quote: %+v", view.Crew.Work)
	}

	tc.confirmedQuoteVersion(caseID, costedItem("木作", "舊版櫃體", "尺", 1000, "", ""))
	tc.confirmedQuoteVersion(caseID,
		costedItem("木作", "客廳電視櫃", "尺", 8500, "得利 F-101", "白色烤漆"),
		costedItem("水電", "插座迴路", "迴", 3000, "", ""),
		costedItem("木作", "天花板", "坪", 12250, "", ""),
	)
	tc.draftQuoteVersion(caseID, costedItem("木作", "草稿書櫃", "尺", 1000, "", ""))
	tc.decidedChangeOrder(caseID, "加做層板", "業主想多放書", true, costedItem("木作", "書房層板", "片", 3000, "", "厚 1.8cm"), costedItem("油漆", "層板噴漆", "式", 1000, "", ""))
	tc.decidedChangeOrder(caseID, "取消踢腳板", "", true, costedItem("木作", "踢腳板", "尺", -20000, "", ""))
	tc.decidedChangeOrder(caseID, "等待業主", "", false, costedItem("木作", "未同意鞋櫃", "尺", 4000, "", ""))
	var schedule []store.CrewAssignment
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/schedule", caseID), nil, http.StatusOK, &schedule)
	agreed := schedule[0].CrewAssignmentInput
	agreed.AgreedPay = canaryAmount("65000")
	tc.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d", schedule[0].ID), agreed, http.StatusOK, nil)
	client.do(http.MethodPost, "/api/share/"+token+"/crew-claims", map[string]any{"name": "李師傅", "amount": 30000, "description": "第一期"}, http.StatusCreated, nil)

	_, body := client.fetch("/api/share/" + token)
	client.do(http.MethodGet, "/api/share/"+token, nil, http.StatusOK, &view)
	want := []store.CrewWorkItem{
		{Name: "客廳電視櫃", BrandModel: "得利 F-101", Unit: "尺", QuantityMilli: 8500, Note: "白色烤漆"},
		{Name: "天花板", Unit: "坪", QuantityMilli: 12250},
		{Name: "書房層板", Unit: "片", QuantityMilli: 3000, Note: "厚 1.8cm", ChangeOrderNumber: 1, ChangeOrderTitle: "加做層板", ChangeOrderReason: "業主想多放書", ApprovedOn: "2026-12-01"},
		{Name: "踢腳板", Unit: "尺", QuantityMilli: -20000, ChangeOrderNumber: 2, ChangeOrderTitle: "取消踢腳板", ApprovedOn: "2026-12-01"},
	}
	keys := map[string]bool{}
	for i := range view.Crew.Work.Items {
		keys[view.Crew.Work.Items[i].Key] = true
		view.Crew.Work.Items[i].Key = ""
	}
	if len(keys) != len(want) || keys[""] {
		t.Fatalf("work item keys must be unique and present: %v", keys)
	}
	if !view.Crew.Work.HasConfirmedQuote || fmt.Sprint(view.Crew.Work.Items) != fmt.Sprint(want) {
		t.Fatalf("work items:\n got %+v\nwant %+v", view.Crew.Work, want)
	}
	if view.Crew.Pay == nil || view.Crew.Pay.Agreed != 65000 || view.Crew.Pay.Claimed != 30000 || len(view.Crew.Claims) != 1 {
		t.Fatalf("crew sees its own agreed pay and claims: %+v %+v", view.Crew.Pay, view.Crew.Claims)
	}
	var raw, crew map[string]json.RawMessage
	if err := json.Unmarshal(body, &raw); err != nil || json.Unmarshal(raw["crew"], &crew) != nil {
		t.Fatalf("decode crew view: %v %s", err, body)
	}
	delete(crew, "pay")
	delete(crew, "claims")
	raw["crew"], _ = json.Marshal(crew)
	withoutOwnPay, _ := json.Marshal(raw)
	moneyKey := regexp.MustCompile(`(?i)"[a-z]*(price|cost|amount|total|subtotal|discount)[a-z]*"`)
	if key := moneyKey.FindString(string(withoutOwnPay)); key != "" {
		t.Fatalf("crew view exposes money field %s: %s", key, body)
	}
	for _, secret := range []string{"12345", "8888", "插座迴路", "層板噴漆", "未同意鞋櫃", "草稿書櫃", "舊版櫃體"} {
		if strings.Contains(string(body), secret) {
			t.Fatalf("crew view leaks %q: %s", secret, body)
		}
	}
}

func TestCrewWorkMatchesTradeWrittenDifferently(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("陳宅")
	token := tc.crewLink(caseID, " 水電 ")
	tc.confirmedQuoteVersion(caseID, costedItem("水電", "總開關箱", "組", 1000, "", ""), costedItem("電工", "燈具安裝", "式", 1000, "", ""),
		costedItem("水電工程", "弱電配管", "式", 1000, "", ""))

	var view shareView
	tc.anonymous().do(http.MethodGet, "/api/share/"+token, nil, http.StatusOK, &view)
	names := []string{}
	for _, work := range view.Crew.Work.Items {
		names = append(names, work.Name)
	}
	if strings.Join(names, ",") != "總開關箱,弱電配管" {
		t.Fatalf("work items: %+v", view.Crew.Work.Items)
	}
}
