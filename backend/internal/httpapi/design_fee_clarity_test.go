package httpapi

import (
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) agreementAction(id int64, action string, wantStatus int) store.DesignAgreement {
	tc.t.Helper()
	var agreement store.DesignAgreement
	path := fmt.Sprintf("/api/design-agreements/%d/%s", id, action)
	if wantStatus != http.StatusOK {
		tc.do(http.MethodPost, path, nil, wantStatus, nil)
		return agreement
	}
	tc.do(http.MethodPost, path, nil, wantStatus, &agreement)
	return agreement
}

func TestQuoteLinkSaysTheSignedDesignFeeIsSeparate(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID, quote := tc.sentQuote("周宅")
	client := tc.anonymous()
	unsigned := tc.sentAgreement(caseID, agreementInput())
	if fee := client.shareView(quote.ShareToken).SeparateDesignFee; fee != nil {
		t.Fatalf("an unsigned agreement must not be mentioned: %+v", fee)
	}
	tc.signAgreement(unsigned.ShareToken, http.StatusOK)
	if fee := client.shareView(quote.ShareToken).SeparateDesignFee; fee == nil || fee.Total != 100000 || fee.Version != 1 {
		t.Fatalf("separate design fee = %+v", fee)
	}
	tc.sentAgreement(caseID, agreementInput(lumpSum(120000)))
	if fee := client.shareView(quote.ShareToken).SeparateDesignFee; fee == nil || fee.Version != 1 {
		t.Fatalf("the signed version still counts while a newer one waits: %+v", fee)
	}
}

func TestSentDesignAgreementIsWithdrawnForEditing(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("周宅")
	client := tc.anonymous()
	draft := tc.startAgreement(caseID)
	tc.agreementAction(draft.ID, "withdraw", http.StatusConflict)
	sent := tc.sentAgreement(caseID, agreementInput(validUntil("2026-12-20")))
	client.do(http.MethodPost, fmt.Sprintf("/api/design-agreements/%d/withdraw", sent.ID), nil, http.StatusUnauthorized, nil)

	back := tc.agreementAction(sent.ID, "withdraw", http.StatusOK)
	if back.ID != sent.ID || back.Version != 1 || back.Status != store.DesignAgreementDraft || back.SentAt != nil || back.ShareToken != "" || back.ValidUntil != "" || back.Total != sent.Total {
		t.Fatalf("withdrawn = %+v", back)
	}
	client.do(http.MethodGet, "/api/share/"+sent.ShareToken, nil, http.StatusNotFound, nil)
	tc.signAgreement(sent.ShareToken, http.StatusNotFound)
	if todos := tc.caseProgressTodos(caseID); len(todos) != 0 {
		t.Fatalf("todos after withdrawing = %+v", todos)
	}

	resent := tc.sentAgreement(caseID, agreementInput(lumpSum(90000)))
	if resent.ID != sent.ID || resent.ShareToken == "" || resent.ShareToken == sent.ShareToken {
		t.Fatalf("resent = %+v", resent)
	}
	tc.signAgreement(resent.ShareToken, http.StatusOK)
	tc.agreementAction(resent.ID, "withdraw", http.StatusConflict)
	tc.wantDesignFees(caseID, "簽約 27000", "平面圖定案 36000", "施工圖交付 27000")
}

func TestWithdrawingANewerVersionNeverReopensAnOlderOne(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("周宅")
	first := tc.sentAgreement(caseID, agreementInput())
	second := tc.sentAgreement(caseID, agreementInput(lumpSum(120000)))
	tc.agreementAction(first.ID, "withdraw", http.StatusConflict)
	tc.agreementAction(second.ID, "withdraw", http.StatusOK)
	tc.signAgreement(first.ShareToken, http.StatusNotFound)
	tc.signAgreement(second.ShareToken, http.StatusNotFound)
	tc.wantDesignFees(caseID)
}

