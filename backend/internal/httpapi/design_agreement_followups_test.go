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

func (tc *testClient) signedAgreement(caseID int64, edits ...agreementEdit) store.DesignAgreement {
	tc.t.Helper()
	sent := tc.sentAgreement(caseID, agreementInput(edits...))
	tc.signAgreement(sent.ShareToken, http.StatusOK)
	return sent
}

func validUntil(date string) agreementEdit {
	return func(input *store.DesignAgreementInput) { input.ValidUntil = date }
}

func TestSignedInstallmentsOnlyChangeWithANewVersion(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("周宅")
	manualPath := fmt.Sprintf("/api/cases/%d/design-fees", caseID)
	var measuring, adopted store.PaymentMilestone
	tc.do(http.MethodPost, manualPath, store.MilestoneInput{Name: "丈量費", Amount: 3000}, http.StatusCreated, &measuring)
	tc.do(http.MethodPost, manualPath, store.MilestoneInput{Name: "施工圖交付", Amount: 30000}, http.StatusCreated, &adopted)
	first := tc.signedAgreement(caseID)
	fees := tc.wantDesignFees(caseID, "丈量費 3000", "施工圖交付 30000", "簽約 30000", "平面圖定案 40000")
	if fees[0].AgreementID != 0 || fees[1].AgreementID != first.ID || fees[2].AgreementID != first.ID {
		t.Fatalf("agreement of fees = %+v", fees)
	}
	path := func(fee store.PaymentMilestone, action string) string {
		return fmt.Sprintf("/api/payments/%d%s", fee.ID, action)
	}
	for _, fee := range fees[1:] {
		var failure errorResponse
		tc.do(http.MethodDelete, path(fee, ""), nil, http.StatusConflict, &failure)
		if !strings.Contains(failure.Message, "新版委託單") {
			t.Fatalf("delete message = %q", failure.Message)
		}
	}
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d/payments", caseID), paymentsRequest{Milestones: []store.MilestoneInput{{Name: "簽約", Amount: 1}}}, http.StatusOK, nil)
	tc.wantDesignFees(caseID, "丈量費 3000", "施工圖交付 30000", "簽約 30000", "平面圖定案 40000")

	signing, plan := fees[2], fees[3]
	tc.do(http.MethodPost, path(plan, "/request"), nil, http.StatusOK, nil)
	tc.do(http.MethodPost, path(plan, "/withdraw"), nil, http.StatusOK, nil)
	tc.do(http.MethodDelete, path(plan, ""), nil, http.StatusConflict, nil)
	var billed store.PaymentMilestone
	tc.do(http.MethodPost, path(signing, "/request"), nil, http.StatusOK, &billed)
	tc.do(http.MethodPost, path(signing, "/paid"), store.PaymentInput{PaidAmount: 12000, PaidOn: "2026-12-01"}, http.StatusOK, &billed)
	if billed.Status != domain.PaymentPartial || billed.PaidAmount != 12000 || billed.Amount != 30000 {
		t.Fatalf("partly paid installment = %+v", billed)
	}
	if raw := tc.anonymous().rawGet("/api/share/" + billed.ShareToken); strings.Contains(raw, "designAgreementId") {
		t.Fatalf("payment link shows the agreement id: %s", raw)
	}

	tc.signedAgreement(caseID, lumpSum(120000))
	after := tc.wantDesignFees(caseID, "丈量費 3000", "簽約 30000", "簽約（差額） 6000", "平面圖定案 48000", "施工圖交付 36000")
	if after[1].ID != signing.ID || after[1].PaidAmount != 12000 {
		t.Fatalf("billed installment changed: %+v", after[1])
	}
	tc.do(http.MethodDelete, path(measuring, ""), nil, http.StatusNoContent, nil)
}

