package httpapi

import (
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) remindQuote(id int64, wantStatus int) store.Quote {
	tc.t.Helper()
	var quote store.Quote
	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/reminded", id), nil, wantStatus, &quote)
	return quote
}

func TestQuoteReminderIsRecordedForDesignerOnly(t *testing.T) {
	tc := newTestClient(t)
	tc.login()
	tc.anonymous().do(http.MethodPost, "/api/quotes/1/reminded", nil, http.StatusUnauthorized, nil)
	tc.remindQuote(999999, http.StatusNotFound)
	caseID, quote := tc.sentQuote("提醒報價")
	if quote.LastRemindedAt != nil {
		t.Fatalf("fresh quote already reminded: %v", quote.LastRemindedAt)
	}

	reminded := tc.remindQuote(quote.ID, http.StatusOK)
	if reminded.LastRemindedAt == nil || !reminded.LastRemindedAt.Equal(*tc.clock) {
		t.Fatalf("reminded at = %v, want %v", reminded.LastRemindedAt, *tc.clock)
	}
	todos := tc.designerTodos(caseID)
	if len(todos) != 1 || todos[0].LastRemindedAt == nil || !todos[0].LastRemindedAt.Equal(*tc.clock) {
		t.Fatalf("designer todos = %+v", todos)
	}

	body := tc.anonymous().rawGet("/api/share/" + quote.ShareToken)
	if strings.Contains(body, "lastRemindedAt") {
		t.Fatalf("client quote view leaks the reminder: %s", body)
	}
	for _, todo := range tc.caseProgressTodos(caseID) {
		if todo.remindedAt != nil {
			t.Fatalf("progress todo kept the reminder: %+v", todo)
		}
	}

	*tc.clock = tc.clock.Add(40 * 24 * time.Hour)
	tc.login()
	if again := tc.remindQuote(quote.ID, http.StatusOK); !again.Expired || !again.LastRemindedAt.Equal(*tc.clock) {
		t.Fatalf("expired quote reminder = %+v", again)
	}

	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/withdraw", quote.ID), nil, http.StatusOK, &quote)
	if quote.LastRemindedAt != nil {
		t.Fatalf("withdrawn quote kept reminder %v", quote.LastRemindedAt)
	}
	tc.remindQuote(quote.ID, http.StatusConflict)
}

func TestClientIntakeReminderOnlyWhileUnfilled(t *testing.T) {
	tc := newTestClient(t)
	tc.login()
	tc.anonymous().do(http.MethodPost, "/api/client-intakes/1/reminded", nil, http.StatusUnauthorized, nil)
	tc.do(http.MethodPost, "/api/client-intakes/999999/reminded", nil, http.StatusNotFound, nil)
	intake := tc.newIntake("王小姐", "")
	if intake.LastRemindedAt != nil {
		t.Fatalf("new intake already reminded: %v", intake.LastRemindedAt)
	}

	var reminded store.ClientIntake
	tc.do(http.MethodPost, fmt.Sprintf("/api/client-intakes/%d/reminded", intake.ID), nil, http.StatusOK, &reminded)
	if reminded.LastRemindedAt == nil || !reminded.LastRemindedAt.Equal(*tc.clock) || reminded.Status != store.IntakeWaiting {
		t.Fatalf("reminded intake = %+v", reminded)
	}
	form := tc.anonymous().rawGet("/api/share/" + intake.Token)
	if strings.Contains(form, "lastRemindedAt") {
		t.Fatalf("intake form leaks the reminder: %s", form)
	}

	tc.anonymous().do(http.MethodPut, "/api/share/"+intake.Token+"/intake", intakeAnswers(), http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/client-intakes/%d/reminded", intake.ID), nil, http.StatusConflict, nil)

	disabled := tc.newIntake("", "")
	tc.do(http.MethodPost, fmt.Sprintf("/api/client-intakes/%d/disable", disabled.ID), nil, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/client-intakes/%d/reminded", disabled.ID), nil, http.StatusConflict, nil)
}
