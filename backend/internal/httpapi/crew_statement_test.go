package httpapi

import (
	"encoding/json"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func jsonKeys(t *testing.T, raw json.RawMessage) []string {
	t.Helper()
	var fields map[string]json.RawMessage
	if err := json.Unmarshal(raw, &fields); err != nil {
		t.Fatalf("decode object: %v (%s)", err, raw)
	}
	keys := make([]string, 0, len(fields))
	for key := range fields {
		keys = append(keys, key)
	}
	slices.Sort(keys)
	return keys
}

func TestCrewStatementLinkShowsOnlyThisCrewsPayments(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.anonymous().do(http.MethodPost, "/api/crew-contacts/1/statement-link", nil, http.StatusUnauthorized, nil)
	tc.anonymous().do(http.MethodDelete, "/api/crew-contacts/1/statement-link", nil, http.StatusUnauthorized, nil)
	tc.login()
	tc.do(http.MethodPut, "/api/studio", store.Studio{Name: "木與光設計", Phone: "02-1234-5678", TaxID: "12345678", Address: "台北市工作室路 1 號", BankName: "台灣銀行", BankAccount: "998877665544"}, http.StatusOK, nil)
	var ming store.CrewContact
	tc.do(http.MethodPost, "/api/crew-contacts", store.CrewContactInput{Name: "阿明", Phone: "0911-000-111", Note: "週日不接"}, http.StatusCreated, &ming)
	tc.do(http.MethodPost, "/api/crew-contacts/999999/statement-link", nil, http.StatusNotFound, nil)

	var detail store.CrewContactDetail
	contactPath := fmt.Sprintf("/api/crew-contacts/%d", ming.ID)
	tc.do(http.MethodGet, contactPath, nil, http.StatusOK, &detail)
	if detail.StatementToken != "" {
		t.Fatalf("no statement link yet: %+v", detail)
	}

	lin := tc.newCase("林宅")
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d", lin), map[string]any{"name": "林宅", "clientName": "林小姐", "clientPhone": "0922-333-444", "address": "台北市信義路 99 號"}, http.StatusOK, nil)
	wang := tc.newCase("王宅")
	tc.newCase("張宅")
	tc.addExpense(lin, store.ExpenseInput{SpentOn: "2026-11-10", Payee: "阿明", Trade: "水電", Amount: 30000, Note: "第一期", Paid: true, PaidOn: "2026-11-12"})
	tc.addExpense(lin, store.ExpenseInput{SpentOn: "2026-11-25", Payee: "阿明", Trade: "水電", Amount: 12000, Note: "尾款"})
	tc.addExpense(lin, store.ExpenseInput{SpentOn: "2026-11-20", Payee: "陳師傅", Trade: "泥作", Amount: 55555, Paid: true, PaidOn: "2026-11-21"})
	tc.addExpense(wang, store.ExpenseInput{SpentOn: "2026-10-01", Payee: "阿明", Trade: "冷氣", Amount: 8000, Paid: true, PaidOn: "2026-10-03", Reimbursable: true})
	tc.addExpense(wang, store.ExpenseInput{SpentOn: "2026-10-02", Payee: "阿明哥", Amount: 1500, Paid: true})

	var link shareLinkResponse
	tc.do(http.MethodPost, contactPath+"/statement-link", nil, http.StatusOK, &link)
	if link.Token == "" {
		t.Fatal("statement link token is empty")
	}
	tc.do(http.MethodGet, contactPath, nil, http.StatusOK, &detail)
	if detail.StatementToken != link.Token {
		t.Fatalf("detail token = %q, want %q", detail.StatementToken, link.Token)
	}

	client := tc.anonymous()
	var raw json.RawMessage
	client.do(http.MethodGet, "/api/share/"+link.Token, nil, http.StatusOK, &raw)
	if keys := fmt.Sprint(jsonKeys(t, raw)); keys != "[kind latestReply statement studio]" {
		t.Fatalf("view keys = %s", keys)
	}
	body := string(raw)
	for _, secret := range []string{"林小姐", "0922-333-444", "信義路", "陳師傅", "55555", "0911-000-111", "週日不接", "998877665544", "台灣銀行", "12345678", "工作室路", "reimbursable", "caseId", "photo", "張宅", "阿明哥"} {
		if strings.Contains(body, secret) {
			t.Fatalf("statement leaks %q: %s", secret, body)
		}
	}
	var view struct {
		Kind      string          `json:"kind"`
		Studio    json.RawMessage `json:"studio"`
		Statement json.RawMessage `json:"statement"`
	}
	if err := json.Unmarshal(raw, &view); err != nil {
		t.Fatal(err)
	}
	if view.Kind != "crew_statement" || !strings.Contains(string(view.Studio), "木與光設計") || !strings.Contains(string(view.Studio), "02-1234-5678") {
		t.Fatalf("view = %s", raw)
	}
	if keys := fmt.Sprint(jsonKeys(t, view.Statement)); keys != "[cases claims crewName fingerprint paidTotal unpaidTotal]" {
		t.Fatalf("statement keys = %s", keys)
	}
	var statement store.CrewStatement
	if err := json.Unmarshal(view.Statement, &statement); err != nil {
		t.Fatal(err)
	}
	if statement.CrewName != "阿明" || statement.PaidTotal != 38000 || statement.UnpaidTotal != 12000 || len(statement.Cases) != 2 {
		t.Fatalf("statement = %+v", statement)
	}
	first, second := statement.Cases[0], statement.Cases[1]
	if first.CaseName != "林宅" || first.Paid != 30000 || first.Unpaid != 12000 || len(first.Entries) != 2 {
		t.Fatalf("first case = %+v", first)
	}
	want := []store.CrewStatementEntry{
		{SpentOn: "2026-11-25", Trade: "水電", Note: "尾款", Amount: 12000},
		{SpentOn: "2026-11-10", Trade: "水電", Note: "第一期", Amount: 30000, Paid: true, PaidOn: "2026-11-12"},
	}
	if !slices.Equal(first.Entries, want) {
		t.Fatalf("entries = %+v", first.Entries)
	}
	if second.CaseName != "王宅" || second.Paid != 8000 || second.Unpaid != 0 || len(second.Entries) != 1 {
		t.Fatalf("second case = %+v", second)
	}
	var entryKeys struct {
		Cases []struct {
			Entries []json.RawMessage `json:"entries"`
		} `json:"cases"`
	}
	if err := json.Unmarshal(view.Statement, &entryKeys); err != nil {
		t.Fatal(err)
	}
	if keys := fmt.Sprint(jsonKeys(t, entryKeys.Cases[0].Entries[0])); keys != "[amount claimedOn expectedPayOn note paid paidOn spentOn trade]" {
		t.Fatalf("entry keys = %s", keys)
	}
	if keys := fmt.Sprint(jsonKeys(t, json.RawMessage(mustMarshal(t, first)))); keys != "[caseName entries paid unpaid]" {
		t.Fatalf("case keys = %s", keys)
	}

	client.do(http.MethodGet, "/api/share/"+link.Token+"/photos/1", nil, http.StatusNotFound, nil)
	client.do(http.MethodPost, "/api/share/"+link.Token+"/done", map[string]any{"name": "阿明"}, http.StatusNotFound, nil)

	tc.addExpense(lin, store.ExpenseInput{SpentOn: "2026-11-30", Payee: "阿明", Trade: "水電", Amount: 500, Paid: true, PaidOn: "2026-11-30"})
	client.do(http.MethodGet, "/api/share/"+link.Token, nil, http.StatusOK, &raw)
	if !strings.Contains(string(raw), `"paidTotal":38500`) {
		t.Fatalf("statement not refreshed after new expense: %s", raw)
	}

	var rotated shareLinkResponse
	tc.do(http.MethodPost, contactPath+"/statement-link", nil, http.StatusOK, &rotated)
	if rotated.Token == "" || rotated.Token == link.Token {
		t.Fatalf("rotated token = %q", rotated.Token)
	}
	client.do(http.MethodGet, "/api/share/"+link.Token, nil, http.StatusNotFound, nil)
	client.do(http.MethodGet, "/api/share/"+rotated.Token, nil, http.StatusOK, nil)

	tc.do(http.MethodDelete, contactPath+"/statement-link", nil, http.StatusNoContent, nil)
	client.do(http.MethodGet, "/api/share/"+rotated.Token, nil, http.StatusNotFound, nil)
	tc.do(http.MethodGet, contactPath, nil, http.StatusOK, &detail)
	if detail.StatementToken != "" {
		t.Fatalf("revoked token still listed: %+v", detail)
	}
	tc.do(http.MethodDelete, "/api/crew-contacts/999999/statement-link", nil, http.StatusNotFound, nil)
}

func TestCrewStatementFollowsRenamedContactAndEmptyHistory(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	var crew store.CrewContact
	tc.do(http.MethodPost, "/api/crew-contacts", store.CrewContactInput{Name: "老李"}, http.StatusCreated, &crew)
	contactPath := fmt.Sprintf("/api/crew-contacts/%d", crew.ID)
	var link shareLinkResponse
	tc.do(http.MethodPost, contactPath+"/statement-link", nil, http.StatusOK, &link)

	var view crewStatementView
	tc.anonymous().do(http.MethodGet, "/api/share/"+link.Token, nil, http.StatusOK, &view)
	if view.Studio != nil || view.Statement.Cases == nil || len(view.Statement.Cases) != 0 || view.Statement.PaidTotal != 0 {
		t.Fatalf("empty statement = %+v", view)
	}

	caseID := tc.newCase("陳宅")
	tc.addExpense(caseID, store.ExpenseInput{SpentOn: "2026-11-01", Payee: "李師傅", Trade: "油漆", Amount: 9000})
	tc.do(http.MethodPut, contactPath, store.CrewContactInput{Name: "李師傅"}, http.StatusOK, nil)
	tc.anonymous().do(http.MethodGet, "/api/share/"+link.Token, nil, http.StatusOK, &view)
	if view.Statement.CrewName != "李師傅" || view.Statement.UnpaidTotal != 9000 || len(view.Statement.Cases) != 1 {
		t.Fatalf("renamed statement = %+v", view.Statement)
	}

	tc.do(http.MethodDelete, contactPath, nil, http.StatusNoContent, nil)
	tc.anonymous().do(http.MethodGet, "/api/share/"+link.Token, nil, http.StatusNotFound, nil)
}

func mustMarshal(t *testing.T, value any) []byte {
	t.Helper()
	encoded, err := json.Marshal(value)
	if err != nil {
		t.Fatal(err)
	}
	return encoded
}