func TestDesignAgreementValidUntilFollowsTheQuoteRules(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("周宅")
	draft := tc.startAgreement(caseID)
	path := fmt.Sprintf("/api/design-agreements/%d", draft.ID)
	tc.do(http.MethodPut, path, agreementInput(validUntil("明天")), http.StatusBadRequest, nil)
	tc.do(http.MethodPut, path+"/valid-until", store.ValidUntilInput{ValidUntil: "2026-12-20"}, http.StatusConflict, nil)
	for _, unsendable := range []string{"2026-11-30", "2027-12-02"} {
		tc.do(http.MethodPut, path, agreementInput(validUntil(unsendable)), http.StatusOK, nil)
		tc.do(http.MethodPost, path+"/send", nil, http.StatusBadRequest, nil)
	}
	sent := tc.sentAgreement(caseID, agreementInput(validUntil("2026-12-10")))
	client := tc.anonymous()
	if view := client.shareView(sent.ShareToken).DesignAgreement; view.ValidUntil != "2026-12-10" || view.Expired {
		t.Fatalf("client view = %+v", view)
	}
	designerTodo := func() designerClientTodo {
		var todos []designerClientTodo
		tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/client-todos", caseID), nil, http.StatusOK, &todos)
		if len(todos) != 1 || todos[0].DueOn != "2026-12-10" {
			t.Fatalf("designer todos = %+v", todos)
		}
		return todos[0]
	}
	remindsDue := func() int {
		var cases []store.CaseWithSummary
		tc.do(http.MethodGet, "/api/cases", nil, http.StatusOK, &cases)
		return cases[0].Summary.ClientRemindsDue
	}

	*tc.clock = time.Date(2026, 12, 10, 15, 59, 0, 0, time.UTC)
	tc.login()
	if designerTodo().Overdue || len(tc.caseProgressTodos(caseID)) != 1 {
		t.Fatal("the agreement must stay open through its last Taipei day")
	}
	*tc.clock = time.Date(2026, 12, 10, 16, 0, 0, 0, time.UTC)
	tc.login()
	if !designerTodo().Overdue || remindsDue() != 1 {
		t.Fatal("an expired agreement must be overdue and due for a reminder")
	}
	if todos := tc.caseProgressTodos(caseID); len(todos) != 1 || todos[0].Kind != todoDesignAgreement || !todos[0].Overdue {
		t.Fatalf("client must see the expired agreement marked as past its date: %+v", todos)
	}
	if view := client.shareView(sent.ShareToken).DesignAgreement; !view.Expired {
		t.Fatalf("expired client view = %+v", view)
	}
	tc.signAgreement(sent.ShareToken, http.StatusConflict)
	tc.wantDesignFees(caseID)

	for _, refused := range []string{"", "2026-12-10", "2027-12-12"} {
		tc.do(http.MethodPut, path+"/valid-until", store.ValidUntilInput{ValidUntil: refused}, http.StatusBadRequest, nil)
	}
	client.do(http.MethodPut, path+"/valid-until", store.ValidUntilInput{ValidUntil: "2027-01-10"}, http.StatusUnauthorized, nil)
	var extended store.DesignAgreement
	tc.do(http.MethodPut, path+"/valid-until", store.ValidUntilInput{ValidUntil: "2027-01-10"}, http.StatusOK, &extended)
	if extended.Expired || extended.ValidUntil != "2027-01-10" || extended.ShareToken != sent.ShareToken || extended.Total != sent.Total {
		t.Fatalf("extended = %+v", extended)
	}
	tc.signAgreement(sent.ShareToken, http.StatusOK)
	tc.do(http.MethodPut, path+"/valid-until", store.ValidUntilInput{ValidUntil: "2027-01-20"}, http.StatusConflict, nil)
	*tc.clock = time.Date(2027, 3, 1, 1, 0, 0, 0, time.UTC)
	tc.login()
	if view := client.shareView(sent.ShareToken).DesignAgreement; view.Expired || view.Status != store.DesignAgreementConfirmed {
		t.Fatalf("a signed agreement never expires: %+v", view)
	}
	if next := tc.startAgreement(caseID); next.ValidUntil != "" || next.Version != 2 {
		t.Fatalf("a new version must not inherit the old date: %+v", next)
	}
}

func TestDesignAgreementNearItsDateIsDueForAReminder(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	due := func(name string, edits ...agreementEdit) int {
		caseID := tc.newCase(name)
		tc.sentAgreement(caseID, agreementInput(edits...))
		var c store.CaseWithSummary
		tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", caseID), nil, http.StatusOK, &c)
		return c.Summary.ClientRemindsDue
	}
	if got := []int{due("三天內", validUntil("2026-12-04")), due("還很久", validUntil("2026-12-05")), due("沒期限")}; !slices.Equal(got, []int{1, 0, 0}) {
		t.Fatalf("reminders due on the day of sending = %v", got)
	}
}

