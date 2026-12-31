package httpapi

import (
	"fmt"
	"net/http"
	"net/url"
	"slices"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func contractInput(reviewDays int64) store.ConstructionContractInput {
	return store.ConstructionContractInput{ReviewDays: reviewDays, PayDays: 7, DelayBasisPoints: 10, DelayCapPercent: 10, ClientAddress: "台北市通訊路 8 號",
		Clauses: []domain.ContractClause{{Title: "工程範圍", Body: "依報價單施工。"}, {Title: "保固", Body: "驗收後開始保固。"}}}
}

func (tc *testClient) contractCase(client string) int64 {
	tc.t.Helper()
	tc.saveContactStudio()
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": client + "宅", "clientName": client, "clientPhone": "0911222333", "address": "台北市施工路 1 號",
		"startOn": "2027-01-04", "finishOn": "2027-03-31", "warrantyMonths": 12, "offWeekdays": []int{0, 6}}, http.StatusCreated, &c)
	tc.confirmedQuoteVersion(c.ID, item("木作", "系統櫃", "式", 1000, 100000))
	tc.setMilestones(c.ID, 20000, 60000, 20000)
	return c.ID
}

func (tc *testClient) contractAction(id int64, action string, wantStatus int) store.ConstructionContract {
	tc.t.Helper()
	var contract store.ConstructionContract
	var out any
	if wantStatus < http.StatusBadRequest {
		out = &contract
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/construction-contracts/%d/%s", id, action), nil, wantStatus, out)
	return contract
}

func (tc *testClient) startContract(caseID int64) store.ConstructionContract {
	tc.t.Helper()
	var contract store.ConstructionContract
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/construction-contracts", caseID), nil, http.StatusCreated, &contract)
	return contract
}

func (tc *testClient) editContract(id int64, input store.ConstructionContractInput, wantStatus int) {
	tc.t.Helper()
	tc.do(http.MethodPut, fmt.Sprintf("/api/construction-contracts/%d", id), input, wantStatus, nil)
}

func (tc *testClient) sentContract(caseID, reviewDays int64) store.ConstructionContract {
	tc.t.Helper()
	draft := tc.startContract(caseID)
	tc.editContract(draft.ID, contractInput(reviewDays), http.StatusOK)
	return tc.contractAction(draft.ID, "send", http.StatusOK)
}

func TestContractDraftIsFilledFromTheCase(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	bare := tc.newCase("還沒簽報價")
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/construction-contracts", bare), nil, http.StatusConflict, nil)

	caseID := tc.contractCase("周小姐")
	tc.approvedChangeOrder(caseID, "加做吊櫃", 1000, 5000)
	draft := tc.startContract(caseID)
	facts := draft.Facts
	if draft.Status != store.DocumentDraft || draft.Version != 1 || draft.ReviewDays != 7 || draft.PayDays != 7 || len(draft.Clauses) != len(domain.DefaultContractClauses) || draft.ClientAddress != "" {
		t.Fatalf("draft = %+v", draft)
	}
	if facts.Studio.Name != "林設計" || facts.Client != (store.ContractParty{Name: "周小姐", Phone: "0911222333"}) || facts.SiteAddress != "台北市施工路 1 號" ||
		facts.StartOn != "2027-01-04" || facts.FinishOn != "2027-03-31" || facts.WarrantyMonths != 12 || !slices.Equal(facts.OffWeekdays, []int{0, 6}) {
		t.Fatalf("facts = %+v", facts)
	}
	if facts.QuoteVersion != 1 || facts.QuoteTotal != 100000 || facts.SignedChanges != 5000 || facts.Total != 105000 || len(facts.Installments) != 3 || facts.Installments[0].After != domain.BillingTriggerQuoteConfirmed {
		t.Fatalf("contract money = %+v", facts)
	}
	kinds := []store.FinalKind{}
	for _, attachment := range facts.Attachments {
		kinds = append(kinds, attachment.Kind)
	}
	if !slices.Equal(kinds, []store.FinalKind{store.FinalQuote, store.FinalChangeOrders}) {
		t.Fatalf("attachments = %+v", facts.Attachments)
	}
	if again := tc.startContract(caseID); again.ID != draft.ID {
		t.Fatalf("starting twice made contract %d, want %d", again.ID, draft.ID)
	}
	var renamed store.CaseWithSummary
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", caseID), nil, http.StatusOK, &renamed)
	renamed.FinishOn = "2027-04-30"
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d", caseID), updateCaseRequest{CaseInput: renamed.CaseInput, FinishChangeReason: "延後"}, http.StatusOK, nil)
	var reread store.ConstructionContract
	tc.do(http.MethodGet, fmt.Sprintf("/api/construction-contracts/%d", draft.ID), nil, http.StatusOK, &reread)
	if reread.Facts.FinishOn != "2027-04-30" {
		t.Fatalf("draft keeps an old finish day %q", reread.Facts.FinishOn)
	}
	tc.contractAction(draft.ID, "send", http.StatusOK)
	renamed.FinishOn, renamed.ClientName = "2027-05-31", "別人"
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d", caseID), updateCaseRequest{CaseInput: renamed.CaseInput, FinishChangeReason: "延後"}, http.StatusOK, nil)
	tc.do(http.MethodGet, fmt.Sprintf("/api/construction-contracts/%d", draft.ID), nil, http.StatusOK, &reread)
	if reread.Facts.FinishOn != "2027-04-30" || reread.Facts.Client.Name != "周小姐" {
		t.Fatalf("sent contract followed the case: %+v", reread.Facts)
	}
}

func TestContractIsCheckedBeforeSending(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.caseWithConfirmedQuote(100000)
	draft := tc.startContract(caseID)
	tc.contractAction(draft.ID, "send", http.StatusBadRequest)
	tc.saveContactStudio()
	tc.contractAction(draft.ID, "send", http.StatusBadRequest)
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d", caseID), map[string]any{"name": "周宅", "clientName": "周小姐"}, http.StatusOK, nil)
	tc.setMilestones(caseID, 50000, 40000)
	tc.contractAction(draft.ID, "send", http.StatusBadRequest)
	tc.setMilestones(caseID, 50000, 49999)
	for name, breakIt := range map[string]func(*store.ConstructionContractInput){
		"no clause":      func(input *store.ConstructionContractInput) { input.Clauses = nil },
		"empty clause":   func(input *store.ConstructionContractInput) { input.Clauses[0].Body = " " },
		"no title":       func(input *store.ConstructionContractInput) { input.Clauses[0].Title = "" },
		"no payment day": func(input *store.ConstructionContractInput) { input.PayDays = 0 },
	} {
		input := contractInput(7)
		breakIt(&input)
		tc.editContract(draft.ID, input, http.StatusOK)
		if contract := tc.contractAction(draft.ID, "send", http.StatusBadRequest); contract.ID != 0 {
			t.Fatalf("%s was sent", name)
		}
	}
	for name, breakIt := range map[string]func(*store.ConstructionContractInput){
		"review days": func(input *store.ConstructionContractInput) { input.ReviewDays = 61 },
		"cap":         func(input *store.ConstructionContractInput) { input.DelayCapPercent = 101 },
		"rate":        func(input *store.ConstructionContractInput) { input.DelayBasisPoints = -1 },
		"long body":   func(input *store.ConstructionContractInput) { input.Clauses[0].Body = strings.Repeat("字", 1001) },
		"many clauses": func(input *store.ConstructionContractInput) {
			input.Clauses = slices.Repeat([]domain.ContractClause{{Title: "一", Body: "二"}}, 21)
		},
	} {
		input := contractInput(7)
		breakIt(&input)
		t.Log(name)
		tc.editContract(draft.ID, input, http.StatusBadRequest)
	}
	tc.editContract(draft.ID, contractInput(7), http.StatusOK)
	sent := tc.contractAction(draft.ID, "send", http.StatusOK)
	tc.editContract(draft.ID, contractInput(7), http.StatusConflict)
	if again := tc.contractAction(draft.ID, "send", http.StatusOK); again.ShareToken != sent.ShareToken || again.SignableFrom != sent.SignableFrom {
		t.Fatalf("sending twice changed the contract: %+v", again)
	}
}

func TestContractOpensForSigningAfterItsReviewPeriod(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.contractCase("周小姐")
	sent := tc.sentContract(caseID, 3)
	if sent.SignableFrom != "2026-12-05" {
		t.Fatalf("signable from %q, want the day after three full days", sent.SignableFrom)
	}
	shown := tc.sharedView(sent.ShareToken)
	if shown.ConstructionContract == nil || shown.ConstructionContract.SignableFrom != sent.SignableFrom || shown.ConstructionContract.QuoteToken == "" || shown.Questions == nil || !shown.Questions.CanAsk {
		t.Fatalf("client view = %+v", shown.ConstructionContract)
	}
	for _, installment := range shown.ConstructionContract.Facts.Installments {
		if installment.ExpectedOn != "" {
			t.Fatalf("client sees the planning day of %+v", installment)
		}
	}
	if count := tc.caseDetailSummary(caseID).ClientRemindsDue; count != 0 {
		t.Fatalf("reminders due on the first day = %d", count)
	}
	tc.laterDays(3)
	tc.signAgreement(sent.ShareToken, http.StatusConflict)
	if count := tc.caseDetailSummary(caseID).ClientRemindsDue; count != 0 {
		t.Fatalf("reminders due during the review period = %d", count)
	}
	tc.laterDays(1)
	if count := tc.caseDetailSummary(caseID).ClientRemindsDue; count != 1 {
		t.Fatalf("reminders due after the review period = %d", count)
	}
	tc.anonymous().do(http.MethodPost, "/api/share/"+sent.ShareToken+"/confirm", map[string]string{"name": "周小姐"}, http.StatusBadRequest, nil)
	tc.signAgreement(sent.ShareToken, http.StatusOK)
	tc.signAgreement(sent.ShareToken, http.StatusConflict)
	signed := tc.sharedView(sent.ShareToken)
	if signed.ConstructionContract.Status != store.DocumentConfirmed || signed.ConstructionContract.ConfirmedBy != "周小姐" || signed.Questions.CanAsk {
		t.Fatalf("signed view = %+v", signed.ConstructionContract)
	}
	tc.contractAction(sent.ID, "withdraw", http.StatusConflict)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/construction-contracts/%d", sent.ID), nil, http.StatusConflict, nil)

	tc.approvedChangeOrder(caseID, "加做吊櫃", 1000, 5000)
	tc.confirmedQuoteVersion(caseID, item("木作", "系統櫃", "式", 1000, 200000))
	if after := tc.sharedView(sent.ShareToken).ConstructionContract; after.Facts.Total != 100000 || after.QuoteOutdated || after.Status != store.DocumentConfirmed {
		t.Fatalf("signed contract changed: %+v", after)
	}
}

func TestContractWithoutReviewPeriodCanBeSignedTheSameDay(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	sent := tc.sentContract(tc.contractCase("周小姐"), 0)
	if sent.SignableFrom != "2026-12-01" {
		t.Fatalf("signable from %q", sent.SignableFrom)
	}
	tc.signAgreement(sent.ShareToken, http.StatusOK)
}

func TestContractFollowsTheNewestSignedQuote(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.contractCase("周小姐")
	sent := tc.sentContract(caseID, 0)
	tc.confirmedQuoteVersion(caseID, item("木作", "系統櫃", "式", 1000, 120000))
	tc.signAgreement(sent.ShareToken, http.StatusConflict)
	if view := tc.sharedView(sent.ShareToken); !view.ConstructionContract.QuoteOutdated {
		t.Fatal("client is not told that the quote changed")
	}
	next := tc.startContract(caseID)
	if next.Version != 2 || next.ClientAddress != "台北市通訊路 8 號" || next.Facts.QuoteVersion != 2 || next.Facts.Total != 120000 {
		t.Fatalf("second version = %+v", next)
	}
	next = tc.contractAction(next.ID, "send", http.StatusOK)
	old := tc.sharedView(sent.ShareToken).ConstructionContract
	if !old.Superseded || old.LatestVersion != 2 || old.LatestToken != next.ShareToken {
		t.Fatalf("old link = %+v", old)
	}
	tc.signAgreement(sent.ShareToken, http.StatusConflict)
	tc.contractAction(sent.ID, "reminded", http.StatusConflict)
	tc.contractAction(next.ID, "stop", http.StatusOK)
	tc.anonymous().do(http.MethodGet, "/api/share/"+next.ShareToken, nil, http.StatusNotFound, nil)
}

func TestWithdrawnContractIsADraftAgain(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.contractCase("周小姐")
	sent := tc.sentContract(caseID, 7)
	tc.contractAction(sent.ID, "reminded", http.StatusOK)
	tc.setMilestones(caseID, 50000, 50000)
	draft := tc.contractAction(sent.ID, "withdraw", http.StatusOK)
	if draft.Status != store.DocumentDraft || draft.SentAt != nil || draft.SignableFrom != "" || draft.ShareToken != "" || draft.RemindCount != 0 || len(draft.Facts.Installments) != 2 {
		t.Fatalf("withdrawn contract = %+v", draft)
	}
	tc.anonymous().do(http.MethodGet, "/api/share/"+sent.ShareToken, nil, http.StatusNotFound, nil)
	tc.laterDays(1)
	if again := tc.contractAction(sent.ID, "send", http.StatusOK); again.SignableFrom != "2026-12-10" || again.ShareToken == sent.ShareToken {
		t.Fatalf("sent again = %+v", again)
	}
	tc.do(http.MethodDelete, fmt.Sprintf("/api/construction-contracts/%d", sent.ID), nil, http.StatusNoContent, nil)
}

func TestTheNextContractReusesTheWordingNotTheClientAddress(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	first := tc.contractCase("周小姐")
	draft := tc.startContract(first)
	tc.editContract(draft.ID, contractInput(5), http.StatusOK)
	second := tc.contractCase("吳先生")
	unsentDefaults := tc.startContract(second)
	if unsentDefaults.ReviewDays != 7 {
		t.Fatalf("a draft that was never sent became the default: %+v", unsentDefaults)
	}
	tc.do(http.MethodDelete, fmt.Sprintf("/api/construction-contracts/%d", unsentDefaults.ID), nil, http.StatusNoContent, nil)
	tc.contractAction(draft.ID, "send", http.StatusOK)
	next := tc.startContract(second)
	if next.ReviewDays != 5 || len(next.Clauses) != 2 || next.Clauses[0].Body != "依報價單施工。" || next.ClientAddress != "" || next.Facts.Client.Name != "吳先生" {
		t.Fatalf("next contract = %+v", next)
	}
}

func TestContractQuestionsHoldTheReminder(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.contractCase("周小姐")
	sent := tc.sentContract(caseID, 0)
	tc.laterDays(4)
	var todos []designerClientTodo
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/client-todos", caseID), nil, http.StatusOK, &todos)
	if len(todos) != 1 || todos[0].Kind != todoContract || todos[0].TargetID != sent.ID || todos[0].Amount != 100000 || todos[0].SignFrom != "2026-12-01" {
		t.Fatalf("client todos = %+v", todos)
	}
	tc.anonymous().do(http.MethodPost, "/api/share/"+sent.ShareToken+"/requests", map[string]any{"description": "保固怎麼算？", "name": "周小姐"}, http.StatusCreated, nil)
	summary := tc.caseDetailSummary(caseID)
	if summary.OpenContractQuestions != 1 || summary.ClientRemindsDue != 0 {
		t.Fatalf("summary with an open question = %+v", summary)
	}
}

func TestSignedContractIsOnTheProgressLinkAndInRecentActivity(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.contractCase("周小姐")
	sent := tc.sentContract(caseID, 0)
	var progress shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &progress)
	open := tc.sharedView(progress.Token).Progress
	if open.ConstructionContract != nil || len(open.Todos) != 1 || open.Todos[0].Kind != todoContract || open.Todos[0].Token != sent.ShareToken {
		t.Fatalf("progress before signing: %+v %+v", open.ConstructionContract, open.Todos)
	}
	tc.signAgreement(sent.ShareToken, http.StatusOK)
	signed := tc.sharedView(progress.Token).Progress
	if signed.ConstructionContract == nil || signed.ConstructionContract.Total != 100000 || signed.ConstructionContract.Token != sent.ShareToken || len(signed.Todos) != 0 {
		t.Fatalf("progress after signing: %+v %+v", signed.ConstructionContract, signed.Todos)
	}
	var activities []store.Activity
	tc.do(http.MethodGet, "/api/activity", nil, http.StatusOK, &activities)
	if !slices.ContainsFunc(activities, func(activity store.Activity) bool {
		return activity.Kind == store.ActivityContractSigned && activity.By == "周小姐" && activity.Title == "工程合約書第 1 版 NT$ 100,000"
	}) {
		t.Fatalf("activities = %+v", activities)
	}
	for _, words := range []string{"工程合約書", "保固", "周小姐"} {
		var found store.SearchResults
		tc.do(http.MethodGet, "/api/search?q="+url.QueryEscape(words), nil, http.StatusOK, &found)
		if !slices.ContainsFunc(found.Groups, func(group store.SearchGroup) bool {
			return group.Kind == store.SearchConstructionContract && group.Hits[0].ID == sent.ID
		}) {
			t.Fatalf("search for %s = %+v", words, found.Groups)
		}
	}
}

func TestFirstContractOfACaseIgnoresTheSampleCase(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	tc.saveContactStudio()
	sample := tc.sentContract(tc.createSample(), 23)

	got := tc.startContract(tc.contractCase("真的業主"))

	if got.ReviewDays == sample.ReviewDays {
		t.Fatalf("the real contract starts from the sample: %d review days", got.ReviewDays)
	}
}
