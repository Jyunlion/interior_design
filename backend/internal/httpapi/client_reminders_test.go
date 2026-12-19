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
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	tc.anonymous().do(http.MethodPost, "/api/quotes/1/reminded", nil, http.StatusUnauthorized, nil)
	tc.remindQuote(999999, http.StatusNotFound)
	caseID, quote := tc.sentQuote("提醒報價")
	if quote.LastRemindedAt != nil {
		t.Fatalf("fresh quote already reminded: %v", quote.LastRemindedAt)
	}

	reminded := tc.remindQuote(quote.ID, http.StatusOK)
	if reminded.LastRemindedAt == nil || !reminded.LastRemindedAt.Equal(*tc.clock) || reminded.RemindCount != 1 {
		t.Fatalf("reminded = %v x%d, want %v x1", reminded.LastRemindedAt, reminded.RemindCount, *tc.clock)
	}
	*tc.clock = tc.clock.Add(time.Hour)
	reminded = tc.remindQuote(quote.ID, http.StatusOK)
	if !reminded.LastRemindedAt.Equal(*tc.clock) || reminded.RemindCount != 2 {
		t.Fatalf("second reminder = %v x%d", reminded.LastRemindedAt, reminded.RemindCount)
	}
	todos := tc.designerTodos(caseID)
	if len(todos) != 1 || todos[0].LastRemindedAt == nil || !todos[0].LastRemindedAt.Equal(*tc.clock) || todos[0].RemindCount != 2 {
		t.Fatalf("designer todos = %+v", todos)
	}

	body := tc.anonymous().rawGet("/api/share/" + quote.ShareToken)
	if strings.Contains(body, "lastRemindedAt") || strings.Contains(body, "remindCount") {
		t.Fatalf("client quote view leaks the reminder: %s", body)
	}
	for _, todo := range tc.caseProgressTodos(caseID) {
		if todo.remindedAt != nil {
			t.Fatalf("progress todo kept the reminder: %+v", todo)
		}
	}

	*tc.clock = tc.clock.Add(40 * 24 * time.Hour)
	tc.login()
	if again := tc.remindQuote(quote.ID, http.StatusOK); !again.Expired || !again.LastRemindedAt.Equal(*tc.clock) || again.RemindCount != 3 {
		t.Fatalf("expired quote reminder = %+v", again)
	}

	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/withdraw", quote.ID), nil, http.StatusOK, &quote)
	if quote.LastRemindedAt != nil || quote.RemindCount != 0 {
		t.Fatalf("withdrawn quote kept reminder %v x%d", quote.LastRemindedAt, quote.RemindCount)
	}
	tc.remindQuote(quote.ID, http.StatusConflict)
}

func TestClientIntakeReminderOnlyWhileUnfilled(t *testing.T) {
	t.Parallel()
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
	if reminded.LastRemindedAt == nil || !reminded.LastRemindedAt.Equal(*tc.clock) || reminded.Status != store.IntakeWaiting || reminded.RemindCount != 1 {
		t.Fatalf("reminded intake = %+v", reminded)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/client-intakes/%d/reminded", intake.ID), nil, http.StatusOK, &reminded)
	if reminded.RemindCount != 2 {
		t.Fatalf("second intake reminder count = %d", reminded.RemindCount)
	}
	form := tc.anonymous().rawGet("/api/share/" + intake.Token)
	if strings.Contains(form, "lastRemindedAt") || strings.Contains(form, "remindCount") {
		t.Fatalf("intake form leaks the reminder: %s", form)
	}

	tc.anonymous().do(http.MethodPut, "/api/share/"+intake.Token+"/intake", intakeAnswers(), http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/client-intakes/%d/reminded", intake.ID), nil, http.StatusConflict, nil)

	disabled := tc.newIntake("", "")
	tc.do(http.MethodPost, fmt.Sprintf("/api/client-intakes/%d/disable", disabled.ID), nil, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/client-intakes/%d/reminded", disabled.ID), nil, http.StatusConflict, nil)
}

func (tc *testClient) remindChangeOrder(id int64, wantStatus int) store.ChangeOrder {
	tc.t.Helper()
	var order store.ChangeOrder
	tc.do(http.MethodPost, fmt.Sprintf("/api/change-orders/%d/reminded", id), nil, wantStatus, &order)
	return order
}

func TestChangeOrderReminderIsCountedForDesignerOnly(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	tc.anonymous().do(http.MethodPost, "/api/change-orders/1/reminded", nil, http.StatusUnauthorized, nil)
	tc.remindChangeOrder(999999, http.StatusNotFound)
	caseID := tc.newCase("提醒變更單")
	var order store.ChangeOrder
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/change-orders", caseID), map[string]any{
		"title": "追加插座", "replyDays": 1, "extraDays": 3, "items": []map[string]any{item("水電", "插座", "個", 1000, 1500)},
	}, http.StatusCreated, &order)
	tc.remindChangeOrder(order.ID, http.StatusConflict)
	tc.do(http.MethodPost, fmt.Sprintf("/api/change-orders/%d/send", order.ID), nil, http.StatusOK, &order)
	if order.LastRemindedAt != nil || order.RemindCount != 0 {
		t.Fatalf("fresh change order already reminded: %+v", order)
	}

	*tc.clock = tc.clock.Add(3 * 24 * time.Hour)
	tc.login()
	first := tc.remindChangeOrder(order.ID, http.StatusOK)
	*tc.clock = tc.clock.Add(time.Hour)
	second := tc.remindChangeOrder(order.ID, http.StatusOK)
	if first.RemindCount != 1 || second.RemindCount != 2 || second.LastRemindedAt == nil || !second.LastRemindedAt.Equal(*tc.clock) {
		t.Fatalf("reminders = %+v then %+v", first, second)
	}
	todos := tc.designerTodos(caseID)
	if len(todos) != 1 || !todos[0].Overdue || todos[0].RemindCount != 2 || todos[0].ExtraDays != 3 || !todos[0].LastRemindedAt.Equal(*tc.clock) {
		t.Fatalf("designer todos = %+v", todos)
	}

	share := tc.anonymous().rawGet("/api/share/" + order.ShareToken)
	if strings.Contains(share, "lastRemindedAt") || strings.Contains(share, "remindCount") {
		t.Fatalf("client change order view leaks the reminder: %s", share)
	}
	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &link)
	progress := tc.anonymous().rawGet("/api/share/" + link.Token)
	if strings.Contains(progress, "lastRemindedAt") || strings.Contains(progress, "remindCount") {
		t.Fatalf("progress view leaks the reminder: %s", progress)
	}

	tc.do(http.MethodPost, fmt.Sprintf("/api/change-orders/%d/withdraw", order.ID), nil, http.StatusOK, &order)
	if order.LastRemindedAt != nil || order.RemindCount != 0 {
		t.Fatalf("withdrawn change order kept reminder %+v", order)
	}
	tc.remindChangeOrder(order.ID, http.StatusConflict)

	tc.do(http.MethodPost, fmt.Sprintf("/api/change-orders/%d/send", order.ID), nil, http.StatusOK, &order)
	tc.anonymous().do(http.MethodPost, "/api/share/"+order.ShareToken+"/confirm", map[string]string{"name": "業主"}, http.StatusOK, nil)
	tc.remindChangeOrder(order.ID, http.StatusConflict)
}
