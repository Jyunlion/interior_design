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

func creditPercent(percent int64) agreementEdit {
	return func(input *store.DesignAgreementInput) {
		input.CreditMode, input.CreditPercent = domain.DesignCreditPercent, percent
	}
}

func creditAmount(amount int64) agreementEdit {
	return func(input *store.DesignAgreementInput) {
		input.CreditMode, input.CreditAmount = domain.DesignCreditAmount, amount
	}
}

func taxedFee(input *store.DesignAgreementInput) { input.TaxRate = domain.BusinessTaxPercent }

func (tc *testClient) signedAgreementFor(caseID int64, edits ...agreementEdit) store.DesignAgreement {
	tc.t.Helper()
	sent := tc.sentAgreement(caseID, agreementInput(edits...))
	tc.signAgreement(sent.ShareToken, http.StatusOK)
	return sent
}

func (tc *testClient) newQuote(caseID int64) store.Quote {
	tc.t.Helper()
	var quote store.Quote
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/quotes", caseID), nil, http.StatusCreated, &quote)
	return quote
}

func (tc *testClient) editQuote(id, price int64, extra map[string]any) store.Quote {
	tc.t.Helper()
	body := map[string]any{"items": []map[string]any{item("木作", "系統櫃", "式", 1000, price)}}
	for key, value := range extra {
		body[key] = value
	}
	var quote store.Quote
	tc.do(http.MethodPut, fmt.Sprintf("/api/quotes/%d", id), body, http.StatusOK, &quote)
	return quote
}

func (tc *testClient) quoteAction(id int64, action string, wantStatus int) store.Quote {
	tc.t.Helper()
	var quote store.Quote
	path := fmt.Sprintf("/api/quotes/%d/%s", id, action)
	if wantStatus != http.StatusOK {
		tc.do(http.MethodPost, path, nil, wantStatus, nil)
		return quote
	}
	tc.do(http.MethodPost, path, nil, wantStatus, &quote)
	return quote
}

func (tc *testClient) confirmQuoteLink(token string, wantStatus int) {
	tc.t.Helper()
	tc.anonymous().do(http.MethodPost, "/api/share/"+token+"/confirm", map[string]string{"name": "業主"}, wantStatus, nil)
}

func (tc *testClient) creditedDraft(name string, credit agreementEdit, price int64) (int64, store.Quote) {
	tc.t.Helper()
	caseID := tc.newCase(name)
	tc.signedAgreementFor(caseID, credit)
	return caseID, tc.editQuote(tc.newQuote(caseID).ID, price, map[string]any{"applyDesignCredit": true})
}

func wantCredit(t *testing.T, quote store.Quote, credit, total int64) {
	t.Helper()
	if quote.DesignCredit != credit || quote.Total != total {
		t.Fatalf("version %d credit/total = %d/%d, want %d/%d", quote.Version, quote.DesignCredit, quote.Total, credit, total)
	}
}

