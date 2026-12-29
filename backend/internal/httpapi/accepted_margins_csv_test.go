package httpapi

import (
	"encoding/csv"
	"fmt"
	"io"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestAcceptedMarginsCSVListsCasesAcceptedThatMonth(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	*tc.clock = time.Date(2026, 11, 10, 2, 0, 0, 0, time.UTC)
	tc.anonymous().do(http.MethodGet, "/api/reports/accepted-margins.csv?month=2026-11", nil, http.StatusUnauthorized, nil)
	tc.login()
	tc.do(http.MethodGet, "/api/reports/accepted-margins.csv?month=2026-13", nil, http.StatusBadRequest, nil)
	tc.do(http.MethodGet, "/api/reports/accepted-margins.csv", nil, http.StatusBadRequest, nil)

	costed := tc.caseWithCostedQuote(marginItem("水電", "全室配線", 1000, 300000, 200000), item("油漆", "全室油漆", "式", 1000, 100000))
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/expenses", costed), store.ExpenseInput{SpentOn: "2026-11-10", Payee: "阿明", Trade: "水電", Amount: 250000, Paid: true, PaidOn: "2026-11-10"}, http.StatusCreated, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/expenses", costed), store.ExpenseInput{SpentOn: "2026-11-10", Payee: "冠軍建材", Amount: 8000, Paid: true, PaidOn: "2026-11-10", Reimbursable: true}, http.StatusCreated, nil)
	tc.acceptCase(costed)
	uncosted := tc.caseWithCostedQuote(item("木作", "櫃子", "式", 1000, 200000))
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/expenses", uncosted), store.ExpenseInput{SpentOn: "2026-11-10", Payee: "木工", Trade: "木作", Amount: 120000, Paid: true, PaidOn: "2026-11-10"}, http.StatusCreated, nil)
	tc.acceptCase(uncosted)
	unfinished := tc.caseWithCostedQuote(marginItem("水電", "全室配線", 1000, 260000, 160000), marginItem("木作", "櫃子", 1000, 140000, 90000))
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/expenses", unfinished), store.ExpenseInput{SpentOn: "2026-11-10", Payee: "阿明", Trade: "水電", Amount: 180000, Paid: true, PaidOn: "2026-11-10"}, http.StatusCreated, nil)
	tc.acceptCase(unfinished)
	tc.caseWithCostedQuote(marginItem("水電", "配線", 1000, 100000, 50000))

	body := tc.downloadCSV("/api/reports/accepted-margins.csv?month=2026-11", `filename="accepted-margins-2026-11.csv"`)
	want := [][]string{
		{"案件", "驗收日", "合約", "預估成本", "實際支出", "報價毛利", "實際毛利", "備註", "支出記錄", "還沒記的先算"},
		{"毛利測試", "2026-11-10", "400000", "200000", "250000", "200000", "150000", "1 項沒填成本", "已記齊", "0"},
		{"毛利測試", "2026-11-10", "200000", "", "120000", "", "80000", "報價沒填成本", "已記齊", "0"},
		{"毛利測試", "2026-11-10", "400000", "250000", "180000", "150000", "130000", "", "還沒記齊", "90000"},
	}
	if fmt.Sprint(body) != fmt.Sprint(want) {
		t.Fatalf("rows =\n%v\nwant\n%v", body, want)
	}
	if empty := tc.downloadCSV("/api/reports/accepted-margins.csv?month=2026-10", `filename="accepted-margins-2026-10.csv"`); len(empty) != 1 {
		t.Fatalf("october rows = %v, want header only", empty)
	}
}

func (tc *testClient) downloadCSV(path, wantDisposition string) [][]string {
	tc.t.Helper()
	response, err := tc.client.Get(tc.server.URL + path)
	if err != nil {
		tc.t.Fatal(err)
	}
	defer func() { _ = response.Body.Close() }()
	if response.StatusCode != http.StatusOK || !strings.HasPrefix(response.Header.Get("Content-Type"), "text/csv") {
		tc.t.Fatalf("status %d, type %q", response.StatusCode, response.Header.Get("Content-Type"))
	}
	if disposition := response.Header.Get("Content-Disposition"); !strings.Contains(disposition, wantDisposition) {
		tc.t.Fatalf("disposition = %q", disposition)
	}
	raw, err := io.ReadAll(response.Body)
	if err != nil {
		tc.t.Fatal(err)
	}
	if !strings.HasPrefix(string(raw), "\xef\xbb\xbf") {
		tc.t.Fatal("missing UTF-8 BOM for Excel")
	}
	reader := csv.NewReader(strings.NewReader(strings.TrimPrefix(string(raw), "\xef\xbb\xbf")))
	reader.FieldsPerRecord = -1
	rows, err := reader.ReadAll()
	if err != nil {
		tc.t.Fatal(err)
	}
	return rows
}
