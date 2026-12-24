package httpapi

import (
	"encoding/json"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"sync"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) quote(id int64) store.Quote {
	tc.t.Helper()
	var quote store.Quote
	tc.do(http.MethodGet, fmt.Sprintf("/api/quotes/%d", id), nil, http.StatusOK, &quote)
	return quote
}

func (tc *testClient) nextVersion(id int64) store.Quote {
	tc.t.Helper()
	var draft store.Quote
	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/next-version", id), nil, http.StatusCreated, &draft)
	return draft
}

func (tc *testClient) repriceQuote(id int64, items ...map[string]any) store.Quote {
	tc.t.Helper()
	var quote store.Quote
	tc.do(http.MethodPut, fmt.Sprintf("/api/quotes/%d", id), map[string]any{"items": items}, http.StatusOK, &quote)
	return quote
}

func (tc *testClient) readAndSignQuote(token string) {
	tc.t.Helper()
	client := tc.anonymous()
	seen := []string{client.shareView(token).Fingerprint}
	client.do(http.MethodPost, "/api/share/"+token+"/confirm", map[string]any{"name": "陳小姐", "seen": seen}, http.StatusOK, nil)
}

func (tc *testClient) quoteOpens(caseID, quoteID int64) int {
	tc.t.Helper()
	var opens []store.LinkOpen
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/link-opens", caseID), nil, http.StatusOK, &opens)
	for _, open := range opens {
		if open.Kind == store.ShareQuote && open.TargetID == quoteID {
			return open.OpenCount
		}
	}
	return 0
}

func plannedAmounts(view shareView) []int64 {
	if view.Installments == nil {
		return nil
	}
	amounts := make([]int64, len(view.Installments.Lines))
	for i, line := range view.Installments.Lines {
		amounts[i] = line.Amount
	}
	return amounts
}