func TestDesignCreditFollowsTheMoneyFromAgreementToSettlement(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("周宅")
	agreement := tc.signedAgreementFor(caseID, taxedFee, creditPercent(50))
	if agreement.Credit != 50000 || agreement.Total != 105000 {
		t.Fatalf("agreement credit/total = %d/%d", agreement.Credit, agreement.Total)
	}
	draft := tc.newQuote(caseID)
	if draft.DesignCreditApplied || draft.SignedDesignFee == nil || *draft.SignedDesignFee != (store.SignedDesignFee{AgreementID: agreement.ID, Version: 1, Total: 105000, Unpaid: 105000, Credit: 50000}) {
		t.Fatalf("a new quote offers the credit without applying it: %+v %+v", draft, draft.SignedDesignFee)
	}
	plain := tc.editQuote(draft.ID, 1000000, map[string]any{"discount": 20000, "taxRate": 5})
	wantCredit(t, plain, 0, 1029000)
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d/payments", caseID), map[string]any{"milestones": []store.MilestoneInput{{Name: "簽約", Amount: 308700}, {Name: "木作", Amount: 411600}, {Name: "完工", Amount: 308700}}}, http.StatusOK, nil)

	quote := tc.editQuote(draft.ID, 1000000, map[string]any{"applyDesignCredit": true})
	wantCredit(t, quote, 50000, 976500)
	if quote.Subtotal != 1000000 || quote.Discount != 20000 || quote.Tax != 46500 {
		t.Fatalf("quote = %+v", quote)
	}
	if again := tc.editQuote(draft.ID, 1000000, nil); again.DesignCredit != 50000 || again.Total != 976500 {
		t.Fatalf("saving again must keep one credit: %+v", again)
	}
	file, _, _ := tc.downloadXLSX(fmt.Sprintf("/api/quotes/%d/quote.xlsx", quote.ID))
	rows := sheetRows(t, file)
	if credit, total := rowAmount(rowLabelled(rows, "設計費折抵")), rowAmount(rowLabelled(rows, "合計（含稅）")); credit != "-50000" || total != "976500" {
		t.Fatalf("workbook credit/total = %s/%s", credit, total)
	}

	sent := tc.quoteAction(quote.ID, "send", http.StatusOK)
	view := tc.anonymous().shareView(sent.ShareToken)
	if view.Quote.DesignCredit != 50000 || view.Quote.SignedDesignFee != nil || *view.SeparateDesignFee != (shareSeparateDesignFee{Version: 1, Total: 105000, Credit: 50000, Unpaid: 105000}) {
		t.Fatalf("client quote = %+v, design fee %+v", view.Quote, view.SeparateDesignFee)
	}
	tc.confirmQuoteLink(sent.ShareToken, http.StatusOK)

	var payments paymentsResponse
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/payments", caseID), nil, http.StatusOK, &payments)
	amounts := make([]int64, len(payments.Milestones))
	for i, milestone := range payments.Milestones {
		amounts[i] = milestone.Amount
	}
	if fmt.Sprint(amounts) != "[292950 390600 292950]" || payments.SplitBase.Total != 976500 {
		t.Fatalf("installments = %v of %d", amounts, payments.SplitBase.Total)
	}
	var c store.CaseWithSummary
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", caseID), nil, http.StatusOK, &c)
	if c.Summary.ContractTotal != 976500 || c.Summary.ContractTax != 46500 || c.Summary.DesignFeeTotal != 105000 {
		t.Fatalf("summary = %+v", c.Summary)
	}
	var settlement store.SettlementOverview
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/settlement", caseID), nil, http.StatusOK, &settlement)
	wantQuote := domain.SettlementQuote{Version: 1, Subtotal: 1000000, Discount: 20000, Credit: 50000, Tax: 46500, Total: 976500}
	if current := settlement.Current; current.Quote != wantQuote || current.ContractTotal != 976500 || current.Balance != 976500 || current.DesignFeeTotal != 105000 || current.DesignBalance != 105000 {
		t.Fatalf("settlement = %+v", current)
	}
	money := tc.progressView(caseID).Progress.Money
	if money.Construction.Total != 976500 || money.DesignCredit != 50000 || money.DesignFees.Total != 105000 {
		t.Fatalf("client overview = %+v", money)
	}
}

func TestDesignCreditNeverExceedsTheQuoteAndFollowsVersions(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID, quote := tc.creditedDraft("周宅", creditAmount(60000), 40000)
	wantCredit(t, quote, 40000, 0)
	quote = tc.editQuote(quote.ID, 200000, map[string]any{"discount": 150000})
	wantCredit(t, quote, 50000, 0)
	quote = tc.editQuote(quote.ID, 200000, map[string]any{"discount": 0})
	wantCredit(t, quote, 60000, 140000)
	sent := tc.quoteAction(quote.ID, "send", http.StatusOK)
	tc.confirmQuoteLink(sent.ShareToken, http.StatusOK)

	second := tc.newQuote(caseID)
	wantCredit(t, second, 60000, 140000)
	released := tc.editQuote(second.ID, 200000, map[string]any{"applyDesignCredit": false})
	wantCredit(t, released, 0, 200000)
	if diff := released.VersionDiff; diff.CreditBefore != 60000 || diff.CreditAfter != 0 || diff.TotalDelta != 60000 {
		t.Fatalf("diff = %+v", diff)
	}
	sent = tc.quoteAction(second.ID, "send", http.StatusOK)
	tc.confirmQuoteLink(sent.ShareToken, http.StatusOK)
	third := tc.newQuote(caseID)
	wantCredit(t, third, 0, 200000)
	wantCredit(t, tc.editQuote(third.ID, 200000, map[string]any{"applyDesignCredit": true}), 60000, 140000)

	otherID := tc.newCase("別案")
	var copied store.Quote
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/quotes", otherID), map[string]any{"copyFromQuoteId": third.ID}, http.StatusCreated, &copied)
	wantCredit(t, copied, 0, 200000)
	wantCredit(t, tc.editQuote(copied.ID, 200000, map[string]any{"applyDesignCredit": true}), 0, 200000)
	if next := tc.startAgreement(otherID); next.CreditMode != domain.DesignCreditNone || next.CreditAmount != 0 {
		t.Fatalf("a new case starts without a credit: %+v", next)
	}
	if revised := tc.startAgreement(caseID); revised.CreditMode != domain.DesignCreditAmount || revised.CreditAmount != 60000 {
		t.Fatalf("a new version keeps the credit: %+v", revised)
	}
}

