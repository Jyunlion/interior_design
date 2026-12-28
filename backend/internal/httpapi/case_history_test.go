package httpapi

import (
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) history(caseID int64) store.CaseHistory {
	tc.t.Helper()
	var history store.CaseHistory
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/history", caseID), nil, http.StatusOK, &history)
	return history
}

func historyLinesOf(history store.CaseHistory) []string {
	lines := make([]string, len(history.Events))
	for i, event := range history.Events {
		line := string(event.Kind) + " " + event.Who + " " + event.What
		if event.Amount != nil {
			line += fmt.Sprintf(" %d", *event.Amount)
		}
		if event.Signature != nil {
			line += " +signature"
		}
		if event.Times > 1 {
			line += fmt.Sprintf(" x%d", event.Times)
		}
		for _, note := range []string{event.Detail, event.Later, event.Unknown, event.PrivateNote} {
			if note != "" {
				line += " | " + note
			}
		}
		lines[i] = line
	}
	return lines
}

func (tc *testClient) later(pause time.Duration) {
	*tc.clock = tc.clock.Add(pause)
}

func (tc *testClient) assertHistory(caseID int64, newestFirst ...string) store.CaseHistory {
	tc.t.Helper()
	history := tc.history(caseID)
	got, want := strings.Join(historyLinesOf(history), "\n"), strings.Join(newestFirst, "\n")
	if got != want {
		tc.t.Fatalf("history =\n%s\n\nwant\n%s", got, want)
	}
	return history
}

func TestCaseHistoryIsForTheDesignerOnly(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	path := fmt.Sprintf("/api/cases/%d/history", caseID)
	tc.anonymous().do(http.MethodGet, path, nil, http.StatusUnauthorized, nil)
	tc.do(http.MethodGet, "/api/cases/999999/history", nil, http.StatusNotFound, nil)
	if empty := tc.history(caseID); empty.Events == nil || len(empty.Events) != 0 || empty.CaseName != "王宅" {
		t.Fatalf("history of a new case = %+v", empty)
	}
}

func TestCaseHistoryTellsWhoAgreedToWhichVersion(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	quote := tc.draftQuoteVersion(caseID, item("木作", "系統櫃", "式", 1000, 500000))
	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/send", quote.ID), nil, http.StatusOK, &quote)
	client := tc.anonymous()
	tc.later(time.Hour)
	client.shareView(quote.ShareToken)
	tc.later(time.Hour)
	client.shareView(quote.ShareToken)
	signature, _ := signaturePNG(t)
	tc.later(time.Hour)
	client.do(http.MethodPost, "/api/share/"+quote.ShareToken+"/confirm", map[string]string{"name": "王太太", "signature": signature}, http.StatusOK, nil)

	tc.later(time.Hour)
	next := tc.draftQuoteVersion(caseID, item("木作", "系統櫃", "式", 1000, 520000))
	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/send", next.ID), nil, http.StatusOK, &next)
	tc.later(time.Hour)
	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/withdraw", next.ID), nil, http.StatusOK, nil)
	tc.later(time.Hour)
	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/send", next.ID), nil, http.StatusOK, &next)
	tc.later(time.Hour)
	client.do(http.MethodPost, "/api/share/"+next.ShareToken+"/confirm", map[string]string{"name": "王先生"}, http.StatusOK, nil)

	signed := tc.assertHistory(caseID,
		"confirmed 王先生 按了確認：第 2 版報價 520000",
		"sent 設計師 送出第 2 版報價 | 沒有記到傳到 LINE、複製連結或被打開。",
		"link_closed 設計師 收回第 2 版報價",
		"sent 設計師 送出第 2 版報價 | 這次送出後收回來改過，當時的內容沒有留下，只查得到最後的版本。",
		"confirmed 王太太 簽名同意第 1 版報價 500000 +signature | 後來業主又確認了第 2 版報價",
		"opened 拿到連結的人 第一次打開第 1 版報價 x2",
		"sent 設計師 送出第 1 版報價",
	).Events[4]
	if signed.Document == nil || signed.Document.ID != quote.ID || signed.Signature.Kind != store.SignQuote || signed.Signature.ID != quote.ID || len(signed.Lines) != 1 || *signed.Lines[0].Amount != 500000 {
		t.Fatalf("signed version = %+v", signed)
	}
}