func TestSentQuoteBecomesTheNextVersion(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("改版宅")
	cabinet := cabinetItem("系統櫃 高櫃", 8, 240)
	cabinet["unitCost"], cabinet["space"], cabinet["note"], cabinet["listDetail"] = 271828, "主臥", "含五金", "主臥 240 cm"
	items := []map[string]any{cabinet, item("水電", "配線", "式", 1000, 100000)}
	first := tc.draftQuoteVersion(caseID, items...)
	tc.do(http.MethodPut, fmt.Sprintf("/api/quotes/%d", first.ID), map[string]any{"items": items, "terms": "保固一年", "discount": 1000}, http.StatusOK, nil)
	tc.setMilestones(caseID, first.Total-1000-50000, 50000)
	first = tc.quoteAction(first.ID, "send", http.StatusOK)
	client := tc.anonymous()
	before := client.shareView(first.ShareToken)
	asked := client.ask(first.ShareToken, "可以分四期嗎？", http.StatusCreated)
	tc.do(http.MethodPost, fmt.Sprintf("/api/client-requests/%d/decline", asked.Questions.Items[0].ID), store.ClientRequestReplyInput{Reply: "可以"}, http.StatusOK, nil)

	second := tc.nextVersion(first.ID)
	if second.Version != 2 || second.Status != store.QuoteDraft || second.Total != first.Total || second.Discount != 1000 || !strings.Contains(second.Terms, "保固一年") || second.ReplacesVersion != 1 || !slices.Equal(second.ReplacedIDs, []int64{first.ID}) {
		t.Fatalf("version 2 = %+v", second)
	}
	carried, original := fmt.Sprintf("%+v", second.Items), fmt.Sprintf("%+v", first.Items)
	if carried != original {
		t.Fatalf("carried items = %s\nwant %s", carried, original)
	}
	if again := tc.nextVersion(first.ID); again.ID != second.ID {
		t.Fatalf("a repeated tap opened quote %d, want %d", again.ID, second.ID)
	}
	tc.repriceQuote(second.ID, cabinet, item("油漆", "乳膠漆", "坪", 10000, 2000))

	revising := client.shareView(first.ShareToken)
	if revising.Quote.Status != store.QuoteSuperseded || revising.Quote.Total != first.Total || len(revising.Quote.Items) != 2 || revising.QuoteRevision == nil || *revising.QuoteRevision != (shareQuoteRevision{}) {
		t.Fatalf("the old link while the designer edits = %+v, revision %+v", revising.Quote, revising.QuoteRevision)
	}
	if !slices.Equal(plannedAmounts(revising), plannedAmounts(before)) || len(plannedAmounts(before)) != 2 {
		t.Fatalf("installments shown = %v, want the sent %v", plannedAmounts(revising), plannedAmounts(before))
	}
	if !revising.Questions.CanAsk {
		t.Fatal("the client cannot ask while the quote is being changed")
	}
	tc.confirmQuoteLink(first.ShareToken, http.StatusConflict)
	if summary := tc.listedCases()[caseID]; summary.ClientTodos != 0 || summary.QuoteOpened {
		t.Fatalf("still waiting for the client: %+v", summary)
	}
	if old := tc.quote(first.ID); old.Status != store.QuoteSuperseded || old.Newer == nil || old.Newer.ID != second.ID || old.Newer.Status != store.QuoteDraft {
		t.Fatalf("version 1 for the designer = %+v", old)
	}

	second = tc.quoteAction(second.ID, "send", http.StatusOK)
	stale := client.shareView(first.ShareToken)
	if stale.QuoteRevision == nil || *stale.QuoteRevision != (shareQuoteRevision{LatestVersion: 2, LatestToken: second.ShareToken}) || stale.Questions.CanAsk {
		t.Fatalf("the old link after sending = %+v, questions %+v", stale.QuoteRevision, stale.Questions)
	}
	client.ask(first.ShareToken, "還可以問嗎", http.StatusConflict)
	if opens := tc.quoteOpens(caseID, second.ID); opens != 0 || tc.listedCases()[caseID].QuoteOpened {
		t.Fatalf("opening version 1 counts as reading version 2: %d", opens)
	}

	_, body := client.shareGet("/api/share/" + second.ShareToken)
	if strings.Contains(body, "unitCost") || strings.Contains(body, "271828") || strings.Contains(body, "replacedIds") {
		t.Fatalf("the client link leaks designer data: %s", body)
	}
	var shown shareView
	if err := json.Unmarshal([]byte(body), &shown); err != nil {
		t.Fatal(err)
	}
	diff := shown.Quote.VersionDiff
	if diff == nil || diff.PreviousVersion != 1 || len(diff.Added) != 1 || len(diff.Removed) != 1 || len(diff.Changed) != 0 || diff.TotalDelta != -80000 {
		t.Fatalf("diff = %+v", diff)
	}
	if shown.QuoteRevision != nil || shown.Quote.ReplacesVersion != 1 || len(shown.Questions.Items) != 1 || shown.Questions.Items[0].Reply != "可以" {
		t.Fatalf("version 2 = %+v, questions %+v", shown.Quote, shown.Questions)
	}
	if opens := tc.quoteOpens(caseID, second.ID); opens != 1 || !tc.listedCases()[caseID].QuoteOpened {
		t.Fatalf("version 2 opens = %d", opens)
	}
	var requests []store.ClientRequest
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/client-requests", caseID), nil, http.StatusOK, &requests)
	if len(requests) != 1 || requests[0].SourceToken != second.ShareToken {
		t.Fatalf("the reply points to %+v, want version 2", requests)
	}

	tc.quoteAction(first.ID, "send", http.StatusConflict)
	tc.quoteAction(first.ID, "withdraw", http.StatusConflict)
	tc.quoteAction(first.ID, "next-version", http.StatusConflict)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/quotes/%d", second.ID), nil, http.StatusConflict, nil)
	tc.confirmQuoteLink(first.ShareToken, http.StatusConflict)
	tc.readAndSignQuote(second.ShareToken)
	if summary := tc.listedCases()[caseID]; summary.ConfirmedQuoteTotal != second.Total {
		t.Fatalf("contract = %d, want %d", summary.ConfirmedQuoteTotal, second.Total)
	}
	if signed := client.shareView(first.ShareToken).QuoteRevision; signed == nil || !signed.LatestSigned {
		t.Fatalf("the old link after signing = %+v", signed)
	}
	tc.quoteAction(second.ID, "next-version", http.StatusConflict)
}

func TestDroppingAnUnsentVersionRestoresTheSentOne(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID, first := tc.sentQuote("不改了")
	tc.setMilestones(caseID, 16667, 33333)
	draft := tc.nextVersion(first.ID)
	tc.repriceQuote(draft.ID, item("木作", "系統櫃", "式", 1000, 0))
	tc.repriceQuote(draft.ID, item("木作", "系統櫃", "式", 1000, 70001))

	var restored store.Quote
	tc.do(http.MethodDelete, fmt.Sprintf("/api/quotes/%d", draft.ID), nil, http.StatusOK, &restored)
	if restored.ID != first.ID || restored.Status != store.QuoteSent || restored.ShareToken != first.ShareToken || restored.ValidUntil != first.ValidUntil {
		t.Fatalf("restored = %+v", restored)
	}
	tc.do(http.MethodGet, fmt.Sprintf("/api/quotes/%d", draft.ID), nil, http.StatusNotFound, nil)
	if amounts := plannedAmounts(tc.anonymous().shareView(first.ShareToken)); !slices.Equal(amounts, []int64{16667, 33333}) {
		t.Fatalf("installments = %v", amounts)
	}
	tc.do(http.MethodDelete, fmt.Sprintf("/api/quotes/%d", first.ID), nil, http.StatusConflict, nil)
	tc.readAndSignQuote(first.ShareToken)
}