func TestOnlyTheLatestSignedAgreementGivesACredit(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("周宅")
	waiting := tc.sentAgreement(caseID, agreementInput(creditPercent(50)))
	quote := tc.editQuote(tc.newQuote(caseID).ID, 500000, map[string]any{"applyDesignCredit": true})
	if quote.DesignCreditApplied || quote.SignedDesignFee != nil {
		t.Fatalf("an unsigned agreement gave a credit: %+v", quote)
	}
	tc.signAgreement(waiting.ShareToken, http.StatusOK)
	quote = tc.editQuote(quote.ID, 500000, map[string]any{"applyDesignCredit": true})
	wantCredit(t, quote, 50000, 450000)
	quote = tc.quoteAction(quote.ID, "send", http.StatusOK)

	replacement := tc.sentAgreement(caseID, agreementInput(creditPercent(20)))
	client := tc.anonymous()
	if view := client.shareView(quote.ShareToken).Quote; view.DesignCreditOutdated {
		t.Fatal("an unsigned replacement must not touch the sent quote")
	}
	tc.passDays(29)
	if summary := tc.listedCases()[caseID]; len(summary.OutdatedCreditQuotes) != 0 || summary.ClientRemindsDue == 0 {
		t.Fatalf("before the new agreement is signed the quote only needs a reminder: %+v", summary)
	}
	tc.signAgreement(replacement.ShareToken, http.StatusOK)
	if view := client.shareView(quote.ShareToken).Quote; !view.DesignCreditOutdated || view.DesignCredit != 50000 {
		t.Fatalf("client quote after the agreement changed = %+v", view)
	}
	if summary := tc.listedCases()[caseID]; !slices.Equal(summary.OutdatedCreditQuotes, []int64{quote.ID}) || summary.ClientRemindsDue != 0 {
		t.Fatalf("the designer must update the quote before reminding the client: %+v", summary)
	}
	tc.wantLead("周宅", leadQuoteSent, leadWaitsForDesigner, leadOpenQuote)
	if summary := tc.progressView(caseID).Progress.Summary; len(summary.OutdatedCreditQuotes) != 0 {
		t.Fatalf("the client sees a designer reminder: %+v", summary)
	}
	tc.confirmQuoteLink(quote.ShareToken, http.StatusConflict)
	quote = tc.quoteAction(quote.ID, "withdraw", http.StatusOK)
	tc.quoteAction(quote.ID, "send", http.StatusConflict)
	if summary := tc.listedCases()[caseID]; len(summary.OutdatedCreditQuotes) != 0 {
		t.Fatalf("a withdrawn quote is no longer waiting for a signature: %+v", summary)
	}
	wantCredit(t, tc.editQuote(quote.ID, 500000, nil), 20000, 480000)
	quote = tc.quoteAction(quote.ID, "send", http.StatusOK)
	tc.confirmQuoteLink(quote.ShareToken, http.StatusOK)

	tc.signedAgreementFor(caseID)
	var signed store.Quote
	tc.do(http.MethodGet, fmt.Sprintf("/api/quotes/%d", quote.ID), nil, http.StatusOK, &signed)
	if signed.DesignCreditOutdated || signed.DesignCredit != 20000 || signed.Total != 480000 {
		t.Fatalf("a confirmed quote must not change: %+v", signed)
	}
	next := tc.newQuote(caseID)
	wantCredit(t, next, 0, 500000)
	if next.DesignCreditApplied {
		t.Fatal("the new version keeps a credit nobody agreed to")
	}
}

func TestDesignCreditTermsAreCheckedBeforeSending(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	draft := tc.startAgreement(tc.newCase("周宅"))
	path := fmt.Sprintf("/api/design-agreements/%d", draft.ID)
	for name, tt := range map[string]struct {
		credit     agreementEdit
		save, send int
	}{
		"negative percent":  {creditPercent(-1), http.StatusBadRequest, 0},
		"over 100 percent":  {creditPercent(101), http.StatusBadRequest, 0},
		"unknown mode":      {func(input *store.DesignAgreementInput) { input.CreditMode = "half" }, http.StatusBadRequest, 0},
		"empty percent":     {creditPercent(0), http.StatusOK, http.StatusBadRequest},
		"empty amount":      {creditAmount(0), http.StatusOK, http.StatusBadRequest},
		"more than the fee": {creditAmount(100001), http.StatusOK, http.StatusBadRequest},
	} {
		tc.do(http.MethodPut, path, agreementInput(tt.credit), tt.save, nil)
		if tt.send != 0 {
			tc.do(http.MethodPost, path+"/send", nil, tt.send, nil)
		}
		if t.Failed() {
			t.Fatalf("case %q", name)
		}
	}
	tc.do(http.MethodPut, path, agreementInput(creditAmount(100000)), http.StatusOK, nil)
	tc.do(http.MethodPost, path+"/send", nil, http.StatusOK, nil)
}

func TestCasesWithoutACreditShowNothingNew(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("周宅")
	tc.signedAgreementFor(caseID)
	quote := tc.editQuote(tc.newQuote(caseID).ID, 500000, nil)
	quote = tc.quoteAction(quote.ID, "send", http.StatusOK)
	_, body := tc.anonymous().shareGet("/api/share/" + quote.ShareToken)
	if strings.Contains(body, "esignCredit") || strings.Contains(body, `"unpaid"`) || strings.Contains(body, `"credit"`) {
		t.Fatalf("a share view without a credit mentions one: %s", body)
	}
}
