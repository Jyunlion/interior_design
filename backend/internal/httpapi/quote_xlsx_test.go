package httpapi

import (
	"archive/zip"
	"bytes"
	"fmt"
	"io"
	"net/http"
	"slices"
	"strings"
	"testing"

	"github.com/xuri/excelize/v2"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) downloadXLSX(path string) (*excelize.File, []byte, http.Header) {
	tc.t.Helper()
	response, err := tc.client.Get(tc.server.URL + path)
	if err != nil {
		tc.t.Fatal(err)
	}
	defer func() { _ = response.Body.Close() }()
	body, err := io.ReadAll(response.Body)
	if err != nil {
		tc.t.Fatal(err)
	}
	if response.StatusCode != http.StatusOK || response.Header.Get("Content-Type") != xlsxContentType {
		tc.t.Fatalf("GET %s: status %d type %q body %s", path, response.StatusCode, response.Header.Get("Content-Type"), body)
	}
	file, err := excelize.OpenReader(bytes.NewReader(body))
	if err != nil {
		tc.t.Fatal(err)
	}
	tc.t.Cleanup(func() { _ = file.Close() })
	return file, body, response.Header
}

func sheetRows(t *testing.T, file *excelize.File) [][]string {
	t.Helper()
	rows, err := file.GetRows(file.GetSheetList()[0], excelize.Options{RawCellValue: true})
	if err != nil {
		t.Fatal(err)
	}
	return rows
}

func rowLabelled(rows [][]string, label string) []string {
	for _, row := range rows {
		if slices.Contains(row, label) {
			return row
		}
	}
	return nil
}

func rowAmount(row []string) string {
	if len(row) > 7 {
		return row[7]
	}
	return ""
}

func unzippedText(t *testing.T, body []byte) string {
	t.Helper()
	archive, err := zip.NewReader(bytes.NewReader(body), int64(len(body)))
	if err != nil {
		t.Fatal(err)
	}
	var all strings.Builder
	for _, entry := range archive.File {
		reader, err := entry.Open()
		if err != nil {
			t.Fatal(err)
		}
		content, err := io.ReadAll(reader)
		_ = reader.Close()
		if err != nil {
			t.Fatal(err)
		}
		all.Write(content)
	}
	return all.String()
}

