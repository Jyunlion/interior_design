package httpapi

import (
	"encoding/csv"
	"fmt"
	"io"
	"net/http"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestLedgerCSVForAccountant(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.anonymous().do(http.MethodGet, "/api/ledger.csv?month=2026-12", nil, http.StatusUnauthorized, nil)
	tc.login()
	tc.do(http.MethodGet, "/api/ledger.csv?month=2026-13", nil, http.StatusBadRequest, nil)
	tc.do(http.MethodGet, "/api/ledger.csv", nil, http.StatusBadRequest, nil)

	var home store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "=王宅", "clientName": "王小姐"}, http.StatusCreated, &home)
	milestones := tc.setMilestones(home.ID, 300000, 200000)
	tc.do(http.MethodPut, fmt.Sprintf("/api/payments/%d/receipt-no", milestones[0].ID), receiptNoRequest{ReceiptNo: "AB-12345678"}, http.StatusConflict, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/paid", milestones[0].ID), store.PaymentInput{PaidAmount: 300000, PaidOn: "2026-12-01", ReceiptNo: strings.Repeat("號", 31)}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/paid", milestones[0].ID), store.PaymentInput{PaidAmount: 300000, PaidOn: "2026-12-01", ReceiptNo: " AB-1234567 ", Method: store.PaymentMethodTransfer, AccountLast5: "54321"}, http.StatusOK, nil)
	var corrected store.PaymentMilestone
	tc.do(http.MethodPut, fmt.Sprintf("/api/payments/%d/receipt-no", milestones[0].ID), receiptNoRequest{ReceiptNo: "AB-12345678"}, http.StatusOK, &corrected)
	if corrected.ReceiptNo != "AB-12345678" {
		t.Fatalf("receipt no = %q", corrected.ReceiptNo)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/paid", milestones[1].ID), store.PaymentInput{PaidAmount: 200000, PaidOn: "2026-11-30"}, http.StatusOK, nil)
	expense := func(input store.ExpenseInput) {
		tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/expenses", home.ID), input, http.StatusCreated, nil)
	}
	expense(store.ExpenseInput{SpentOn: "2026-12-01", Payee: "阿明", Trade: "水電", Amount: 80000, Paid: true, Note: "第一期,工資"})
	expense(store.ExpenseInput{SpentOn: "2026-12-05", Payee: "冠軍建材", Amount: 45000, Paid: false})
	expense(store.ExpenseInput{SpentOn: "2026-11-30", Payee: "陳師傅", Amount: 1000, Paid: true})

	response, err := tc.client.Get(tc.server.URL + "/api/ledger.csv?month=2026-12")
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = response.Body.Close() }()
	if response.StatusCode != http.StatusOK || !strings.HasPrefix(response.Header.Get("Content-Type"), "text/csv") {
		t.Fatalf("status %d, type %q", response.StatusCode, response.Header.Get("Content-Type"))
	}
	if disposition := response.Header.Get("Content-Disposition"); !strings.Contains(disposition, `filename="ledger-2026-12.csv"`) {
		t.Fatalf("disposition = %q", disposition)
	}
	body, err := io.ReadAll(response.Body)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(string(body), "\xef\xbb\xbf") {
		t.Fatal("missing UTF-8 BOM for Excel")
	}
	rows, err := csv.NewReader(strings.NewReader(strings.TrimPrefix(string(body), "\xef\xbb\xbf"))).ReadAll()
	if err != nil {
		t.Fatal(err)
	}
	want := [][]string{
		{"日期", "類型", "案件", "對象", "項目", "工種", "金額", "狀態", "備註", "發票／收據號碼", "付款日", "付款方式", "末五碼", "發票狀態"},
		{"2026-12-01", "收入", "'=王宅", "王小姐", "工程款（第 1 期）", "", "300000", "已收", "", "AB-12345678", "2026-12-01", "匯款", "54321", "已開"},
		{"2026-12-01", "支出", "'=王宅", "阿明", "", "水電", "80000", "已付", "第一期,工資", "", "2026-12-01", "", "", ""},
		{"2026-12-05", "支出", "'=王宅", "冠軍建材", "", "", "45000", "未付", "", "", "", "", "", ""},
	}
	if fmt.Sprint(rows) != fmt.Sprint(want) {
		t.Fatalf("rows =\n%v\nwant\n%v", rows, want)
	}
}