func TestOldAgreementStaysSignableUntilStopped(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("周宅")
	client := tc.anonymous()
	first := tc.sentAgreement(caseID, agreementInput())
	second := tc.startAgreement(caseID)
	tc.agreementAction(first.ID, "withdraw", http.StatusConflict)
	tc.agreementAction(second.ID, "stop", http.StatusConflict)
	if view := client.shareView(first.ShareToken).DesignAgreement; view.Superseded || view.Status != store.DesignAgreementSent {
		t.Fatalf("the old version must stay signable while the new one is a draft: %+v", view)
	}
	stopped := tc.agreementAction(first.ID, "stop", http.StatusOK)
	if stopped.Status != store.DesignAgreementSent || stopped.ShareToken != "" {
		t.Fatalf("stopped = %+v", stopped)
	}
	client.do(http.MethodGet, "/api/share/"+first.ShareToken, nil, http.StatusNotFound, nil)
	tc.signAgreement(first.ShareToken, http.StatusNotFound)
	if todos := tc.caseProgressTodos(caseID); len(todos) != 0 {
		t.Fatalf("todos after stopping = %+v", todos)
	}
	if resent := tc.sentAgreement(caseID, agreementInput(lumpSum(120000))); resent.ID != second.ID {
		t.Fatalf("resent = %+v", resent)
	}
	tc.agreementAction(first.ID, "stop", http.StatusConflict)
}

func (tc *testClient) resentProposal(id int64) store.Proposal {
	tc.t.Helper()
	return tc.proposalAction(tc.proposalAction(id, "revise", http.StatusOK).ID, "send", http.StatusOK)
}