func TestQuoteXLSXExportMatchesTotalsWithoutCosts(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	tc.do(http.MethodPut, "/api/studio", map[string]any{"name": "木子設計", "phone": "0912-345-678", "taxId": "24681357", "issuesInvoices": true}, http.StatusOK, nil)
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "王宅/三房", "clientName": "王先生", "address": "台北市信義路"}, http.StatusCreated, &c)
	var quote store.Quote
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/quotes", c.ID), nil, http.StatusCreated, &quote)
	cabinet := item("木作", "系統櫃", "尺", 12500, 6500)
	cabinet["unitCost"] = 4321
	cabinet["brandModel"] = "E1 板"
	paint := item("油漆", "全室乳膠漆", "坪", 25000, 1200)
	paint["unitCost"] = 987
	paint["note"] = "含批土"
	path := fmt.Sprintf("/api/quotes/%d", quote.ID)
	tc.do(http.MethodPut, path, map[string]any{"items": []map[string]any{cabinet, paint}, "discount": 1250, "terms": "1. 報價有效期限 30 天。", "exclusions": []string{"燈具", "窗簾"}}, http.StatusOK, &quote)
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d/payments", c.ID), map[string]any{"milestones": []store.MilestoneInput{{Name: "簽約訂金", Amount: 30000}, {Name: "完工驗收", Amount: quote.Total - 30000}}}, http.StatusOK, nil)

	tc.anonymous().do(http.MethodGet, path+"/quote.xlsx", nil, http.StatusUnauthorized, nil)
	tc.do(http.MethodGet, "/api/quotes/999999/quote.xlsx", nil, http.StatusNotFound, nil)

	file, body, header := tc.downloadXLSX(path + "/quote.xlsx")
	wantDisposition := `attachment; filename="quote-` + fmt.Sprint(quote.ID) + `-v1.xlsx"; filename*=UTF-8''%E5%A0%B1%E5%83%B9%E5%96%AE-%E7%8E%8B%E5%AE%85%E4%B8%89%E6%88%BF-v1.xlsx`
	if got := header.Get("Content-Disposition"); got != wantDisposition {
		t.Errorf("Content-Disposition = %q, want %q", got, wantDisposition)
	}
	rows := sheetRows(t, file)
	if rows[0][0] != "木子設計" || !strings.Contains(rows[1][0], "24681357") {
		t.Errorf("studio header = %q", rows[:2])
	}
	if rowLabelled(rows, "不含這些") == nil || rowLabelled(rows, "2. 窗簾") == nil {
		t.Errorf("exclusions missing: %q", rows)
	}
	if rowLabelled(rows, "案名：王宅/三房") == nil || rowLabelled(rows, "報價版本：第 1 版") == nil || rowLabelled(rows, "有效期限：送出後起算 30 天") == nil {
		t.Errorf("case fields missing: %q", rows[:6])
	}
	if row := rowLabelled(rows, "系統櫃"); !slices.Equal(row, []string{"1", "木作", "系統櫃", "E1 板", "尺", "12.5", "6500", "81250"}) {
		t.Errorf("cabinet row = %q", row)
	}
	totals := map[string]int64{"小計": quote.Subtotal, "優惠折讓": -quote.Discount, "營業稅 5%": quote.Tax, "合計（含稅）": quote.Total}
	for label, want := range totals {
		if got := rowAmount(rowLabelled(rows, label)); got != fmt.Sprint(want) {
			t.Errorf("%s = %s, want %d", label, got, want)
		}
	}
	if got := rowAmount(rowLabelled(rows, "第 1 期　簽約訂金")); got != "30000" {
		t.Errorf("installment = %s", got)
	}
	if rowLabelled(rows, "1. 報價有效期限 30 天。") == nil {
		t.Error("terms missing")
	}
	tc.do(http.MethodPost, path+"/send", nil, http.StatusOK, &quote)
	sent, _, _ := tc.downloadXLSX(path + "/quote.xlsx")
	if quote.ValidUntil == "" || rowLabelled(sheetRows(t, sent), "有效期限："+quote.ValidUntil) == nil {
		t.Errorf("a sent quote should list its last day %q", quote.ValidUntil)
	}
	text := unzippedText(t, body)
	for _, cost := range []string{"4321", "987", "成本", "毛利"} {
		if strings.Contains(text, cost) {
			t.Errorf("xlsx contains %q", cost)
		}
	}
}

func TestChangeOrderXLSXExport(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "林宅"}, http.StatusCreated, &c)
	var order store.ChangeOrder
	tile := item("泥作", "追加壁磚", "坪", 2000, 4500)
	tile["unitCost"] = 3333
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/change-orders", c.ID), map[string]any{
		"title": "追加壁磚", "reason": "業主要求加貼浴室腰帶", "items": []map[string]any{tile, item("木作", "取消吊櫃", "式", -1000, 6000)},
	}, http.StatusCreated, &order)

	file, body, header := tc.downloadXLSX(fmt.Sprintf("/api/change-orders/%d/change-order.xlsx", order.ID))
	if got := header.Get("Content-Disposition"); !strings.Contains(got, "filename*=UTF-8''%E8%AE%8A%E6%9B%B4%E5%96%AE-%E6%9E%97%E5%AE%85-1.xlsx") {
		t.Errorf("Content-Disposition = %q", got)
	}
	rows := sheetRows(t, file)
	if got := rowAmount(rowLabelled(rows, "合計")); got != fmt.Sprint(order.Total) || order.Total != 3000 {
		t.Errorf("total = %s, order total %d", got, order.Total)
	}
	if row := rowLabelled(rows, "取消吊櫃"); rowAmount(row) != "-6000" {
		t.Errorf("deduction row = %q", row)
	}
	if rowLabelled(rows, "變更原因") == nil || rowLabelled(rows, "業主要求加貼浴室腰帶") == nil {
		t.Error("reason missing")
	}
	if strings.Contains(unzippedText(t, body), "3333") {
		t.Error("xlsx contains unit cost")
	}
}
