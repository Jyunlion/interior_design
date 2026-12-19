package httpapi

import (
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) remindAcceptance(caseID int64, wantStatus int) store.SelectionsReminder {
	tc.t.Helper()
	var reminder store.SelectionsReminder
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/acceptance-reminded", caseID), nil, wantStatus, &reminder)
	return reminder
}

func (tc *testClient) remindSettlement(id int64, wantStatus int) store.SettlementRecord {
	tc.t.Helper()
	var record store.SettlementRecord
	tc.do(http.MethodPost, fmt.Sprintf("/api/settlements/%d/reminded", id), nil, wantStatus, &record)
	return record
}

func (tc *testClient) laterDays(days int) {
	tc.t.Helper()
	*tc.clock = tc.clock.Add(time.Duration(days) * 24 * time.Hour)
	tc.login()
}

func TestAcceptanceReminderWaitsForFixesAndClearsWhenReopened(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	tc.anonymous().do(http.MethodPost, "/api/cases/1/acceptance-reminded", nil, http.StatusUnauthorized, nil)
	tc.remindAcceptance(999999, http.StatusNotFound)
	caseID := tc.newCase("提醒驗收")
	tc.remindAcceptance(caseID, http.StatusConflict)

	door := tc.punchItem(caseID, store.PunchItemInput{Location: "主臥", Description: "門關不緊"})
	tile := tc.punchItem(caseID, store.PunchItemInput{Location: "客浴", Description: "磁磚空心"})
	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/acceptance-link", caseID), nil, http.StatusOK, &link)
	tc.remindAcceptance(caseID, http.StatusConflict)

	tc.laterDays(2)
	tc.do(http.MethodPost, fmt.Sprintf("/api/punch-items/%d/fixed", door.ID), nil, http.StatusOK, nil)
	tc.laterDays(1)
	var fixedTile store.PunchItem
	tc.do(http.MethodPost, fmt.Sprintf("/api/punch-items/%d/fixed", tile.ID), nil, http.StatusOK, &fixedTile)
	tc.laterDays(4)
	todo := todoOfKind(t, tc.designerTodos(caseID), todoAcceptance)
	if todo.Since == nil || !todo.Since.Equal(*fixedTile.FixedAt) || todo.WaitingDays != 4 || todo.FixedCount != 2 || todo.Token != link.Token || todo.LastRemindedAt != nil {
		t.Fatalf("acceptance todo before reminding = %+v", todo)
	}

	first := tc.remindAcceptance(caseID, http.StatusOK)
	*tc.clock = tc.clock.Add(time.Hour)
	second := tc.remindAcceptance(caseID, http.StatusOK)
	if first.RemindCount != 1 || second.RemindCount != 2 || second.LastRemindedAt == nil || !second.LastRemindedAt.Equal(*tc.clock) {
		t.Fatalf("reminders = %+v then %+v", first, second)
	}
	todo = todoOfKind(t, tc.designerTodos(caseID), todoAcceptance)
	if todo.RemindCount != 2 || !todo.LastRemindedAt.Equal(*tc.clock) {
		t.Fatalf("acceptance todo after reminding = %+v", todo)
	}
	assertNoReminderData(t, "acceptance link", tc.anonymous().rawGet("/api/share/"+link.Token))
	var progress shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &progress)
	assertNoReminderData(t, "progress link", tc.anonymous().rawGet("/api/share/"+progress.Token))
	assertNoReminderData(t, "case", tc.rawGet(fmt.Sprintf("/api/cases/%d", caseID)))

	tc.do(http.MethodPost, fmt.Sprintf("/api/punch-items/%d/reopen", tile.ID), nil, http.StatusOK, nil)
	tc.remindAcceptance(caseID, http.StatusConflict)
	tc.do(http.MethodPost, fmt.Sprintf("/api/punch-items/%d/fixed", tile.ID), nil, http.StatusOK, nil)
	todo = todoOfKind(t, tc.designerTodos(caseID), todoAcceptance)
	if todo.LastRemindedAt != nil || todo.RemindCount != 0 || todo.WaitingDays != 0 {
		t.Fatalf("reopened punch item kept the reminder: %+v", todo)
	}
	tc.remindAcceptance(caseID, http.StatusOK)
	extra := tc.punchItem(caseID, store.PunchItemInput{Description: "踢腳板脫落"})
	tc.do(http.MethodPost, fmt.Sprintf("/api/punch-items/%d/fixed", extra.ID), nil, http.StatusOK, nil)
	if todo := todoOfKind(t, tc.designerTodos(caseID), todoAcceptance); todo.RemindCount != 0 || todo.FixedCount != 3 {
		t.Fatalf("new punch item kept the reminder: %+v", todo)
	}

	tc.remindAcceptance(caseID, http.StatusOK)
	signature, _ := signaturePNG(t)
	tc.anonymous().do(http.MethodPost, "/api/share/"+link.Token+"/confirm", map[string]string{"name": "王先生", "signature": signature}, http.StatusOK, nil)
	tc.remindAcceptance(caseID, http.StatusConflict)
	share, err := tc.store.AcceptanceShare(t.Context(), caseID)
	if err != nil || share.LastRemindedAt != nil || share.RemindCount != 0 {
		t.Fatalf("signed acceptance kept the reminder: %+v %v", share, err)
	}
}