func TestDesignAgreementWithoutValidUntilNeverExpires(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("周宅")
	sent := tc.sentAgreement(caseID, agreementInput())
	*tc.clock = time.Date(2027, 12, 1, 1, 0, 0, 0, time.UTC)
	tc.login()
	if todos := tc.caseProgressTodos(caseID); len(todos) != 1 || todos[0].DueOn != "" || todos[0].Overdue {
		t.Fatalf("todos = %+v", todos)
	}
	tc.signAgreement(sent.ShareToken, http.StatusOK)
}

func TestSearchFindsDesignAgreementsAndProposals(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("周宅")
	deliver := func(name string) agreementEdit {
		return func(input *store.DesignAgreementInput) { input.Deliverables[0].Name = name }
	}
	tc.signedAgreement(caseID, deliver("模型照片"))
	signed := tc.signedAgreement(caseID, deliver("燈具配置圖"))
	draft := tc.startAgreement(caseID)
	tc.do(http.MethodPut, fmt.Sprintf("/api/design-agreements/%d", draft.ID), agreementInput(deliver("燈具配置圖"), lumpSum(80000)), http.StatusOK, nil)
	tc.sentProposal(caseID, proposalInput(proposalOption("侘寂風", tc.uploadPhoto(caseID).ID)))

	results := tc.search("燈具配置")
	if got := searchSummary(results); got != "design_agreement:周宅:設計委託單 第 3 版 | design_agreement:周宅:設計委託單 第 2 版" {
		t.Fatalf("燈具配置 = %s", got)
	}
	hits := results.Groups[0].Hits
	if hits[0].ID != draft.ID || hits[0].Status != string(store.DesignAgreementDraft) || hits[0].Amount != 80000 {
		t.Fatalf("draft hit = %+v", hits[0])
	}
	if hits[1].ID != signed.ID || hits[1].Status != string(store.DesignAgreementConfirmed) || hits[1].Version != 2 || hits[1].Amount != 100000 || hits[1].Snippet != "燈具配置圖" {
		t.Fatalf("signed hit = %+v", hits[1])
	}
	if got := searchSummary(tc.search("模型照片")); got != "" {
		t.Fatalf("replaced versions are skipped: %s", got)
	}
	if got := len(tc.search("周宅 委託單").Groups[0].Hits); got != 2 {
		t.Fatalf("title search found %d", got)
	}
	if results := tc.search("侘寂風"); len(results.Groups) != 1 || results.Groups[0].Kind != store.SearchProposal {
		t.Fatalf("侘寂風 = %s", searchSummary(results))
	}
}

