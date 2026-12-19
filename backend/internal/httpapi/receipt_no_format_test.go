package httpapi

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestReceiptNumbersSavedAsCanonicalUniformInvoice(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("陳宅")
	milestones := tc.setMilestones(caseID, 60000, 40000)

	recorded := tc.recordPayment(milestones[0].ID, 20000, "2026-12-02", "ab12345678")
	if recorded.ReceiptNo != "AB-12345678" || recorded.Payments[0].ReceiptNo != "AB-12345678" {
		t.Fatalf("recorded receipt = %q / %q, want AB-12345678", recorded.ReceiptNo, recorded.Payments[0].ReceiptNo)
	}

	var updated store.PaymentMilestone
	tc.do(http.MethodPut, fmt.Sprintf("/api/payment-records/%d", recorded.Payments[0].ID), store.PaymentRecordUpdateInput{
		Method: recorded.Payments[0].Method, AccountLast5: recorded.Payments[0].AccountLast5, ReceiptNo: "cd 87654321",
	}, http.StatusOK, &updated)
	if updated.Payments[0].ReceiptNo != "CD-87654321" {
		t.Fatalf("updated receipt = %q, want CD-87654321", updated.Payments[0].ReceiptNo)
	}

	second := tc.recordPayment(milestones[1].ID, 40000, "2026-12-03", "")
	var set store.PaymentMilestone
	tc.do(http.MethodPut, fmt.Sprintf("/api/payments/%d/receipt-no", second.ID), map[string]string{"receiptNo": " ef-11112222 "}, http.StatusOK, &set)
	if set.ReceiptNo != "EF-11112222" {
		t.Fatalf("set receipt = %q, want EF-11112222", set.ReceiptNo)
	}

	tc.do(http.MethodPut, fmt.Sprintf("/api/payments/%d/receipt-no", second.ID), map[string]string{"receiptNo": "收據 r-0012"}, http.StatusOK, &set)
	if set.ReceiptNo != "收據 r-0012" {
		t.Fatalf("free-form receipt = %q, want kept as typed", set.ReceiptNo)
	}
}
