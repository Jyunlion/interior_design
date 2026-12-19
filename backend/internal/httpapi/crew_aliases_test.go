package httpapi

import (
	"encoding/json"
	"fmt"
	"net/http"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestCrewContactAliasesAreUniqueAcrossNamesAndAliases(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	var ming store.CrewContact
	tc.do(http.MethodPost, "/api/crew-contacts", store.CrewContactInput{Name: "阿明", Aliases: []string{" 水電  阿明 ", "阿明", "", "水電 阿明", "明哥"}}, http.StatusCreated, &ming)
	if fmt.Sprint(ming.Aliases) != "[水電 阿明 明哥]" {
		t.Fatalf("aliases = %q", ming.Aliases)
	}
	var chen store.CrewContact
	tc.do(http.MethodPost, "/api/crew-contacts", store.CrewContactInput{Name: "陳師傅"}, http.StatusCreated, &chen)
	if chen.Aliases == nil || len(chen.Aliases) != 0 {
		t.Fatalf("aliases should be an empty list: %+v", chen)
	}

	var errBody map[string]string
	tc.do(http.MethodPost, "/api/crew-contacts", store.CrewContactInput{Name: "明哥"}, http.StatusBadRequest, &errBody)
	if errBody["message"] != "這個名字已經是其他師傅的別名" {
		t.Fatalf("name used as alias message = %+v", errBody)
	}
	chenPath := fmt.Sprintf("/api/crew-contacts/%d", chen.ID)
	tc.do(http.MethodPut, chenPath, store.CrewContactInput{Name: "陳師傅", Aliases: []string{"阿明"}}, http.StatusBadRequest, &errBody)
	if errBody["message"] != "別名已經是其他師傅的名字或別名" {
		t.Fatalf("alias used as name message = %+v", errBody)
	}
	tc.do(http.MethodPut, chenPath, store.CrewContactInput{Name: "陳師傅", Aliases: []string{"明哥"}}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, chenPath+"/aliases", store.CrewAliasInput{Alias: "水電 阿明"}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, chenPath+"/aliases", store.CrewAliasInput{Alias: "  "}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, chenPath+"/aliases", map[string]any{"alias": "x", "extra": 1}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, "/api/crew-contacts/999999/aliases", store.CrewAliasInput{Alias: "小陳"}, http.StatusNotFound, nil)
	tc.anonymous().do(http.MethodPost, chenPath+"/aliases", store.CrewAliasInput{Alias: "小陳"}, http.StatusUnauthorized, nil)

	tc.do(http.MethodPost, chenPath+"/aliases", store.CrewAliasInput{Alias: " 泥作 陳 "}, http.StatusOK, &chen)
	tc.do(http.MethodPost, chenPath+"/aliases", store.CrewAliasInput{Alias: "泥作 陳"}, http.StatusOK, &chen)
	if fmt.Sprint(chen.Aliases) != "[泥作 陳]" {
		t.Fatalf("added alias = %q", chen.Aliases)
	}
	tc.do(http.MethodPut, fmt.Sprintf("/api/crew-contacts/%d", ming.ID), store.CrewContactInput{Name: "阿明", Aliases: []string{"1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11"}}, http.StatusBadRequest, &errBody)
	if errBody["message"] != "別名最多 10 個，每個 40 字以內" {
		t.Fatalf("too many aliases message = %+v", errBody)
	}

	if summary := searchSummary(tc.search("泥作 陳")); summary != "crew::陳師傅" {
		t.Fatalf("alias search = %s", summary)
	}
}

func TestCrewContactAliasesCountPaymentsAndStatement(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	lin := tc.newCase("林宅")
	wang := tc.newCase("王宅")
	tc.addExpense(lin, store.ExpenseInput{SpentOn: "2026-11-15", Payee: "水電阿明", Trade: "水電", Amount: 30000, Paid: true, PaidOn: "2026-11-20"})
	tc.addExpense(wang, store.ExpenseInput{SpentOn: "2026-12-03", Payee: "水電阿明", Trade: "水電", Amount: 5000})
	tc.addExpense(wang, store.ExpenseInput{SpentOn: "2026-12-04", Payee: "明", Trade: "冷氣", Amount: 700})
	tc.addExpense(wang, store.ExpenseInput{SpentOn: "2026-12-05", Payee: "大同建材", Trade: "泥作", Amount: 9000})
	tc.addExpense(wang, store.ExpenseInput{SpentOn: "2026-12-06", Payee: "陳師傅", Trade: "泥作", Amount: 8000})
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", lin), store.CrewAssignmentInput{Trade: "水電", CrewName: "水電阿明", StartsOn: "2026-12-01"}, http.StatusCreated, nil)
	tc.do(http.MethodPost, "/api/crew-contacts", store.CrewContactInput{Name: "陳師傅"}, http.StatusCreated, nil)

	var ming store.CrewContact
	tc.do(http.MethodPost, "/api/crew-contacts", store.CrewContactInput{Name: "阿明"}, http.StatusCreated, &ming)
	path := fmt.Sprintf("/api/crew-contacts/%d", ming.ID)
	var link shareLinkResponse
	tc.do(http.MethodPost, path+"/statement-link", nil, http.StatusOK, &link)

	var detail store.CrewContactDetail
	tc.do(http.MethodGet, path, nil, http.StatusOK, &detail)
	if detail.PaidTotal != 0 || detail.UnpaidTotal != 0 || len(detail.Payments) != 0 || len(detail.Assignments) != 0 {
		t.Fatalf("exact match only before alias: %+v", detail)
	}
	if fmt.Sprint(detail.PayeeSuggestions) != "[{水電阿明 2 [水電]} {明 1 [冷氣]}]" {
		t.Fatalf("suggestions = %+v", detail.PayeeSuggestions)
	}

	tc.do(http.MethodPost, path+"/aliases", store.CrewAliasInput{Alias: "水電阿明"}, http.StatusOK, nil)
	tc.do(http.MethodGet, path, nil, http.StatusOK, &detail)
	if detail.PaidTotal != 30000 || detail.UnpaidTotal != 5000 || len(detail.Payments) != 2 || len(detail.Assignments) != 1 {
		t.Fatalf("alias payments = %+v", detail)
	}
	if len(detail.RecentPaid) != 1 || detail.RecentPaid[0].Payee != "水電阿明" {
		t.Fatalf("recent paid = %+v", detail.RecentPaid)
	}
	if fmt.Sprint(detail.PayeeSuggestions) != "[{明 1 [冷氣]}]" {
		t.Fatalf("suggestions after alias = %+v", detail.PayeeSuggestions)
	}

	var view struct {
		Statement store.CrewStatement `json:"statement"`
	}
	var raw json.RawMessage
	tc.anonymous().do(http.MethodGet, "/api/share/"+link.Token, nil, http.StatusOK, &raw)
	if err := json.Unmarshal(raw, &view); err != nil {
		t.Fatal(err)
	}
	if view.Statement.CrewName != "阿明" || view.Statement.PaidTotal != 30000 || view.Statement.UnpaidTotal != 5000 || len(view.Statement.Cases) != 2 {
		t.Fatalf("statement = %+v", view.Statement)
	}
}

func TestCrewImportOffersUnmatchedPayees(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	lin := tc.newCase("林宅")
	tc.addExpense(lin, store.ExpenseInput{SpentOn: "2026-12-01", Payee: "水電阿明", Trade: "水電", Amount: 30000})
	tc.addExpense(lin, store.ExpenseInput{SpentOn: "2026-12-02", Payee: "大同建材", Trade: "泥作", Amount: 9000})
	tc.addExpense(lin, store.ExpenseInput{SpentOn: "2026-12-03", Payee: "大同建材", Trade: "木作", Amount: 1000})
	tc.addExpense(lin, store.ExpenseInput{SpentOn: "2026-12-04", Payee: "陳師傅", Trade: "泥作", Amount: 8000})
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", lin), store.CrewAssignmentInput{Trade: "泥作", CrewName: "陳師傅", StartsOn: "2026-12-01"}, http.StatusCreated, nil)
	tc.do(http.MethodPost, "/api/crew-contacts", store.CrewContactInput{Name: "阿明", Aliases: []string{"水電阿明"}}, http.StatusCreated, nil)

	var result store.CrewImportResult
	tc.do(http.MethodPost, "/api/crew-contacts/import", nil, http.StatusOK, &result)
	if result.Imported != 1 || fmt.Sprint(result.PayeeCandidates) != "[{大同建材 2 [木作 泥作]}]" {
		t.Fatalf("import = %+v", result)
	}

	empty := newTestClient(t)
	empty.login()
	empty.do(http.MethodPost, "/api/crew-contacts/import", nil, http.StatusOK, &result)
	if result.Imported != 0 || result.PayeeCandidates == nil || len(result.PayeeCandidates) != 0 {
		t.Fatalf("empty import = %+v", result)
	}
}