func TestDroppingAVersionKeepsInstallmentsPlannedAgain(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID, first := tc.sentQuote("重排分期")
	tc.setMilestones(caseID, 20000, 30000)
	draft := tc.nextVersion(first.ID)
	tc.repriceQuote(draft.ID, item("木作", "系統櫃", "式", 1000, 100000))
	tc.setMilestones(caseID, 25000, 25000, 50000)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/quotes/%d", draft.ID), nil, http.StatusOK, nil)
	if amounts := plannedAmounts(tc.anonymous().shareView(first.ShareToken)); !slices.Equal(amounts, []int64{12500, 12500, 25000}) {
		t.Fatalf("installments = %v", amounts)
	}
}

func TestWithdrawnQuoteLinksNeverLeadToLaterVersions(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID, first := tc.sentQuote("傳錯人")
	wrongPerson := first.ShareToken
	tc.quoteAction(first.ID, "withdraw", http.StatusOK)
	first = tc.quoteAction(first.ID, "send", http.StatusOK)
	second := tc.quoteAction(tc.nextVersion(first.ID).ID, "send", http.StatusOK)

	deadLink := func(token string) {
		t.Helper()
		status, body := tc.anonymous().shareGet("/api/share/" + token)
		if status != http.StatusNotFound || strings.Contains(body, second.ShareToken) || strings.Contains(body, "系統櫃") {
			t.Fatalf("a withdrawn link answers %d: %s", status, body)
		}
	}
	deadLink(wrongPerson)
	if revision := tc.anonymous().shareView(first.ShareToken).QuoteRevision; revision.LatestToken != second.ShareToken {
		t.Fatalf("version 1 leads to %+v", revision)
	}
	if tc.anonymous().shareView(second.ShareToken); tc.quoteOpens(caseID, second.ID) != 1 {
		t.Fatal("version 2 was not opened")
	}

	withdrawnToken := second.ShareToken
	tc.quoteAction(second.ID, "withdraw", http.StatusOK)
	deadLink(first.ShareToken)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/quotes/%d", second.ID), nil, http.StatusConflict, nil)
	second = tc.quoteAction(second.ID, "send", http.StatusOK)
	if second.Version != 2 || second.ShareToken == withdrawnToken {
		t.Fatalf("resent = %+v", second)
	}
	for _, token := range []string{wrongPerson, first.ShareToken, withdrawnToken} {
		deadLink(token)
	}
	if opens := tc.quoteOpens(caseID, second.ID); opens != 0 || tc.listedCases()[caseID].QuoteOpened {
		t.Fatalf("opens of the withdrawn link count for the resent one: %d", opens)
	}
}

func TestSigningAndRevisingAtOnceLeavesOneOutcome(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	tc.useProductionPool()
	for round := range 6 {
		caseID, first := tc.sentQuote(fmt.Sprintf("同時 %d", round))
		client := tc.anonymous()
		var both sync.WaitGroup
		both.Go(func() {
			client.fetchPost("/api/share/"+first.ShareToken+"/confirm", `{"name":"陳小姐"}`)
		})
		both.Go(func() { tc.fetchPost(fmt.Sprintf("/api/quotes/%d/next-version", first.ID), "") })
		both.Wait()
		var quotes []store.Quote
		tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/quotes", caseID), nil, http.StatusOK, &quotes)
		oldest := quotes[len(quotes)-1]
		if signed := len(quotes) == 1 && oldest.Status == store.QuoteConfirmed; !signed && (len(quotes) != 2 || oldest.Status != store.QuoteSuperseded) {
			t.Fatalf("round %d ended with %+v", round, quotes)
		}
	}
}