func TestCaseHistoryOfMoneyRefusalsAndCrews(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	tc.confirmedQuoteVersion(caseID, item("木作", "系統櫃", "式", 1000, 500000))
	client := tc.anonymous()

	tc.later(time.Hour)
	var order store.ChangeOrder
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/change-orders", caseID), map[string]any{"title": "追加插座", "items": []map[string]any{item("水電", "插座", "個", 1000, 1500)}}, http.StatusCreated, &order)
	tc.do(http.MethodPost, fmt.Sprintf("/api/change-orders/%d/send", order.ID), nil, http.StatusOK, &order)
	tc.later(time.Hour)
	client.do(http.MethodPost, "/api/share/"+order.ShareToken+"/reject", rejectRequest{Name: "王先生", Reason: "先不要"}, http.StatusOK, nil)

	milestones := tc.setMilestones(caseID, 300000, 200000)
	first := fmt.Sprintf("/api/payments/%d", milestones[0].ID)
	var requested store.PaymentMilestone
	tc.later(time.Hour)
	tc.do(http.MethodPost, first+"/request", nil, http.StatusOK, nil)
	tc.later(time.Hour)
	tc.do(http.MethodPost, first+"/withdraw", nil, http.StatusOK, nil)
	tc.later(time.Hour)
	tc.do(http.MethodPost, first+"/request", nil, http.StatusOK, &requested)
	tc.later(time.Hour)
	client.do(http.MethodPost, "/api/share/"+requested.ShareToken+"/transfer", transferInput(300000, "2026-12-01", "54321"), http.StatusCreated, nil)
	tc.later(time.Hour)
	tc.do(http.MethodPost, first+"/paid", store.PaymentInput{PaidAmount: 300000, PaidOn: "2026-12-01"}, http.StatusOK, nil)

	tc.later(time.Hour)
	token := tc.crewLink(caseID, "水電")
	tc.later(time.Hour)
	tc.anonymous().do(http.MethodPost, "/api/share/"+token+"/confirm", confirmRequest{Name: "阿明", Seen: []string{tc.shownPage(token)}}, http.StatusOK, nil)

	tc.assertHistory(caseID,
		"date_confirmed 水電師傅 確認進場日期 2026/12/14～12/18",
		"opened 水電師傅 第一次打開水電師傅的進場連結",
		"paid 設計師 記下收到：工程款（第 1 期） 300000 | 收款日 2026/12/01",
		"transfer 業主 回報已匯款：工程款（第 1 期） 300000 | 匯款日 2026/12/01，末五碼 54321，業主寫：國泰轉帳",
		"billed 設計師 請款：工程款（第 1 期） 300000",
		"bill_withdrawn 設計師 收回請款單「工程款（第 1 期）」",
		"billed 設計師 送出請款單「工程款（第 1 期）」 | 這次請款後來收回，當時的金額沒有留下。",
		"refused 王先生 不同意變更單 #1 追加插座 1500 | 原因：先不要",
		"sent 設計師 送出變更單 #1 追加插座 | 沒有記到傳到 LINE、複製連結或被打開。",
		"confirmed 業主 按了確認：第 1 版報價 500000",
		"sent 設計師 送出第 1 版報價 | 沒有記到傳到 LINE、複製連結或被打開。",
	)
	body := tc.read(fmt.Sprintf("/api/cases/%d/history", caseID))
	for _, private := range []string{"0911222333", "agreedPay", "costPrice", "unitCost"} {
		if strings.Contains(body, private) {
			t.Errorf("the history holds %s", private)
		}
	}
}

func TestCaseHistoryKeepsWhyACrewAskedToMove(t *testing.T) {
	t.Parallel()
	for name, move := range map[string]func(tc *testClient, visit int64){
		"taking the crew's dates": func(tc *testClient, visit int64) {
			tc.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/reschedule/accept", visit), nil, http.StatusOK, nil)
		},
		"moving the later trades along": func(tc *testClient, visit int64) {
			var plan store.CrewShiftPlan
			tc.do(http.MethodGet, fmt.Sprintf("/api/schedule/%d/shift?startsOn=2026-12-21&endsOn=2026-12-25", visit), nil, http.StatusOK, &plan)
			tc.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/shift", visit), store.CrewShiftInput{StartsOn: "2026-12-21", EndsOn: "2026-12-25", Picked: []int64{}, Version: plan.Version}, http.StatusOK, nil)
		},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			tc := newTestClient(t)
			tc.login()
			caseID := tc.newCase("改期的案子")
			token := tc.crewLink(caseID, "水電")
			crew := tc.anonymous()
			crew.do(http.MethodPost, "/api/share/"+token+"/confirm", confirmRequest{Name: "阿明", Seen: []string{tc.shownPage(token)}}, http.StatusOK, nil)
			crew.do(http.MethodPost, "/api/share/"+token+"/reschedule", store.CrewRescheduleInput{Name: "阿明", StartsOn: "2026-12-21", EndsOn: "2026-12-25", Reason: "材料未到"}, http.StatusOK, nil)
			var visits []store.CrewAssignment
			tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/schedule", caseID), nil, http.StatusOK, &visits)
			tc.later(time.Hour)
			move(tc, visits[0].ID)
			for _, event := range tc.history(caseID).Events {
				if event.Kind == store.EventDateChanged {
					if event.Detail != "水電師傅要求改期" || event.PrivateNote != "材料未到" {
						t.Errorf("moved = %+v", event)
					}
					return
				}
			}
			t.Error("the move is not in the history")
		})
	}
}

func TestCaseHistoryQueryCountDoesNotGrow(t *testing.T) {
	t.Parallel()
	tc, counter := newQueryCountingTestClient(t)
	tc.login()
	caseID, sample := tc.newCase("王宅"), tc.createSample()
	queries := func(id int64) int64 {
		before := counter.count.Load()
		tc.history(id)
		return counter.count.Load() - before
	}
	if empty, full := queries(caseID), queries(sample); empty != full || full > 40 {
		t.Fatalf("an empty case ran %d queries, the sample case %d", empty, full)
	}
	kinds := map[store.EventKind]int{}
	for _, event := range tc.history(sample).Events {
		kinds[event.Kind]++
	}
	for _, kind := range []store.EventKind{store.EventConfirmed, store.EventSent, store.EventOpened, store.EventBilled, store.EventPaid} {
		if kinds[kind] == 0 {
			t.Errorf("the sample case shows no %s", kind)
		}
	}
}
