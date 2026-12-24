package httpapi

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"sync"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

const quickKey = "phone-draft-key-0001"

func (tc *testClient) recordQuick(caseID int64, input store.QuickRecordInput, wantStatus int) store.QuickRecord {
	tc.t.Helper()
	var record store.QuickRecord
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/quick-records", caseID), input, wantStatus, &record)
	return record
}

func (tc *testClient) siteLogs(caseID int64) []store.SiteLog {
	tc.t.Helper()
	var logs []store.SiteLog
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/site-logs", caseID), nil, http.StatusOK, &logs)
	return logs
}

func quickCounts(tc *testClient, caseID int64) string {
	tc.t.Helper()
	counts := []int{}
	for _, list := range []string{"expenses", "todos", "punch-items", "site-logs"} {
		var rows []map[string]any
		tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/%s", caseID, list), nil, http.StatusOK, &rows)
		counts = append(counts, len(rows))
	}
	return fmt.Sprint(counts)
}

func TestQuickRecordSentAgainAfterALostAnswerIsStoredOnce(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("大安陳宅")
	receipt, crack, site := tc.uploadPhoto(caseID), tc.uploadPhoto(caseID), tc.uploadPhoto(caseID)
	inputs := map[string]store.QuickRecordInput{
		"expense": {Key: quickKey + "expense", Expense: &store.ExpenseInput{SpentOn: "2026-12-01", Payee: "五金行", Amount: 320, Paid: true, PhotoIDs: []int64{receipt.ID}}},
		"todo":    {Key: quickKey + "todo", Todo: &store.TodoInput{Title: "問磁磚"}},
		"punch":   {Key: quickKey + "punch", PunchItem: &store.PunchItemInput{Location: "主臥", Description: "刮傷", PhotoIDs: []int64{crack.ID}}},
		"log":     {Key: quickKey + "log", SiteLog: &store.SiteLogInput{LogDate: "2026-12-01", PhotoIDs: []int64{site.ID}}},
	}
	for name, input := range inputs {
		first := tc.recordQuick(caseID, input, http.StatusOK)
		again := tc.recordQuick(caseID, input, http.StatusOK)
		if first.ID == 0 || first != again || first.Changed || first.AddedToLog {
			t.Fatalf("%s: the second answer should repeat the first: %+v then %+v", name, first, again)
		}
	}
	if counts := quickCounts(tc, caseID); counts != "[1 1 1 1]" {
		t.Fatalf("each kind should be stored once: %s", counts)
	}
	if log := tc.siteLogs(caseID)[0]; log.Summary != "現場照片" || len(log.PhotoIDs) != 1 {
		t.Fatalf("a log with only photos should be named: %+v", log)
	}
}

func TestQuickRecordSentTwiceAtOnceIsStoredOnce(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("大安陳宅")
	input := store.QuickRecordInput{Key: quickKey, Expense: &store.ExpenseInput{SpentOn: "2026-12-01", Payee: "五金行", Amount: 320, Paid: true}}
	var wg sync.WaitGroup
	ids := make([]int64, 5)
	for i := range ids {
		wg.Go(func() {
			record, err := tc.store.RecordQuick(context.Background(), caseID, input)
			if err != nil {
				t.Errorf("record quick: %v", err)
			}
			ids[i] = record.ID
		})
	}
	wg.Wait()
	for _, id := range ids {
		if id == 0 || id != ids[0] {
			t.Fatalf("every answer should name the same expense: %v", ids)
		}
	}
	if counts := quickCounts(tc, caseID); counts != "[1 0 0 0]" {
		t.Fatalf("two tabs should store one expense: %s", counts)
	}
}

func TestQuickRecordTellsWhenTheKeptOneIsDifferent(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("大安陳宅")
	send := func(amount int64) store.QuickRecord {
		return tc.recordQuick(caseID, store.QuickRecordInput{Key: quickKey, Expense: &store.ExpenseInput{SpentOn: "2026-12-01", Payee: "五金行", Amount: amount, Paid: true}}, http.StatusOK)
	}
	first, edited := send(300), send(3000)
	if edited.ID != first.ID || !edited.Changed {
		t.Fatalf("an edited retry must say that the earlier content was kept: %+v then %+v", first, edited)
	}
	if counts := quickCounts(tc, caseID); counts != "[1 0 0 0]" {
		t.Fatalf("an edited retry must not store a second expense: %s", counts)
	}
	tc.do(http.MethodDelete, fmt.Sprintf("/api/expenses/%d", first.ID), nil, http.StatusNoContent, nil)
	send(300)
	if counts := quickCounts(tc, caseID); counts != "[0 0 0 0]" {
		t.Fatalf("a late retry must not bring back a deleted expense: %s", counts)
	}
}