func TestLaterVersionsFollowTheChain(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID, contract := tc.sentQuote("連續改版")
	client := tc.anonymous()
	client.ask(contract.ShareToken, "簽約前問的", http.StatusCreated)
	tc.setMilestones(caseID, 20000, 30000)
	tc.readAndSignQuote(contract.ShareToken)

	second := tc.quoteAction(tc.draftQuoteVersion(caseID, item("木作", "系統櫃", "式", 1000, 60000)).ID, "send", http.StatusOK)
	if second.ReplacesVersion != 0 {
		t.Fatalf("a signed version is not replaced before the new one is signed: %+v", second)
	}
	client.ask(second.ShareToken, "第二版的問題", http.StatusCreated)
	third := tc.quoteAction(tc.repriceQuote(tc.nextVersion(second.ID).ID, item("木作", "系統櫃", "式", 1000, 90000)).ID, "send", http.StatusOK)
	client.ask(third.ShareToken, "第三版的問題", http.StatusCreated)
	if shown := client.shareView(second.ShareToken); !slices.Equal(plannedAmounts(shown), []int64{24000, 36000}) || len(shown.Questions.Items) != 1 {
		t.Fatalf("version 2 now shows %v, questions %+v", plannedAmounts(shown), shown.Questions.Items)
	}
	fourth := tc.nextVersion(third.ID)
	if fourth.Version != 4 || !slices.Equal(fourth.ReplacedIDs, []int64{second.ID, third.ID}) {
		t.Fatalf("version 4 = %+v", fourth)
	}
	if revision := client.shareView(second.ShareToken).QuoteRevision; revision.LatestVersion != 3 || revision.LatestToken != third.ShareToken {
		t.Fatalf("version 2 leads to %+v while version 4 is a draft", revision)
	}
	fourth = tc.quoteAction(fourth.ID, "send", http.StatusOK)
	latest := client.shareView(fourth.ShareToken)
	if len(latest.Questions.Items) != 2 || latest.Questions.Items[1].Description != "第二版的問題" {
		t.Fatalf("version 4 questions = %+v", latest.Questions.Items)
	}
	for _, old := range []store.Quote{second, third} {
		if revision := client.shareView(old.ShareToken).QuoteRevision; revision.LatestToken != fourth.ShareToken {
			t.Fatalf("version %d leads to %+v", old.Version, revision)
		}
	}
	if view := client.shareView(contract.ShareToken); view.Quote.Status != store.QuoteConfirmed || view.QuoteRevision != nil {
		t.Fatalf("the signed contract = %+v", view.Quote)
	}
	tc.readAndSignQuote(fourth.ShareToken)
	if payments := tc.milestones(caseID); payments[0].Amount != 36000 || payments[1].Amount != 54000 {
		t.Fatalf("installments after signing = %+v", payments)
	}
}

func TestResentNeedsShowWhatChangedAndCountAsUnread(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("需求重傳")
	client := tc.anonymous()
	token := tc.sentNeeds(caseID, needInput("玄關", "放嬰兒車", store.NeedMust))
	if shown := client.shareView(token).Needs; shown.Previous != nil {
		t.Fatalf("the first list compares with %+v", shown.Previous)
	}
	readOf := func() int {
		t.Helper()
		var opens []store.LinkOpen
		tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/link-opens", caseID), nil, http.StatusOK, &opens)
		if len(opens) == 0 {
			return 0
		}
		return opens[0].OpenCount
	}
	tc.shareNeeds(caseID)
	if readOf() != 1 {
		t.Fatal("sending the same list again forgot that it was read")
	}

	tc.addNeeds(caseID, needInput("廚房", "洗碗機", store.NeedWant))
	if readOf() != 1 {
		t.Fatal("an unsent edit forgot that the list was read")
	}
	tc.shareNeeds(caseID)
	if readOf() != 0 {
		t.Fatal("opening the old list counts as reading the new one")
	}
	tc.addNeeds(caseID, needInput("主臥", "更衣室", store.NeedWant))
	tc.shareNeeds(caseID)
	shown := client.shareView(token).Needs
	if len(shown.Lines) != 3 || len(shown.Previous) != 1 || shown.Previous[0].Text != "放嬰兒車" {
		t.Fatalf("the client compares with %+v, want the list last opened", shown.Previous)
	}
	if readOf() != 1 {
		t.Fatal("the new list was opened but not recorded")
	}
	if confirmed := tc.confirmNeeds(token, store.NeedsReply{}, http.StatusOK); confirmed.Previous != nil {
		t.Fatalf("a confirmed list still compares with %+v", confirmed.Previous)
	}
}

func (tc *testClient) fetchPost(path, body string) {
	response, err := tc.client.Post(tc.server.URL+path, "application/json", strings.NewReader(body))
	if err != nil {
		tc.t.Errorf("POST %s: %v", path, err)
		return
	}
	_ = response.Body.Close()
}
