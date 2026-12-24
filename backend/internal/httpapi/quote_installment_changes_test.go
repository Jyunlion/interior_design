package httpapi

import (
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) planInstallments(caseID int64, inputs ...store.MilestoneInput) []store.PaymentMilestone {
	tc.t.Helper()
	var payments paymentsResponse
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d/payments", caseID), paymentsRequest{Milestones: inputs}, http.StatusOK, &payments)
	return payments.Milestones
}

func installmentChangesOf(quote store.Quote) *domain.QuoteInstallmentDiff {
	if quote.VersionDiff == nil {
		return nil
	}
	return quote.VersionDiff.Installments
}

func TestNextVersionListsChangedInstallments(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID, first := tc.sentQuote("分期比較")
	planned := tc.planInstallments(caseID, store.MilestoneInput{Name: "簽約", Amount: 15000}, store.MilestoneInput{Name: "木作", Amount: 20000}, store.MilestoneInput{Name: "完工", Amount: 15000})
	tc.do(http.MethodPut, fmt.Sprintf("/api/payments/%d/trigger", planned[2].ID), store.MilestoneTriggerInput{Kind: domain.BillingTriggerAccepted}, http.StatusOK, nil)

	second := tc.nextVersion(first.ID)
	if changes := installmentChangesOf(second); changes != nil {
		t.Fatalf("an untouched copy changed installments: %+v", changes)
	}
	second = tc.repriceQuote(second.ID, item("木作", "系統櫃", "式", 1000, 100000))
	if changes := installmentChangesOf(second); changes == nil || changes.Rescaled != 3 || len(changes.Changed)+len(changes.Added)+len(changes.Removed) != 0 {
		t.Fatalf("only the total changed, installments = %+v", changes)
	}

	tc.planInstallments(caseID, store.MilestoneInput{Name: "簽約", Amount: 20000}, store.MilestoneInput{Name: "木作", Amount: 40000}, store.MilestoneInput{Name: "油漆", Amount: 10000}, store.MilestoneInput{Name: "完工", Amount: 30000})
	second = tc.quoteAction(second.ID, "send", http.StatusOK)
	client := tc.anonymous()
	check := func(when string, quote store.Quote) {
		t.Helper()
		changes := installmentChangesOf(quote)
		if changes == nil || len(changes.Changed) != 1 || len(changes.Added) != 1 || len(changes.Removed) != 0 || changes.Rescaled != 2 {
			t.Fatalf("%s: installments = %+v", when, changes)
		}
		if signing := changes.Changed[0]; signing.Before.Amount != 15000 || signing.Before.Percent != 30 || signing.After.Amount != 20000 || signing.After.Percent != 20 || changes.Added[0].Name != "油漆" || changes.Added[0].Number != 3 {
			t.Fatalf("%s: installments = %+v", when, changes)
		}
	}
	check("designer", second)
	check("client", *client.shareView(second.ShareToken).Quote)
	if old := client.shareView(first.ShareToken); !slices.Equal(plannedAmounts(old), []int64{15000, 20000, 15000}) || old.Installments.Lines[2].Expected == nil || old.Installments.Lines[2].Expected.After != domain.BillingTriggerAccepted {
		t.Fatalf("version 1 now shows %+v", old.Installments)
	}

	tc.readAndSignQuote(second.ShareToken)
	check("signed", *client.shareView(second.ShareToken).Quote)
	tc.approvedChangeOrder(caseID, "吊櫃", 1000, 5000)
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/request", tc.milestones(caseID)[0].ID), nil, http.StatusOK, nil)
	check("billed", *client.shareView(second.ShareToken).Quote)
}

func TestInstallmentTimingChangesBetweenVersions(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID, first := tc.sentQuote("請款時間")
	planned := tc.setMilestones(caseID, 20000, 30000)
	second := tc.nextVersion(first.ID)
	tc.do(http.MethodPut, fmt.Sprintf("/api/payments/%d/trigger", planned[1].ID), store.MilestoneTriggerInput{Kind: domain.BillingTriggerAccepted}, http.StatusOK, nil)
	second = tc.quoteAction(second.ID, "send", http.StatusOK)
	changes := installmentChangesOf(second)
	if changes == nil || len(changes.Changed) != 1 || changes.Changed[0].Before.After != domain.BillingTriggerNone || changes.Changed[0].After.After != domain.BillingTriggerAccepted {
		t.Fatalf("installments = %+v", changes)
	}
	if old := tc.anonymous().shareView(first.ShareToken).Installments; old.Lines[1].Expected != nil && old.Lines[1].Expected.After != domain.BillingTriggerNone {
		t.Fatalf("version 1 now says %+v", old.Lines[1].Expected)
	}
}

func TestNewVersionOfAContractComparesWithTheCurrentInstallments(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID, contract := tc.sentQuote("簽約後改版")
	tc.setMilestones(caseID, 20000, 30000)
	tc.readAndSignQuote(contract.ShareToken)
	tc.approvedChangeOrder(caseID, "吊櫃", 1000, 10000)

	second := tc.quoteAction(tc.draftQuoteVersion(caseID, item("木作", "系統櫃", "式", 1000, 50000)).ID, "send", http.StatusOK)
	if changes := installmentChangesOf(second); changes != nil {
		t.Fatalf("a signed change order is not a change of this version: %+v", changes)
	}
	third := tc.repriceQuote(tc.nextVersion(second.ID).ID, item("木作", "系統櫃", "式", 1000, 80000))
	if changes := installmentChangesOf(third); changes == nil || changes.Rescaled != 2 || len(changes.Changed) != 0 {
		t.Fatalf("installments = %+v", changes)
	}
	tc.planInstallments(caseID, store.MilestoneInput{Name: "第 1 期", Amount: 40000}, store.MilestoneInput{Name: "第 2 期", Amount: 20000})
	third = tc.quoteAction(third.ID, "send", http.StatusOK)
	if changes := installmentChangesOf(third); changes == nil || len(changes.Changed) != 2 || changes.Changed[0].Before.Amount != 30000 || changes.Changed[0].After.Amount != 60000 || changes.Changed[1].Before.Percent != 60 || changes.Changed[1].After.Percent != 33 {
		t.Fatalf("installments = %+v", changes)
	}
}

