package httpapi

import (
	"fmt"
	"net/http"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type agreementEdit func(*store.DesignAgreementInput)

func agreementInput(edits ...agreementEdit) store.DesignAgreementInput {
	input := store.DesignAgreementInput{Installments: []store.DesignInstallmentInput{{Name: "簽約", Percent: 30}, {Name: "平面圖定案", Percent: 40}, {Name: "施工圖交付", Percent: 30}}}
	input.FeeMode = domain.DesignFeeLump
	input.LumpSum = 100000
	input.Deliverables = []store.DesignDeliverable{{Name: "平面配置圖", Count: 1, Unit: "張"}, {Name: "3D 透視圖", Count: 3, Unit: "張"}}
	input.IncludedRevisions = 2
	input.ExtraRevisionFee = 3000
	input.ExpectedDays = 30
	input.Terms = "只包含設計服務"
	for _, edit := range edits {
		edit(&input)
	}
	return input
}

func lumpSum(amount int64) agreementEdit {
	return func(input *store.DesignAgreementInput) { input.LumpSum = amount }
}

func (tc *testClient) startAgreement(caseID int64) store.DesignAgreement {
	tc.t.Helper()
	var agreement store.DesignAgreement
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/design-agreements", caseID), nil, http.StatusCreated, &agreement)
	return agreement
}

func (tc *testClient) sentAgreement(caseID int64, input store.DesignAgreementInput) store.DesignAgreement {
	tc.t.Helper()
	draft := tc.startAgreement(caseID)
	path := fmt.Sprintf("/api/design-agreements/%d", draft.ID)
	tc.do(http.MethodPut, path, input, http.StatusOK, nil)
	var sent store.DesignAgreement
	tc.do(http.MethodPost, path+"/send", nil, http.StatusOK, &sent)
	return sent
}

func (tc *testClient) signAgreement(token string, wantStatus int) {
	tc.t.Helper()
	signature, _ := signaturePNG(tc.t)
	tc.anonymous().do(http.MethodPost, "/api/share/"+token+"/confirm", map[string]string{"name": "周小姐", "signature": signature}, wantStatus, nil)
}

func (tc *testClient) designFees(caseID int64) []store.PaymentMilestone {
	tc.t.Helper()
	var payments paymentsResponse
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/payments", caseID), nil, http.StatusOK, &payments)
	return payments.DesignFees
}

func (tc *testClient) wantDesignFees(caseID int64, want ...string) []store.PaymentMilestone {
	tc.t.Helper()
	fees := tc.designFees(caseID)
	got := make([]string, len(fees))
	for i, fee := range fees {
		got[i] = fmt.Sprintf("%s %d", fee.Name, fee.Amount)
	}
	if !slices.Equal(got, want) {
		tc.t.Fatalf("design fees = %v, want %v", got, want)
	}
	return fees
}

func TestSigningADesignAgreementBillsItsInstallmentsOnce(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "周宅", "clientName": "周小姐", "areaPing": 27.333}, http.StatusCreated, &c)
	draft := tc.startAgreement(c.ID)
	if draft.Version != 1 || draft.AreaMilli != 27333 || draft.Terms != domain.DefaultDesignTerms || len(draft.Deliverables) != 5 || draft.ShareToken != "" {
		t.Fatalf("draft = %+v", draft)
	}
	if again := tc.startAgreement(c.ID); again.ID != draft.ID {
		t.Fatalf("starting twice made agreements %d and %d", draft.ID, again.ID)
	}
	input := agreementInput(func(input *store.DesignAgreementInput) {
		input.FeeMode, input.AreaMilli, input.UnitPrice, input.TaxRate = domain.DesignFeeByArea, 27333, 4567, 5
	})
	sent := tc.sentAgreement(c.ID, input)
	if sent.Fee != 124830 || sent.Tax != 6242 || sent.Total != 131072 || sent.ShareToken == "" {
		t.Fatalf("sent = %+v", sent)
	}
	path := fmt.Sprintf("/api/design-agreements/%d", sent.ID)
	tc.do(http.MethodPut, path, input, http.StatusConflict, nil)
	tc.wantDesignFees(c.ID)

	client := tc.anonymous()
	confirmPath := "/api/share/" + sent.ShareToken + "/confirm"
	signature, _ := signaturePNG(t)
	client.do(http.MethodPost, confirmPath, map[string]string{"name": "周小姐"}, http.StatusBadRequest, nil)
	client.do(http.MethodPost, confirmPath, map[string]string{"name": " ", "signature": signature}, http.StatusBadRequest, nil)
	var signed shareView
	client.do(http.MethodPost, confirmPath, map[string]string{"name": "周小姐", "signature": signature}, http.StatusOK, &signed)
	if signed.DesignAgreement == nil || signed.DesignAgreement.Status != store.DesignAgreementConfirmed || signed.DesignAgreement.ConfirmedBy != "周小姐" {
		t.Fatalf("signed view = %+v", signed.DesignAgreement)
	}
	client.do(http.MethodPost, confirmPath, map[string]string{"name": "周小姐", "signature": signature}, http.StatusConflict, nil)
	tc.do(http.MethodPut, path, input, http.StatusConflict, nil)
	tc.do(http.MethodDelete, path, nil, http.StatusConflict, nil)
	if status, image := client.shareGet("/api/share/" + sent.ShareToken + "/signature"); status != http.StatusOK || !strings.HasPrefix(image, "\x89PNG") {
		t.Fatalf("signature status %d", status)
	}
	tc.do(http.MethodPost, path+"/send", nil, http.StatusConflict, nil)

	fees := tc.wantDesignFees(c.ID, "簽約 39322", "平面圖定案 52429", "施工圖交付 39321")
	var after store.CaseWithSummary
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", c.ID), nil, http.StatusOK, &after)
	if after.Summary.DesignFeeTotal != 131072 || after.Summary.ContractTotal != 0 || after.Summary.PaidTotal != 0 || after.Summary.SignedDocumentsCount != 1 {
		t.Fatalf("summary = %+v", after.Summary)
	}
	var billed store.PaymentMilestone
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/request", fees[0].ID), nil, http.StatusOK, &billed)
	if view := client.shareView(billed.ShareToken); view.Payment == nil || view.Payment.Amount != 39322 {
		t.Fatalf("payment link = %+v", view.Payment)
	}

	var activity []store.Activity
	tc.do(http.MethodGet, "/api/activity", nil, http.StatusOK, &activity)
	if len(activity) != 1 || activity[0].Kind != store.ActivityDesignAgreementSigned || activity[0].Title != "設計委託單第 1 版 NT$ 131,072" || activity[0].By != "周小姐" || activity[0].ClientName != "周小姐" {
		t.Fatalf("activity = %+v", activity)
	}
	var progress shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", c.ID), nil, http.StatusOK, &progress)
	listed := client.shareView(progress.Token).Progress.DesignAgreement
	if listed == nil || listed.Token != sent.ShareToken || listed.Total != 131072 || listed.Version != 1 {
		t.Fatalf("progress agreement = %+v", listed)
	}
}

