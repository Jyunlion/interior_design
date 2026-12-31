package httpapi

import (
	"fmt"
	"net/http"
	"strings"
	"sync"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type keyedTransport string

func (key keyedTransport) RoundTrip(request *http.Request) (*http.Response, error) {
	request = request.Clone(request.Context())
	request.Header.Set("Idempotency-Key", string(key))
	return http.DefaultTransport.RoundTrip(request)
}

func (tc *testClient) withKey(key string) *testClient {
	keyed := *tc
	keyed.client = &http.Client{Jar: tc.client.Jar, Transport: keyedTransport(key)}
	return &keyed
}

func formKey(letter string) string {
	return strings.Repeat(letter, 32)
}

type resentForm struct {
	name    string
	sender  *testClient
	path    string
	other   string
	body    map[string]any
	edited  map[string]any
	status  int
	records func() int
}

func edited(body map[string]any, field string, value any) map[string]any {
	changed := map[string]any{field: value}
	for name, kept := range body {
		if name != field {
			changed[name] = kept
		}
	}
	return changed
}

func (form resentForm) check(t *testing.T) {
	t.Helper()
	before := form.records()
	keyed := form.sender.withKey(formKey("a"))
	keyed.do(http.MethodPost, form.path, form.body, form.status, nil)
	keyed.do(http.MethodPost, form.path, form.body, form.status, nil)
	if added := form.records() - before; added != 1 {
		t.Fatalf("sending again after a lost response left %d records, want 1", added)
	}
	var refusal errorResponse
	keyed.do(http.MethodPost, form.path, form.edited, http.StatusConflict, &refusal)
	if refusal.Error != "already_sent" || !strings.Contains(refusal.Message, "已經送出") {
		t.Errorf("edited content on a used key = %+v", refusal)
	}
	if added := form.records() - before; added != 1 {
		t.Fatalf("edited content on a used key left %d records, want 1", added)
	}
	form.sender.withKey(formKey("b")).do(http.MethodPost, form.path, form.edited, form.status, nil)
	if added := form.records() - before; added != 2 {
		t.Fatalf("a new form left %d records, want 2", added)
	}
	if form.other != "" {
		keyed.do(http.MethodPost, form.other, form.edited, form.status, nil)
	}
	form.sender.withKey("short").do(http.MethodPost, form.path, form.body, http.StatusBadRequest, nil)
}

func countAt[T any](tc *testClient, path string) func() int {
	return func() int {
		tc.t.Helper()
		var records []T
		tc.do(http.MethodGet, path, nil, http.StatusOK, &records)
		return len(records)
	}
}

func TestResendingADesignerFormSavesItOnce(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID, otherID := tc.caseWithConfirmedQuote(100000), tc.caseWithConfirmedQuote(100000)
	milestone, other := tc.setMilestones(caseID, 100000)[0], tc.setMilestones(otherID, 100000)[0]
	of := func(id int64, path string) string { return fmt.Sprintf("/api/cases/%d/%s", id, path) }
	payment := map[string]any{"paidAmount": 30000, "paidOn": "2026-12-01"}
	expense := map[string]any{"spentOn": "2026-12-01", "payee": "阿明", "amount": 5000, "photoIds": []int64{tc.uploadPhoto(caseID).ID}}
	deposit := map[string]any{"payee": "管委會", "amount": 10000, "paidOn": "2026-11-01"}
	fee := map[string]any{"name": "丈量費", "amount": 3000}
	for _, form := range []resentForm{
		{name: "payment", path: fmt.Sprintf("/api/payments/%d/paid", milestone.ID), other: fmt.Sprintf("/api/payments/%d/paid", other.ID), body: payment, edited: edited(payment, "paidAmount", 35000), status: http.StatusOK,
			records: func() int { return len(tc.milestones(caseID)[0].Payments) }},
		{name: "expense", path: of(caseID, "expenses"), body: expense, edited: edited(expense, "amount", 6000), status: http.StatusCreated, records: countAt[store.Expense](tc, of(caseID, "expenses"))},
		{name: "deposit", path: of(caseID, "deposits"), other: of(otherID, "deposits"), body: deposit, edited: edited(deposit, "amount", 12000), status: http.StatusCreated, records: countAt[store.Deposit](tc, of(caseID, "deposits"))},
		{name: "design fee", path: of(caseID, "design-fees"), other: of(otherID, "design-fees"), body: fee, edited: edited(fee, "amount", 3500), status: http.StatusCreated,
			records: func() int { return len(tc.payments(caseID).DesignFees) }},
	} {
		form.sender = tc
		t.Run(form.name, form.check)
	}
}

func TestResendingAClientRefundSavesItOnce(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.caseWithConfirmedQuote(100000)
	tc.recordPayment(tc.setMilestones(caseID, 100000)[0].ID, 120000, "2026-12-01", "")
	refund := map[string]any{"refundedOn": "2026-12-01", "amount": 5000, "method": "transfer"}
	form := resentForm{sender: tc, path: fmt.Sprintf("/api/cases/%d/refunds", caseID), body: refund, edited: edited(refund, "amount", 6000), status: http.StatusCreated,
		records: func() int {
			var listed struct {
				Refunds []store.ClientRefund `json:"refunds"`
			}
			tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/settlement", caseID), nil, http.StatusOK, &listed)
			return len(listed.Refunds)
		}}
	form.check(t)
}

func TestResendingACrewFormSavesItOnce(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	visit := store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", StartsOn: "2026-12-04", EndsOn: "2026-12-06"}
	link := "/api/share/" + tc.assignmentLink(tc.assign(caseID, visit))
	visit.Trade, visit.CrewName = "木作", "阿土"
	otherLink := "/api/share/" + tc.assignmentLink(tc.assign(caseID, visit))
	crew := tc.anonymous()
	claim := map[string]any{"name": "阿明", "amount": 36000, "description": "第一期", "photoIds": []int64{uploadedPhotoID(crew, link+"/crew-claim-photos")}}
	issue := map[string]any{"name": "阿明", "description": "水管要改位置", "photoIds": []int64{uploadedPhotoID(crew, link+"/crew-issue-photos")}}
	request := map[string]any{"name": "阿明", "item": "水泥", "quantity": "3 包", "photoIds": []int64{uploadedPhotoID(crew, link+"/crew-request-photos")}}
	withoutPhotos := func(body map[string]any, field string, value any) map[string]any {
		return edited(edited(body, "photoIds", []int64{}), field, value)
	}
	of := func(path string) string { return fmt.Sprintf("/api/cases/%d/%s", caseID, path) }
	for _, form := range []resentForm{
		{name: "claim", path: "/crew-claims", body: claim, edited: withoutPhotos(claim, "amount", 5000), records: countAt[store.CrewClaim](tc, of("crew-claims"))},
		{name: "issue", path: "/crew-issues", body: issue, edited: withoutPhotos(issue, "description", "牆是歪的"), records: countAt[store.CrewIssue](tc, of("crew-issues"))},
		{name: "request", path: "/crew-requests", body: request, edited: withoutPhotos(request, "quantity", "5 包"), records: countAt[store.CrewRequest](tc, of("crew-requests"))},
	} {
		form.sender, form.status = crew, http.StatusCreated
		form.other, form.path = otherLink+form.path, link+form.path
		t.Run(form.name, form.check)
	}
}

func TestResendingACorrectedCrewClaimSavesItOnce(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	link := "/api/share/" + tc.assignmentLink(tc.assign(caseID, store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", StartsOn: "2026-12-04", EndsOn: "2026-12-06"}))
	crew := tc.anonymous()
	crew.do(http.MethodPost, link+"/crew-claims", map[string]any{"name": "阿明", "amount": 36000, "description": "第一期"}, http.StatusCreated, nil)
	var claims []store.CrewClaim
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/crew-claims", caseID), nil, http.StatusOK, &claims)

	corrected := map[string]any{"name": "阿明", "amount": 30000, "description": "第一期", "resubmittedFrom": claims[0].ID}
	for range 2 {
		crew.withKey(formKey("a")).do(http.MethodPost, link+"/crew-claims", corrected, http.StatusCreated, nil)
	}
	if count := countAt[store.CrewClaim](tc, fmt.Sprintf("/api/cases/%d/crew-claims", caseID))(); count != 2 {
		t.Fatalf("claims = %d, want the first and its correction", count)
	}
}

func TestResendingAClientFormSavesItOnce(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID, milestones := tc.requestedMilestoneFor("林小姐", 60000, 40000)
	tc.requestPayment(milestones[1].ID)
	client := tc.anonymous()
	payment := "/api/share/" + milestones[0].ShareToken
	transfer := map[string]any{"amount": 60000, "transferredOn": "2026-12-01", "photoIds": []int64{uploadedPhotoID(client, payment+"/transfer-photos")}}
	bills := map[string]any{"amount": 60000, "transferredOn": "2026-12-01", "bills": []map[string]any{{"milestoneId": milestones[0].ID, "amount": 50000}, {"milestoneId": milestones[1].ID, "amount": 10000}}}
	reports := func() (count int) {
		for _, milestone := range tc.milestones(caseID) {
			count += len(milestone.TransferReports)
		}
		return count
	}
	for _, send := range []struct {
		key   string
		body  map[string]any
		added int
	}{{formKey("a"), bills, 2}, {formKey("b"), edited(transfer, "amount", 10000), 1}} {
		before := reports()
		for range 2 {
			client.withKey(send.key).do(http.MethodPost, payment+"/transfer", send.body, http.StatusCreated, nil)
		}
		client.withKey(send.key).do(http.MethodPost, payment+"/transfer", edited(send.body, "note", "用太太的帳戶"), http.StatusConflict, nil)
		if added := reports() - before; added != send.added {
			t.Errorf("one transfer sent twice left %d reports, want %d", added, send.added)
		}
	}
	report := tc.milestones(caseID)[1].TransferReports[0]
	for range 2 {
		tc.withKey(formKey("c")).do(http.MethodPost, fmt.Sprintf("/api/transfer-reports/%d/record", report.ID), store.PaymentInput{PaidAmount: 10000, PaidOn: "2026-12-01"}, http.StatusOK, nil)
	}
	if paid := tc.milestones(caseID)[1]; len(paid.Payments) != 1 || paid.PaidAmount != 10000 {
		t.Errorf("a reported transfer recorded twice = %+v", paid.Payments)
	}
}

func TestResendingARequestOrRepairSavesItOnce(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	client := tc.anonymous()
	requested, repaired := tc.newCase("王宅"), tc.newCase("陳宅")
	tc.acceptCase(repaired)
	requestLink, repairLink := "/api/share/"+tc.progressLink(requested), "/api/share/"+tc.progressLink(repaired)
	request := map[string]any{"location": "主臥", "description": "想加插座", "name": "林小姐", "photoIds": []int64{uploadedPhotoID(client, requestLink+"/photos")}}
	repair := map[string]any{"location": "浴室", "description": "漏水", "name": "林小姐", "photoIds": []int64{uploadedPhotoID(client, repairLink+"/photos")}}
	for _, form := range []resentForm{
		{name: "request", path: requestLink + "/requests", body: request, edited: edited(edited(request, "photoIds", []int64{}), "description", "想加兩個插座"), records: countAt[store.ClientRequest](tc, fmt.Sprintf("/api/cases/%d/client-requests", requested))},
		{name: "repair", path: repairLink + "/repairs", body: repair, edited: edited(edited(repair, "photoIds", []int64{}), "description", "還在漏"), records: countAt[store.RepairRequest](tc, fmt.Sprintf("/api/cases/%d/repairs", repaired))},
	} {
		form.sender, form.status = client, http.StatusCreated
		t.Run(form.name, form.check)
	}
}

func TestSendingTheSameFormAtTheSameTimeSavesItOnce(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.caseWithConfirmedQuote(100000)
	milestone := tc.setMilestones(caseID, 100000)[0]
	var sends sync.WaitGroup
	for range 5 {
		sends.Go(func() {
			_, err := tc.store.MarkPaid(t.Context(), milestone.ID, store.PaymentInput{PaidAmount: 10000, PaidOn: "2026-12-01"}, formKey("a"))
			if err != nil {
				t.Errorf("record payment: %v", err)
			}
		})
	}
	sends.Wait()
	if paid := tc.milestones(caseID)[0]; paid.PaidAmount != 10000 || len(paid.Payments) != 1 {
		t.Fatalf("payments after sending together = %+v", paid.Payments)
	}
}