func TestQuickLogsOfOneDayGrowTheSameLog(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("大安陳宅")
	var written store.SiteLog
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/site-logs", caseID), store.SiteLogInput{LogDate: "2026-12-01", Summary: "早上放樣", StopReason: "weather"}, http.StatusCreated, &written)
	photo := tc.uploadPhoto(caseID)
	record := tc.recordQuick(caseID, store.QuickRecordInput{Key: quickKey + "a", SiteLog: &store.SiteLogInput{LogDate: "2026-12-01", Summary: "早上放樣\n水電到場\n", ConcealedWork: true, PhotoIDs: []int64{photo.ID}}}, http.StatusOK)
	if record.ID != written.ID || !record.AddedToLog {
		t.Fatalf("the note should join the log of the day: %+v", record)
	}
	logs := tc.siteLogs(caseID)
	if len(logs) != 1 || logs[0].Summary != "早上放樣\n水電到場" || !logs[0].ConcealedWork || logs[0].StopReason != "weather" || len(logs[0].PhotoIDs) != 1 {
		t.Fatalf("the note should be added and everything else kept: %+v", logs)
	}

	other := tc.newCase("信義林宅")
	tc.recordQuick(other, store.QuickRecordInput{Key: quickKey + "b", SiteLog: &store.SiteLogInput{LogDate: "2026-12-01", PhotoIDs: []int64{tc.uploadPhoto(other).ID}}}, http.StatusOK)
	tc.recordQuick(other, store.QuickRecordInput{Key: quickKey + "c", SiteLog: &store.SiteLogInput{LogDate: "2026-12-01", Summary: "拆除完成"}}, http.StatusOK)
	if summary := tc.siteLogs(other)[0].Summary; summary != "拆除完成" {
		t.Fatalf("words should replace the placeholder of a photo-only log: %q", summary)
	}
	tc.recordQuick(other, store.QuickRecordInput{Key: quickKey + "d", SiteLog: &store.SiteLogInput{LogDate: "2026-12-02", Summary: "放樣"}}, http.StatusOK)
	if logs := tc.siteLogs(other); len(logs) != 2 {
		t.Fatalf("another day needs its own log: %+v", logs)
	}
}

func TestQuickLogsSentTogetherShareOneLog(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("大安陳宅")
	var wg sync.WaitGroup
	for i := range 4 {
		wg.Go(func() {
			input := store.QuickRecordInput{Key: fmt.Sprintf("%s-%d", quickKey, i), SiteLog: &store.SiteLogInput{LogDate: "2026-12-01", Summary: fmt.Sprintf("第 %d 件事", i)}}
			if _, err := tc.store.RecordQuick(context.Background(), caseID, input); err != nil {
				t.Errorf("record quick log: %v", err)
			}
		})
	}
	wg.Wait()
	logs := tc.siteLogs(caseID)
	if len(logs) != 1 || strings.Count(logs[0].Summary, "\n") != 3 {
		t.Fatalf("four notes should make one log of four lines: %+v", logs)
	}
}

func TestQuickRecordRefusals(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.anonymous().do(http.MethodPost, "/api/cases/1/quick-records", store.QuickRecordInput{Key: quickKey}, http.StatusUnauthorized, nil)
	tc.login()
	caseID := tc.newCase("大安陳宅")
	todo := &store.TodoInput{Title: "問磁磚"}
	tc.recordQuick(caseID+99, store.QuickRecordInput{Key: quickKey, Todo: todo}, http.StatusNotFound)
	for name, input := range map[string]store.QuickRecordInput{
		"no key":          {Todo: todo},
		"nothing":         {Key: quickKey},
		"two things":      {Key: quickKey, Todo: todo, PunchItem: &store.PunchItemInput{Description: "刮傷"}},
		"no title":        {Key: quickKey, Todo: &store.TodoInput{}},
		"empty log":       {Key: quickKey, SiteLog: &store.SiteLogInput{LogDate: "2026-12-01"}},
		"unproven hidden": {Key: quickKey, SiteLog: &store.SiteLogInput{LogDate: "2026-12-01", Summary: "防水", ConcealedWork: true}},
		"foreign photo":   {Key: quickKey, PunchItem: &store.PunchItemInput{Description: "刮傷", PhotoIDs: []int64{999}}},
	} {
		t.Log(name)
		tc.recordQuick(caseID, input, http.StatusBadRequest)
	}
	tc.recordQuick(caseID, store.QuickRecordInput{Key: quickKey, Todo: todo}, http.StatusOK)
	if counts := quickCounts(tc, caseID); counts != "[0 1 0 0]" {
		t.Fatalf("a refused try must not use up the key: %s", counts)
	}
}

func TestExpensePayeesListTheUsualOnesFirst(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	first, second := tc.newCase("大安陳宅"), tc.newCase("信義林宅")
	pay := func(caseID int64, payee, trade, spentOn string) {
		tc.addExpense(caseID, store.ExpenseInput{SpentOn: spentOn, Payee: payee, Trade: trade, Amount: 100, Paid: true, PaidOn: spentOn})
	}
	pay(first, "阿明", "水電", "2026-11-20")
	pay(first, "順發五金行", "", "2026-11-01")
	pay(second, "順發五金行", "木作", "2026-11-02")
	pay(second, "很久以前的店", "", "2024-01-02")
	var payees []store.ExpensePayee
	tc.do(http.MethodGet, "/api/expense-payees", nil, http.StatusOK, &payees)
	if fmt.Sprint(payees) != "[{順發五金行 木作 2} {阿明 水電 1}]" {
		t.Fatalf("the payees used most in the last year come first: %+v", payees)
	}
}