func TestSigningTwiceAtTheSameTimeBillsOnce(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("周宅")
	sent := tc.sentAgreement(caseID, agreementInput())
	signature, _ := signaturePNG(t)
	client := tc.anonymous()
	tc.useProductionPool()
	var signing sync.WaitGroup
	statuses := make([]int, 4)
	for i := range statuses {
		signing.Go(func() {
			body := strings.NewReader(fmt.Sprintf(`{"name":"周小姐","signature":%q}`, signature))
			response, err := client.client.Post(client.server.URL+"/api/share/"+sent.ShareToken+"/confirm", "application/json", body)
			if err == nil {
				statuses[i] = response.StatusCode
				_ = response.Body.Close()
			}
		})
	}
	signing.Wait()
	slices.Sort(statuses)
	if !slices.Equal(statuses, []int{http.StatusOK, http.StatusConflict, http.StatusConflict, http.StatusConflict}) {
		t.Fatalf("statuses = %v", statuses)
	}
	tc.wantDesignFees(caseID, "簽約 30000", "平面圖定案 40000", "施工圖交付 30000")
}

func TestSigningKeepsManualDesignFeesAndSkipsTheSameOne(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("周宅")
	addFee := func(name string, amount int64) store.PaymentMilestone {
		var fee store.PaymentMilestone
		tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/design-fees", caseID), store.MilestoneInput{Name: name, Amount: amount}, http.StatusCreated, &fee)
		return fee
	}
	measuring := addFee("丈量費", 3000)
	same := addFee("簽約", 30000)
	other := addFee("平面圖定案", 25000)
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/request", same.ID), nil, http.StatusOK, &same)
	sent := tc.sentAgreement(caseID, agreementInput())
	if len(sent.ManualFees) != 3 || sent.ManualFees[1] != (store.ManualDesignFee{Name: "簽約", Amount: 30000}) || sent.BilledBefore != 0 {
		t.Fatalf("manual fees = %+v, billed before %d", sent.ManualFees, sent.BilledBefore)
	}
	if view := tc.anonymous().shareView(sent.ShareToken); view.DesignAgreement.ManualFees != nil {
		t.Fatalf("client sees the designer's manual fees: %+v", view.DesignAgreement.ManualFees)
	}
	tc.signAgreement(sent.ShareToken, http.StatusOK)
	fees := tc.wantDesignFees(caseID, "丈量費 3000", "簽約 30000", "平面圖定案 25000", "平面圖定案 40000", "施工圖交付 30000")
	if fees[0].ID != measuring.ID || fees[1].ID != same.ID || fees[1].ShareToken != same.ShareToken || fees[2].ID != other.ID {
		t.Fatalf("manual fees changed: %+v", fees[:3])
	}
}