func TestAcceptanceWithoutPunchItemsWaitsFromTheLink(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("沒有缺失")
	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/acceptance-link", caseID), nil, http.StatusOK, &link)
	sharedAt := *tc.clock
	tc.laterDays(3)
	todo := todoOfKind(t, tc.designerTodos(caseID), todoAcceptance)
	if todo.Since == nil || !todo.Since.Equal(sharedAt) || todo.WaitingDays != 3 || todo.FixedCount != 0 {
		t.Fatalf("acceptance todo = %+v", todo)
	}
	if reminder := tc.remindAcceptance(caseID, http.StatusOK); reminder.RemindCount != 1 {
		t.Fatalf("reminder = %+v", reminder)
	}
}

func TestSettlementReminderIsCountedAndClearedOnRefreshAndSign(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	tc.anonymous().do(http.MethodPost, "/api/settlements/1/reminded", nil, http.StatusUnauthorized, nil)
	tc.remindSettlement(999999, http.StatusNotFound)
	caseID, record := tc.pendingSettlementCase()

	tc.laterDays(4)
	first := tc.remindSettlement(record.ID, http.StatusOK)
	*tc.clock = tc.clock.Add(time.Hour)
	second := tc.remindSettlement(record.ID, http.StatusOK)
	if first.RemindCount != 1 || second.RemindCount != 2 || second.LastRemindedAt == nil || !second.LastRemindedAt.Equal(*tc.clock) {
		t.Fatalf("reminders = %+v then %+v", first, second)
	}
	var overview store.SettlementOverview
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/settlement", caseID), nil, http.StatusOK, &overview)
	if overview.Latest == nil || overview.Latest.RemindCount != 2 {
		t.Fatalf("settlement overview = %+v", overview.Latest)
	}
	todo := todoOfKind(t, tc.designerTodos(caseID), todoSettlement)
	if todo.RemindCount != 2 || !todo.LastRemindedAt.Equal(*tc.clock) || todo.WaitingDays != 4 || todo.Amount != 40000 {
		t.Fatalf("settlement todo = %+v", todo)
	}
	assertNoReminderData(t, "settlement link", tc.anonymous().rawGet("/api/share/"+record.ShareToken))
	var progress shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &progress)
	assertNoReminderData(t, "progress link", tc.anonymous().rawGet("/api/share/"+progress.Token))

	tc.approvedChangeOrder(caseID, "追加層板", 1000, 5000)
	tc.remindSettlement(record.ID, http.StatusConflict)
	var refreshed store.SettlementRecord
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/settlement", caseID), nil, http.StatusOK, &refreshed)
	if refreshed.ID != record.ID || refreshed.LastRemindedAt != nil || refreshed.RemindCount != 0 {
		t.Fatalf("refreshed settlement kept the reminder: %+v", refreshed)
	}
	if again := tc.remindSettlement(record.ID, http.StatusOK); again.RemindCount != 1 {
		t.Fatalf("refreshed settlement reminder count = %d, want 1", again.RemindCount)
	}

	tc.anonymous().do(http.MethodPost, "/api/share/"+record.ShareToken+"/confirm", map[string]string{"name": "王先生"}, http.StatusOK, nil)
	tc.remindSettlement(record.ID, http.StatusConflict)
	var signed store.SettlementOverview
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/settlement", caseID), nil, http.StatusOK, &signed)
	if signed.Latest.ConfirmedAt == nil || signed.Latest.LastRemindedAt != nil || signed.Latest.RemindCount != 0 {
		t.Fatalf("signed settlement kept the reminder: %+v", signed.Latest)
	}
}