func TestExtraRevisionsAreBilledAtTheAgreedPrice(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("周宅")
	path := fmt.Sprintf("/api/cases/%d/design-fees/extra-revision", caseID)
	offer := func() *store.ExtraRevision {
		var payments paymentsResponse
		tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/payments", caseID), nil, http.StatusOK, &payments)
		return payments.ExtraRevision
	}
	add := func(number int64, status int) store.PaymentMilestone {
		var fee store.PaymentMilestone
		tc.do(http.MethodPost, path, store.ExtraRevisionInput{Number: number}, status, &fee)
		return fee
	}
	tc.sentAgreement(caseID, agreementInput())
	if offer() != nil {
		t.Fatal("an unsigned agreement has no agreed price yet")
	}
	add(1, http.StatusConflict)

	priced := func(price int64, taxRate int) agreementEdit {
		return func(input *store.DesignAgreementInput) { input.ExtraRevisionFee, input.TaxRate = price, taxRate }
	}
	tc.signedAgreement(caseID, priced(3333, 5))
	if got := offer(); got == nil || *got != (store.ExtraRevision{Number: 1, Name: "超過次數的修改費（第 1 次）", Amount: 3500, Tax: 167, IncludedRevisions: 2}) {
		t.Fatalf("offer = %+v", got)
	}
	tc.anonymous().do(http.MethodPost, path, store.ExtraRevisionInput{Number: 1}, http.StatusUnauthorized, nil)
	first := add(1, http.StatusCreated)
	if first.Amount != 3500 || first.Kind != store.MilestoneDesign || first.Status != domain.PaymentPending || first.AgreementID != 0 {
		t.Fatalf("first extra revision = %+v", first)
	}
	add(1, http.StatusConflict)
	second := add(2, http.StatusCreated)
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/request", first.ID), nil, http.StatusOK, nil)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/payments/%d", second.ID), nil, http.StatusNoContent, nil)
	tc.wantDesignFees(caseID, "簽約 31500", "平面圖定案 42000", "施工圖交付 31500", "超過次數的修改費（第 1 次） 3500")

	draft := tc.startAgreement(caseID)
	if draft.BilledBefore != 0 {
		t.Fatalf("extra revisions must not reduce the next version: %+v", draft)
	}
	tc.signedAgreement(caseID, priced(2000, 0))
	add(2, http.StatusCreated)
	tc.wantDesignFees(caseID, "超過次數的修改費（第 1 次） 3500", "簽約 30000", "平面圖定案 40000", "施工圖交付 30000", "超過次數的修改費（第 2 次） 2000")
	tc.signedAgreement(caseID, priced(0, 0))
	if offer() != nil {
		t.Fatal("no price means nothing to add")
	}
	add(3, http.StatusConflict)
}

func TestAgreementRowsLeaveRoomForManualDesignFees(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("周宅")
	tc.signedAgreement(caseID)
	for number := int64(1); number <= 30; number++ {
		tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/design-fees/extra-revision", caseID), store.ExtraRevisionInput{Number: number}, http.StatusCreated, nil)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/design-fees/extra-revision", caseID), store.ExtraRevisionInput{Number: 31}, http.StatusBadRequest, nil)
	for i := range 11 {
		want := http.StatusCreated
		if i == 10 {
			want = http.StatusBadRequest
		}
		tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/design-fees", caseID), store.MilestoneInput{Name: "丈量費", Amount: 1000}, want, nil)
	}
	if fees := tc.designFees(caseID); len(fees) != 43 || fees[42].Name != "丈量費" || fees[0].Name != "簽約" {
		t.Fatalf("fees out of order: %d", len(fees))
	}
}

func TestExpenseStatementMatchesCrewAliases(t *testing.T) {
	t.Parallel()
	env := newBackupTestEnv(t)
	env.login()
	tc := env.testClient
	*tc.clock = time.Date(2026, 12, 16, 2, 0, 0, 0, time.UTC)
	tc.login()
	caseID := tc.newCase("王宅")
	addCrew := func(name string, aliases ...string) {
		tc.do(http.MethodPost, "/api/crew-contacts", store.CrewContactInput{Name: name, Trades: []string{"水電"}, Aliases: aliases}, http.StatusCreated, nil)
	}
	addCrew("陳大明", "阿明水電")
	addCrew("林志明", "志明工程行")
	paid := func(payee, on string) store.Expense {
		return tc.addExpense(caseID, store.ExpenseInput{SpentOn: on, Payee: payee, Amount: 35000, Paid: true, PaidOn: on})
	}
	paid("志明工程行", "2026-12-15")
	aliased := paid("阿明水電", "2026-12-14")
	line := func(memo string) store.ExpenseMatchLine {
		return tc.matchExpenseStatement("2026/12/15 跨行轉出 35,000 1,315,000 " + memo).Lines[0]
	}
	if got := line("陳大明"); got.Status != domain.ExpenseRecorded || got.Recorded.ID != aliased.ID || got.Recorded.CrewName != "陳大明" || got.Contested {
		t.Fatalf("alias line = %+v recorded %+v", got, got.Recorded)
	}

	if _, err := env.db.Exec(`UPDATE crew_contacts SET aliases = aliases || E'\n師傅阿明'`); err != nil {
		t.Fatalf("share an alias: %v", err)
	}
	if got := line("師傅阿明"); got.Status != domain.ExpensePossible || got.Recorded != nil || !got.Contested || len(got.Possible) != 2 {
		t.Fatalf("shared alias line = %+v", got)
	}
}