func TestDroppedVersionForgetsItsInstallmentChanges(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID, first := tc.sentQuote("退回再改")
	tc.setMilestones(caseID, 20000, 30000)
	second := tc.nextVersion(first.ID)
	tc.setMilestones(caseID, 10000, 40000)
	second = tc.quoteAction(second.ID, "send", http.StatusOK)
	third := tc.nextVersion(second.ID)
	if old := installmentChangesOf(tc.quote(second.ID)); old == nil || len(old.Changed) != 2 {
		t.Fatalf("version 2 while version 3 is a draft = %+v", old)
	}
	tc.do(http.MethodDelete, fmt.Sprintf("/api/quotes/%d", third.ID), nil, http.StatusOK, nil)
	tc.setMilestones(caseID, 20000, 30000)
	if restored := installmentChangesOf(tc.quote(second.ID)); restored != nil {
		t.Fatalf("version 2 again matches version 1, installments = %+v", restored)
	}
}

func TestProgressLinkShowsAQuoteBeingRevised(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID, first := tc.sentQuote("改版中")
	quoteTodos := func() []clientTodo {
		t.Helper()
		return slices.DeleteFunc(tc.progressView(caseID).Progress.Todos, func(todo clientTodo) bool { return todo.Kind != todoQuote })
	}
	stage := func() clientDesignStage { return tc.progressView(caseID).Progress.Stage.Design }
	if todos := quoteTodos(); len(todos) != 1 || todos[0].Revising || stage() != clientQuote {
		t.Fatalf("before revising = %+v, stage %q", todos, stage())
	}
	second := tc.nextVersion(first.ID)
	want := clientTodo{Kind: todoQuote, Title: "報價單 第 1 版", Token: first.ShareToken, Revising: true}
	if todos := quoteTodos(); len(todos) != 1 || fmt.Sprintf("%+v", todos[0]) != fmt.Sprintf("%+v", want) || stage() != clientRevising {
		t.Fatalf("while revising = %+v, stage %q", todos, stage())
	}
	var designer []designerClientTodo
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/client-todos", caseID), nil, http.StatusOK, &designer)
	if summary := tc.listedCases()[caseID]; len(designer) != 0 || summary.ClientTodos != 0 {
		t.Fatalf("the designer is told to wait for the client: %+v, %d", designer, summary.ClientTodos)
	}

	second = tc.quoteAction(second.ID, "send", http.StatusOK)
	if todos := quoteTodos(); len(todos) != 1 || todos[0].Revising || todos[0].Token != second.ShareToken {
		t.Fatalf("after sending version 2 = %+v", todos)
	}
	third := tc.nextVersion(second.ID)
	if todos := quoteTodos(); len(todos) != 1 || !todos[0].Revising || todos[0].Token != second.ShareToken {
		t.Fatalf("while revising version 2 = %+v", todos)
	}
	third = tc.quoteAction(third.ID, "send", http.StatusOK)
	tc.quoteAction(third.ID, "withdraw", http.StatusOK)
	if todos := quoteTodos(); len(todos) != 0 {
		t.Fatalf("a quote taken back closes every link, so nothing is listed: %+v", todos)
	}
}

func TestRevisingAnOutdatedCreditStartsWithTheCurrentOne(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID, quote := tc.creditedDraft("折抵改版", creditPercent(50), 500000)
	tc.setMilestones(caseID, 150000, 300000)
	quote = tc.quoteAction(quote.ID, "send", http.StatusOK)
	tc.signedAgreementFor(caseID, creditPercent(20))

	second := tc.nextVersion(quote.ID)
	wantCredit(t, second, 20000, 480000)
	if second.DesignCreditOutdated || second.VersionDiff.CreditBefore != 50000 || second.VersionDiff.CreditAfter != 20000 || installmentChangesOf(second).Rescaled != 2 {
		t.Fatalf("version 2 = %+v, diff %+v", second, second.VersionDiff)
	}
	if view := tc.anonymous().shareView(quote.ShareToken); view.QuoteRevision == nil || view.Quote.Total != 450000 {
		t.Fatalf("the client's link while revising = %+v", view.Quote)
	}
	second = tc.quoteAction(second.ID, "send", http.StatusOK)
	tc.readAndSignQuote(second.ShareToken)
	if got := fmt.Sprint(amountsOf(tc.milestones(caseID))); got != "[160000 320000]" {
		t.Fatalf("installments = %s", got)
	}
}

func TestInstallmentChangesNeverReachTheClientWithInternalFields(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID, first := tc.sentQuote("不外流")
	tc.setMilestones(caseID, 20000, 30000)
	second := tc.nextVersion(first.ID)
	tc.setMilestones(caseID, 30000, 20000)
	second = tc.quoteAction(second.ID, "send", http.StatusOK)
	_, body := tc.anonymous().shareGet("/api/share/" + second.ShareToken)
	if !strings.Contains(body, `"installments":{"added":[]`) || strings.Contains(body, "installment_changes") || strings.Contains(body, `"billed"`) {
		t.Fatalf("client view = %s", body)
	}
}
