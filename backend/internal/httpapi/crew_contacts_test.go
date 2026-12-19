package httpapi

import (
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestCrewContactsCreateEditDelete(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.anonymous().do(http.MethodGet, "/api/crew-contacts", nil, http.StatusUnauthorized, nil)
	tc.anonymous().do(http.MethodPost, "/api/crew-contacts/import", nil, http.StatusUnauthorized, nil)
	tc.login()

	var contacts []store.CrewContact
	tc.do(http.MethodGet, "/api/crew-contacts", nil, http.StatusOK, &contacts)
	if len(contacts) != 0 {
		t.Fatalf("empty directory = %+v", contacts)
	}

	tc.do(http.MethodPost, "/api/crew-contacts", store.CrewContactInput{Name: "  "}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, "/api/crew-contacts", map[string]any{"name": "阿明", "extra": 1}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, "/api/crew-contacts", store.CrewContactInput{Name: "阿明", Trades: []string{"1", "2", "3", "4", "5", "6"}}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, "/api/crew-contacts", store.CrewContactInput{Name: "阿明", Note: strings.Repeat("字", 501)}, http.StatusBadRequest, nil)

	var ming store.CrewContact
	tc.do(http.MethodPost, "/api/crew-contacts", store.CrewContactInput{
		Name: " 阿明 ", Trades: []string{" 水電 ", "", "冷氣", "水電"}, Phone: " 0912-345-678 ", LineID: " aming ", Note: " 週日不接 ",
	}, http.StatusCreated, &ming)
	if ming.ID == 0 || ming.Name != "阿明" || fmt.Sprint(ming.Trades) != "[水電 冷氣]" || ming.Phone != "0912-345-678" || ming.LineID != "aming" || ming.Note != "週日不接" {
		t.Fatalf("created = %+v", ming)
	}
	var errBody map[string]string
	tc.do(http.MethodPost, "/api/crew-contacts", store.CrewContactInput{Name: "阿明"}, http.StatusBadRequest, &errBody)
	if errBody["message"] != "通訊錄已經有同名的師傅" {
		t.Fatalf("duplicate message = %+v", errBody)
	}

	var chen store.CrewContact
	tc.do(http.MethodPost, "/api/crew-contacts", store.CrewContactInput{Name: "陳師傅"}, http.StatusCreated, &chen)
	if chen.Trades == nil || len(chen.Trades) != 0 {
		t.Fatalf("trades should be an empty list: %+v", chen)
	}
	tc.do(http.MethodPut, fmt.Sprintf("/api/crew-contacts/%d", chen.ID), store.CrewContactInput{Name: "阿明"}, http.StatusBadRequest, nil)
	tc.do(http.MethodPut, fmt.Sprintf("/api/crew-contacts/%d", chen.ID), store.CrewContactInput{Name: "陳師傅", Trades: []string{"泥作"}}, http.StatusOK, &chen)
	if fmt.Sprint(chen.Trades) != "[泥作]" {
		t.Fatalf("updated = %+v", chen)
	}
	tc.do(http.MethodPut, "/api/crew-contacts/999999", store.CrewContactInput{Name: "x"}, http.StatusNotFound, nil)
	tc.do(http.MethodGet, "/api/crew-contacts/999999", nil, http.StatusNotFound, nil)

	tc.do(http.MethodDelete, fmt.Sprintf("/api/crew-contacts/%d", chen.ID), nil, http.StatusNoContent, nil)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/crew-contacts/%d", chen.ID), nil, http.StatusNotFound, nil)
	tc.do(http.MethodGet, "/api/crew-contacts", nil, http.StatusOK, &contacts)
	if len(contacts) != 1 || contacts[0].ID != ming.ID {
		t.Fatalf("after delete = %+v", contacts)
	}
}

func TestCrewContactHistoryAndPayments(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	home := tc.newCase("王宅")
	office := tc.newCase("林辦公室")
	assign := func(caseID int64, input store.CrewAssignmentInput) store.CrewAssignment {
		var assignment store.CrewAssignment
		tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", caseID), input, http.StatusCreated, &assignment)
		return assignment
	}
	assign(home, store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", StartsOn: "2026-11-01", EndsOn: "2026-11-03"})
	assign(office, store.CrewAssignmentInput{Trade: "冷氣", CrewName: "明哥", CrewPhone: "0912 345 678", StartsOn: "2026-12-11"})
	assign(home, store.CrewAssignmentInput{Trade: "泥作", CrewName: "陳師傅", StartsOn: "2026-12-01"})

	expense := func(caseID int64, payee string, amount int64, paid bool) {
		tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/expenses", caseID),
			store.ExpenseInput{SpentOn: "2026-12-01", Payee: payee, Trade: "水電", Amount: amount, Paid: paid}, http.StatusCreated, nil)
	}
	expense(home, "阿明", 30000, true)
	expense(home, "阿明", 5000, false)
	expense(office, "阿明", 12000, true)
	expense(home, "陳師傅", 8000, true)

	var ming store.CrewContact
	tc.do(http.MethodPost, "/api/crew-contacts", store.CrewContactInput{Name: "阿明", Trades: []string{"水電"}, Phone: "0912-345-678"}, http.StatusCreated, &ming)
	if ming.LastWorkedOn != "2026-12-11" || ming.CaseCount != 2 {
		t.Fatalf("contact summary = %+v", ming)
	}

	var detail store.CrewContactDetail
	tc.do(http.MethodGet, fmt.Sprintf("/api/crew-contacts/%d", ming.ID), nil, http.StatusOK, &detail)
	if len(detail.Assignments) != 2 || detail.Assignments[0].CaseName != "林辦公室" || detail.Assignments[0].Trade != "冷氣" ||
		detail.Assignments[1].StartsOn != "2026-11-01" || detail.Assignments[1].EndsOn != "2026-11-03" {
		t.Fatalf("assignments = %+v", detail.Assignments)
	}
	if detail.PaidTotal != 42000 || detail.UnpaidTotal != 5000 || len(detail.Payments) != 2 {
		t.Fatalf("payments = %+v", detail)
	}
	for _, payment := range detail.Payments {
		if payment.CaseID == home && (payment.Paid != 30000 || payment.Unpaid != 5000) {
			t.Fatalf("home payment = %+v", payment)
		}
	}
}

func TestCrewContactsImportFromSchedule(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	home := tc.newCase("王宅")
	assign := func(input store.CrewAssignmentInput) {
		tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", home), input, http.StatusCreated, nil)
	}
	assign(store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", CrewPhone: "0912-000-000", StartsOn: "2026-11-01"})
	assign(store.CrewAssignmentInput{Trade: "冷氣", CrewName: "阿明", StartsOn: "2026-12-11"})
	assign(store.CrewAssignmentInput{Trade: "泥作", CrewName: "陳師傅", StartsOn: "2026-12-01"})
	assign(store.CrewAssignmentInput{Trade: "木作", CrewName: "小林", CrewPhone: "0933111222", StartsOn: "2026-12-02"})
	assign(store.CrewAssignmentInput{Trade: "油漆", StartsOn: "2026-12-20"})

	tc.do(http.MethodPost, "/api/crew-contacts", store.CrewContactInput{Name: "陳大哥", Phone: "0933-111-222"}, http.StatusCreated, nil)
	tc.do(http.MethodPost, "/api/crew-contacts", store.CrewContactInput{Name: "陳師傅", Note: "自己建的"}, http.StatusCreated, nil)

	var result store.CrewImportResult
	tc.do(http.MethodPost, "/api/crew-contacts/import", nil, http.StatusOK, &result)
	if result.Imported != 1 {
		t.Fatalf("imported = %+v", result)
	}
	var contacts []store.CrewContact
	tc.do(http.MethodGet, "/api/crew-contacts", nil, http.StatusOK, &contacts)
	byName := map[string]store.CrewContact{}
	for _, contact := range contacts {
		byName[contact.Name] = contact
	}
	ming, ok := byName["阿明"]
	if len(contacts) != 3 || !ok || fmt.Sprint(ming.Trades) != "[冷氣 水電]" || ming.Phone != "0912-000-000" {
		t.Fatalf("contacts = %+v", contacts)
	}
	if byName["陳師傅"].Note != "自己建的" || byName["陳大哥"].LastWorkedOn != "2026-12-02" {
		t.Fatalf("existing contacts changed or unmatched: %+v", contacts)
	}

	tc.do(http.MethodPost, "/api/crew-contacts/import", nil, http.StatusOK, &result)
	if result.Imported != 0 {
		t.Fatalf("second import = %+v", result)
	}
}

func TestCrewContactListsAnAssignmentOnceWhenNameAliasAndPhoneAllMatch(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	home := tc.newCase("王宅")
	var ming store.CrewContact
	tc.do(http.MethodPost, "/api/crew-contacts", store.CrewContactInput{Name: "阿明", Trades: []string{"水電"}, Phone: "0912-345-678"}, http.StatusCreated, &ming)
	tc.do(http.MethodPost, fmt.Sprintf("/api/crew-contacts/%d/aliases", ming.ID), store.CrewAliasInput{Alias: "明哥"}, http.StatusOK, &ming)
	for _, input := range []store.CrewAssignmentInput{
		{Trade: "水電", CrewName: "阿明", CrewPhone: "0912345678", StartsOn: "2026-11-01"},
		{Trade: "冷氣", CrewName: "明哥", CrewPhone: "0912 345 678", StartsOn: "2026-11-05"},
		{Trade: "木作", CrewName: "小林", CrewPhone: "0912-345-678", StartsOn: "2026-11-09"},
	} {
		tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", home), input, http.StatusCreated, nil)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/expenses", home),
		store.ExpenseInput{SpentOn: "2026-11-02", Payee: "明哥", Trade: "冷氣", Amount: 9000, Paid: true}, http.StatusCreated, nil)

	var detail store.CrewContactDetail
	tc.do(http.MethodGet, fmt.Sprintf("/api/crew-contacts/%d", ming.ID), nil, http.StatusOK, &detail)
	if len(detail.Assignments) != 3 || detail.Assignments[0].Trade != "木作" || detail.Assignments[2].Trade != "水電" {
		t.Fatalf("assignments = %+v", detail.Assignments)
	}
	if detail.PaidTotal != 9000 || len(detail.Payments) != 1 {
		t.Fatalf("payments = %+v", detail)
	}
	var contacts []store.CrewContact
	tc.do(http.MethodGet, "/api/crew-contacts", nil, http.StatusOK, &contacts)
	if len(contacts) != 1 || contacts[0].CaseCount != 1 || contacts[0].LastWorkedOn != "2026-11-09" {
		t.Fatalf("contacts = %+v", contacts)
	}
}