func TestANewDesignAgreementVersionReplacesOnlyUnbilledInstallments(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("周宅")
	first := tc.sentAgreement(caseID, agreementInput())
	tc.signAgreement(first.ShareToken, http.StatusOK)
	fees := tc.designFees(caseID)
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/request", fees[0].ID), nil, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/paid", fees[0].ID), store.PaymentInput{PaidAmount: 30000, PaidOn: "2026-12-01"}, http.StatusOK, nil)

	draft := tc.startAgreement(caseID)
	if draft.Version != 2 || draft.LumpSum != 100000 || draft.BilledBefore != 30000 {
		t.Fatalf("second draft = %+v", draft)
	}
	client := tc.anonymous()
	if view := client.shareView(first.ShareToken).DesignAgreement; view.Superseded {
		t.Fatal("a draft must not touch what the client sees")
	}
	second := tc.sentAgreement(caseID, agreementInput(lumpSum(120000)))
	if second.ID != draft.ID {
		t.Fatalf("sent agreement %d, want draft %d", second.ID, draft.ID)
	}
	old := client.shareView(first.ShareToken).DesignAgreement
	if !old.Superseded || old.LatestVersion != 2 || old.LatestSigned || old.LatestToken != second.ShareToken || old.Total != 100000 {
		t.Fatalf("old link = %+v", old)
	}
	tc.wantDesignFees(caseID, "簽約 30000", "平面圖定案 40000", "施工圖交付 30000")
	tc.signAgreement(second.ShareToken, http.StatusOK)
	tc.wantDesignFees(caseID, "簽約 30000", "簽約（差額） 6000", "平面圖定案 48000", "施工圖交付 36000")
	if view := client.shareView(second.ShareToken).DesignAgreement; view.BilledBefore != 30000 {
		t.Fatalf("signed view = %+v", view)
	}
	if old := client.shareView(first.ShareToken).DesignAgreement; !old.LatestSigned || old.BilledBefore != 0 {
		t.Fatalf("old link after the new one is signed = %+v", old)
	}

	cheaper := tc.sentAgreement(caseID, agreementInput(lumpSum(20000)))
	tc.signAgreement(cheaper.ShareToken, http.StatusOK)
	tc.wantDesignFees(caseID, "簽約 30000")
}

func TestAnUnsignedOlderDesignAgreementCannotBeSigned(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("周宅")
	first := tc.sentAgreement(caseID, agreementInput())
	second := tc.sentAgreement(caseID, agreementInput(lumpSum(90000)))
	tc.signAgreement(first.ShareToken, http.StatusConflict)
	firstPath := fmt.Sprintf("/api/design-agreements/%d", first.ID)
	tc.do(http.MethodPost, firstPath+"/reminded", nil, http.StatusConflict, nil)
	tc.do(http.MethodDelete, firstPath, nil, http.StatusConflict, nil)

	*tc.clock = tc.clock.Add(3 * 24 * time.Hour)
	var todos []designerClientTodo
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/client-todos", caseID), nil, http.StatusOK, &todos)
	if len(todos) != 1 || todos[0].Kind != todoDesignAgreement || todos[0].TargetID != second.ID || todos[0].Amount != 90000 || todos[0].Token != second.ShareToken || todos[0].WaitingDays != 3 {
		t.Fatalf("todos = %+v", todos)
	}
	remindsDue := func() int {
		var cases []store.CaseWithSummary
		tc.do(http.MethodGet, "/api/cases", nil, http.StatusOK, &cases)
		return cases[0].Summary.ClientRemindsDue
	}
	if remindsDue() != 1 {
		t.Fatal("an unsigned agreement must join the client reminders after 3 days")
	}
	secondPath := fmt.Sprintf("/api/design-agreements/%d", second.ID)
	var reminded store.DesignAgreement
	tc.do(http.MethodPost, secondPath+"/reminded", nil, http.StatusOK, &reminded)
	if reminded.RemindCount != 1 || remindsDue() != 0 {
		t.Fatalf("reminded = %+v", reminded)
	}
	assertNoReminderData(t, "design agreement link", tc.anonymous().rawGet("/api/share/"+second.ShareToken))

	tc.do(http.MethodDelete, secondPath, nil, http.StatusNoContent, nil)
	tc.anonymous().do(http.MethodGet, "/api/share/"+second.ShareToken, nil, http.StatusNotFound, nil)
	tc.signAgreement(first.ShareToken, http.StatusNotFound)
	reopened := tc.agreementAction(first.ID, "send", http.StatusOK)
	if reopened.ShareToken == "" || reopened.ShareToken == first.ShareToken || reopened.Status != store.DesignAgreementSent {
		t.Fatalf("resent first version = %+v", reopened)
	}
	tc.signAgreement(reopened.ShareToken, http.StatusOK)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", caseID), nil, http.StatusOK, nil)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/cases/%d", caseID), nil, http.StatusNoContent, nil)
}