func TestProposalShowsItsRevisionAgainstTheSignedAgreement(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("周宅")
	client := tc.anonymous()
	first := tc.sentProposal(caseID, proposalInput(proposalOption("木質", tc.uploadPhoto(caseID).ID)))
	second := tc.resentProposal(first.ID)
	if second.Revision != nil {
		t.Fatalf("no signed agreement, no revision: %+v", second.Revision)
	}
	tc.signedAgreement(caseID, func(input *store.DesignAgreementInput) { input.TaxRate = 5 })
	reload := func(id int64) store.Proposal {
		var proposal store.Proposal
		tc.do(http.MethodGet, fmt.Sprintf("/api/proposals/%d", id), nil, http.StatusOK, &proposal)
		return proposal
	}
	if first = reload(first.ID); first.Revision != nil {
		t.Fatalf("the first version is not a revision: %+v", first.Revision)
	}
	if second = reload(second.ID); second.Revision == nil || *second.Revision != (store.ProposalRevision{Number: 1, Included: 2}) {
		t.Fatalf("second version = %+v", second.Revision)
	}
	fourth := tc.resentProposal(tc.resentProposal(second.ID).ID)
	if revision := fourth.Revision; revision.Number != 3 || revision.Included != 2 || revision.Billed != 0 || revision.Extra == nil || revision.Extra.Amount != 3150 || revision.Extra.Number != 1 {
		t.Fatalf("fourth version = %+v", revision)
	}
	if fees := tc.designFees(caseID); slices.ContainsFunc(fees, func(fee store.PaymentMilestone) bool { return strings.Contains(fee.Name, "修改費") }) {
		t.Fatalf("a revision must never be billed automatically: %+v", fees)
	}
	view := client.shareView(fourth.ShareToken).Proposal.Revision
	if view == nil || *view != (store.ProposalRevision{Number: 3, Included: 2}) {
		t.Fatalf("client revision = %+v", view)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/design-fees/extra-revision", caseID), store.ExtraRevisionInput{Number: 1}, http.StatusCreated, nil)
	if billed := reload(fourth.ID).Revision; billed.Billed != 1 || billed.Extra == nil || billed.Extra.Number != 2 {
		t.Fatalf("after billing = %+v", billed)
	}
}

func (tc *testClient) ask(token, text string, wantStatus int) shareView {
	tc.t.Helper()
	var view shareView
	body := map[string]string{"description": text, "name": "周小姐"}
	if wantStatus != http.StatusCreated {
		tc.do(http.MethodPost, "/api/share/"+token+"/requests", body, wantStatus, nil)
		return view
	}
	tc.do(http.MethodPost, "/api/share/"+token+"/requests", body, wantStatus, &view)
	return view
}

func TestClientAsksBeforeSigningAndReadsTheReplyOnTheSameLink(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID, quote := tc.sentQuote("周宅")
	agreement := tc.sentAgreement(caseID, agreementInput())
	client := tc.anonymous()
	for _, link := range []struct {
		token string
		kind  store.ShareKind
		id    int64
	}{{quote.ShareToken, store.ShareQuote, quote.ID}, {agreement.ShareToken, store.ShareDesignAgreement, agreement.ID}} {
		if view := client.shareView(link.token); view.Questions == nil || !view.Questions.CanAsk || len(view.Questions.Items) != 0 {
			t.Fatalf("%s questions = %+v", link.kind, view.Questions)
		}
		client.ask(link.token, " ", http.StatusBadRequest)
		client.do(http.MethodPost, "/api/share/"+link.token+"/requests", map[string]any{"description": "看照片", "name": "周小姐", "photoIds": []int64{1}}, http.StatusBadRequest, nil)
		view := client.ask(link.token, "可以分四期付嗎？", http.StatusCreated)
		if len(view.Questions.Items) != 1 || view.Questions.Items[0].SourceToken != "" || view.Kind != link.kind {
			t.Fatalf("%s after asking = %+v", link.kind, view.Questions)
		}
		var requests []store.ClientRequest
		tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/client-requests", caseID), nil, http.StatusOK, &requests)
		index := slices.IndexFunc(requests, func(request store.ClientRequest) bool { return request.SourceKind == link.kind })
		if index < 0 || requests[index].SourceID != link.id || requests[index].SourceToken != link.token {
			t.Fatalf("designer requests = %+v", requests)
		}
		open := tc.caseDetailSummary(caseID)
		if open.OpenClientRequests != 1 || (open.OpenQuoteQuestions == 1) != (link.kind == store.ShareQuote) || (open.OpenAgreementQuestions == 1) != (link.kind == store.ShareDesignAgreement) {
			t.Fatalf("%s open questions = %+v", link.kind, open)
		}
		path := fmt.Sprintf("/api/client-requests/%d", requests[index].ID)
		tc.do(http.MethodPost, path+"/convert", nil, http.StatusConflict, nil)
		tc.do(http.MethodPost, path+"/decline", store.ClientRequestReplyInput{Reply: "可以，我改一版給您"}, http.StatusOK, nil)
		if items := client.shareView(link.token).Questions.Items; len(items) != 1 || items[0].Reply != "可以，我改一版給您" {
			t.Fatalf("%s reply on the link = %+v", link.kind, items)
		}
	}
	tc.signAgreement(agreement.ShareToken, http.StatusOK)
	if view := client.shareView(agreement.ShareToken); view.Questions.CanAsk || len(view.Questions.Items) != 1 {
		t.Fatalf("questions after signing = %+v", view.Questions)
	}
	client.ask(agreement.ShareToken, "再問一次", http.StatusConflict)
	proposal := tc.sentProposal(caseID, proposalInput(proposalOption("木質", tc.uploadPhoto(caseID).ID)))
	client.ask(proposal.ShareToken, "提案不能從這裡問", http.StatusBadRequest)
}

func TestSampleDesignTermsLeaveStoppingMidwayToTheDesigner(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	draft := tc.startAgreement(tc.newCase("周宅"))
	if !strings.Contains(draft.Terms, "如果中途停止委託") || !strings.HasSuffix(draft.Terms, domain.DesignTermsBlank) {
		t.Fatalf("sample terms = %q", draft.Terms)
	}
}

func TestAnUnansweredQuestionPausesTheReminderForThatDocument(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("周宅")
	agreement := tc.sentAgreement(caseID, agreementInput())
	*tc.clock = tc.clock.Add(3 * 24 * time.Hour)
	tc.login()
	counts := func() [2]int {
		summary := tc.caseDetailSummary(caseID)
		return [2]int{summary.ClientRemindsDue, summary.OpenClientRequests}
	}
	if got := counts(); got != [2]int{1, 0} {
		t.Fatalf("before asking = %v", got)
	}
	tc.anonymous().ask(agreement.ShareToken, "可以分四期付嗎？", http.StatusCreated)
	if got := counts(); got != [2]int{0, 1} {
		t.Fatalf("a question must count once, not also as a reminder: %v", got)
	}
	var requests []store.ClientRequest
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/client-requests", caseID), nil, http.StatusOK, &requests)
	tc.do(http.MethodPost, fmt.Sprintf("/api/client-requests/%d/decline", requests[0].ID), store.ClientRequestReplyInput{Reply: "可以"}, http.StatusOK, nil)
	if got := counts(); got != [2]int{1, 0} {
		t.Fatalf("after answering = %v", got)
	}
}