func TestDesignAgreementIsCheckedBeforeSending(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("周宅")
	draft := tc.startAgreement(caseID)
	path := fmt.Sprintf("/api/design-agreements/%d", draft.ID)
	for name, edit := range map[string]agreementEdit{
		"unknown mode":     func(input *store.DesignAgreementInput) { input.FeeMode = "hourly" },
		"unknown tax":      func(input *store.DesignAgreementInput) { input.TaxRate = 8 },
		"negative price":   func(input *store.DesignAgreementInput) { input.UnitPrice = -1 },
		"endless terms":    func(input *store.DesignAgreementInput) { input.Terms = strings.Repeat("長", 2001) },
		"too many periods": func(input *store.DesignAgreementInput) { input.Installments = make([]store.DesignInstallmentInput, 9) },
	} {
		t.Log(name)
		tc.do(http.MethodPut, path, agreementInput(edit), http.StatusBadRequest, nil)
	}
	for name, edit := range map[string]agreementEdit{
		"no fee":             lumpSum(0),
		"nothing to deliver": func(input *store.DesignAgreementInput) { input.Deliverables = nil },
		"no count":           func(input *store.DesignAgreementInput) { input.Deliverables[0].Count = 0 },
		"not 100 percent":    func(input *store.DesignAgreementInput) { input.Installments[0].Percent = 20 },
		"nameless period":    func(input *store.DesignAgreementInput) { input.Installments[0].Name = " " },
		"empty period":       func(input *store.DesignAgreementInput) { input.LumpSum = 1 },
	} {
		t.Log(name)
		tc.do(http.MethodPut, path, agreementInput(edit), http.StatusOK, nil)
		tc.do(http.MethodPost, path+"/send", nil, http.StatusBadRequest, nil)
	}
	tc.anonymous().do(http.MethodPost, path+"/send", nil, http.StatusUnauthorized, nil)
	tc.anonymous().do(http.MethodPost, fmt.Sprintf("/api/cases/%d/design-agreements", caseID), nil, http.StatusUnauthorized, nil)
}

func TestTheNextCaseReusesTheLastAgreementButNotItsPrice(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	tc.sentAgreement(tc.newCase("周宅"), agreementInput(func(input *store.DesignAgreementInput) { input.UnitPrice = 3500 }))
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "吳宅", "areaPing": 20}, http.StatusCreated, &c)
	draft := tc.startAgreement(c.ID)
	if draft.Terms != "只包含設計服務" || len(draft.Deliverables) != 2 || draft.UnitPrice != 3500 || draft.AreaMilli != 20000 || draft.LumpSum != 0 || draft.Total != 0 {
		t.Fatalf("next case draft = %+v", draft)
	}
}

func TestFirstAgreementOfACaseIgnoresTheSampleCase(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	practice := agreementInput()
	practice.UnitPrice, practice.Terms = 9999, "練習用條款"
	tc.sentAgreement(tc.createSample(), practice)

	got := tc.startAgreement(tc.newCase("真的案子"))

	if got.UnitPrice == practice.UnitPrice || got.Terms == practice.Terms {
		t.Fatalf("the real case starts from the sample: unit price %d, terms %q", got.UnitPrice, got.Terms)
	}
}
