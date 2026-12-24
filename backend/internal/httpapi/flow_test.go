package httpapi

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"mime/multipart"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"net/textproto"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/photometa/photometatest"
	"github.com/Jyunlion/interior_design/backend/internal/store"
	"github.com/Jyunlion/interior_design/backend/internal/storetest"
)

const testPassword = "secret-pass"

type testClient struct {
	t      *testing.T
	server *httptest.Server
	client *http.Client
	store  *store.Store
	clock  *time.Time
}

func newTestClient(t *testing.T) *testClient {
	t.Helper()
	return newTestClientWithStore(t, storetest.Open(t))
}

func newTestClientWithStore(t *testing.T, dataStore *store.Store) *testClient {
	t.Helper()
	now := time.Date(2026, 12, 1, 9, 0, 0, 0, time.UTC)
	tc := &testClient{t: t, store: dataStore, clock: &now}
	dataStore.SetClock(func() time.Time { return *tc.clock })
	tc.server = httptest.NewServer(NewRouter(Config{Store: dataStore, Password: testPassword}))
	t.Cleanup(tc.server.Close)
	jar, err := cookiejar.New(nil)
	if err != nil {
		t.Fatalf("cookie jar: %v", err)
	}
	tc.client = &http.Client{Jar: jar}
	return tc
}

func (tc *testClient) useProductionPool() {
	tc.store.LimitConnections(store.MaxConns)
}

func (tc *testClient) anonymous() *testClient {
	return &testClient{t: tc.t, server: tc.server, client: &http.Client{}, store: tc.store, clock: tc.clock}
}

func (tc *testClient) do(method, path string, body any, wantStatus int, out any) {
	tc.t.Helper()
	var reader io.Reader
	if body != nil {
		encoded, err := json.Marshal(body)
		if err != nil {
			tc.t.Fatalf("encode: %v", err)
		}
		reader = bytes.NewReader(encoded)
	}
	request, err := http.NewRequest(method, tc.server.URL+path, reader)
	if err != nil {
		tc.t.Fatalf("new request: %v", err)
	}
	request.Header.Set("Content-Type", "application/json")
	tc.send(request, wantStatus, out)
}

func (tc *testClient) send(request *http.Request, wantStatus int, out any) {
	tc.t.Helper()
	response, err := tc.client.Do(request)
	if err != nil {
		tc.t.Fatalf("%s %s: %v", request.Method, request.URL.Path, err)
	}
	defer func() { _ = response.Body.Close() }()
	raw, _ := io.ReadAll(response.Body)
	if response.StatusCode != wantStatus {
		tc.t.Fatalf("%s %s: status %d, want %d, body %s", request.Method, request.URL.Path, response.StatusCode, wantStatus, raw)
	}
	if out != nil {
		if err := json.Unmarshal(raw, out); err != nil {
			tc.t.Fatalf("decode %s: %v (%s)", request.URL.Path, err, raw)
		}
	}
}

func (tc *testClient) login() {
	tc.t.Helper()
	tc.do(http.MethodPost, "/api/auth/login", map[string]string{"password": testPassword}, http.StatusOK, nil)
}

func (tc *testClient) uploadPhoto(caseID int64) store.Photo {
	tc.t.Helper()
	var photo store.Photo
	tc.uploadPhotoTo(fmt.Sprintf("/api/cases/%d/photos", caseID), http.StatusCreated, &photo)
	return photo
}

func (tc *testClient) uploadPhotoTo(path string, wantStatus int, out any) {
	tc.t.Helper()
	tc.uploadContentTo(path, "a photo", wantStatus, out)
}

func (tc *testClient) uploadContentTo(path, content string, wantStatus int, out any) {
	tc.t.Helper()
	var buffer bytes.Buffer
	writer := multipart.NewWriter(&buffer)
	header := textproto.MIMEHeader{}
	header.Set("Content-Disposition", `form-data; name="photo"; filename="pipe.jpg"`)
	header.Set("Content-Type", "image/jpeg")
	part, err := writer.CreatePart(header)
	if err != nil {
		tc.t.Fatalf("create part: %v", err)
	}
	_, _ = part.Write(photometatest.JPEGWithComment(content))
	_ = writer.Close()
	request, err := http.NewRequest(http.MethodPost, tc.server.URL+path, &buffer)
	if err != nil {
		tc.t.Fatalf("new request: %v", err)
	}
	request.Header.Set("Content-Type", writer.FormDataContentType())
	tc.send(request, wantStatus, out)
}

func item(trade, name, unit string, quantityMilli, unitPrice int64) map[string]any {
	return map[string]any{"trade": trade, "name": name, "unit": unit, "quantityMilli": quantityMilli, "unitPrice": unitPrice}
}

func TestDesignerEndpointsRequireLogin(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.do(http.MethodGet, "/api/cases", nil, http.StatusUnauthorized, nil)
	tc.do(http.MethodPost, "/api/auth/login", map[string]string{"password": "wrong"}, http.StatusUnauthorized, nil)
	var me meResponse
	tc.do(http.MethodGet, "/api/auth/me", nil, http.StatusOK, &me)
	if me.Authenticated {
		t.Fatal("should not be authenticated")
	}
	tc.login()
	tc.do(http.MethodGet, "/api/auth/me", nil, http.StatusOK, &me)
	if !me.Authenticated {
		t.Fatal("should be authenticated after login")
	}
	tc.do(http.MethodPost, "/api/auth/logout", nil, http.StatusOK, nil)
	tc.do(http.MethodGet, "/api/cases", nil, http.StatusUnauthorized, nil)
}

func TestLoginDisabledWithoutPassword(t *testing.T) {
	t.Parallel()
	dataStore := storetest.Open(t)
	recorder := httptest.NewRecorder()
	request := httptest.NewRequest(http.MethodPost, "/api/auth/login", bytes.NewBufferString(`{"password":""}`))
	NewRouter(Config{Store: dataStore}).ServeHTTP(recorder, request)
	if recorder.Code != http.StatusServiceUnavailable {
		t.Fatalf("status = %d", recorder.Code)
	}
}

func TestQuoteLifecycle(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()

	var created store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "王先生 信義區住宅", "clientName": "王先生", "areaPing": 32.5}, http.StatusCreated, &created)
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": " "}, http.StatusBadRequest, nil)

	var quote store.Quote
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/quotes", created.ID), nil, http.StatusCreated, &quote)
	if quote.Version != 1 || quote.Status != store.QuoteDraft {
		t.Fatalf("unexpected quote %+v", quote)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/quotes", created.ID), nil, http.StatusConflict, nil)

	items := []map[string]any{
		item("木作", "天花板", "坪", 32500, 3800),
		item("油漆", "全室乳膠漆", "坪", 32500, 1200),
	}
	tc.do(http.MethodPut, fmt.Sprintf("/api/quotes/%d", quote.ID), map[string]any{"items": items}, http.StatusOK, &quote)
	if quote.Total != 162500 {
		t.Fatalf("total = %d, want 162500", quote.Total)
	}

	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/send", quote.ID), nil, http.StatusOK, &quote)
	if quote.ShareToken == "" || quote.Status != store.QuoteSent {
		t.Fatalf("send did not create link: %+v", quote)
	}
	tc.do(http.MethodPut, fmt.Sprintf("/api/quotes/%d", quote.ID), map[string]any{"items": items}, http.StatusConflict, nil)

	var catalog []store.CatalogItem
	tc.do(http.MethodGet, "/api/catalog?q=天花", nil, http.StatusOK, &catalog)
	if len(catalog) != 1 || catalog[0].UnitPrice != 3800 {
		t.Fatalf("catalog not learned: %+v", catalog)
	}

	client := tc.anonymous()
	var view shareView
	client.do(http.MethodGet, "/api/share/"+quote.ShareToken, nil, http.StatusOK, &view)
	if view.Quote == nil || view.Quote.Total != 162500 || view.Case.ClientName != "王先生" {
		t.Fatalf("share view wrong: %+v", view)
	}
	client.do(http.MethodPost, "/api/share/"+quote.ShareToken+"/confirm", map[string]string{"name": ""}, http.StatusBadRequest, nil)
	client.do(http.MethodPost, "/api/share/"+quote.ShareToken+"/confirm", map[string]string{"name": "王大明"}, http.StatusOK, &view)
	if view.Quote.Status != store.QuoteConfirmed || view.Quote.ConfirmedBy != "王大明" {
		t.Fatalf("not confirmed: %+v", view.Quote)
	}
	client.do(http.MethodPost, "/api/share/"+quote.ShareToken+"/confirm", map[string]string{"name": "王大明"}, http.StatusConflict, nil)
	client.do(http.MethodGet, "/api/cases", nil, http.StatusUnauthorized, nil)

	var next store.Quote
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/quotes", created.ID), nil, http.StatusCreated, &next)
	if next.Version != 2 || next.Total != 162500 || len(next.Items) != 2 {
		t.Fatalf("new version should copy confirmed quote: %+v", next)
	}

	var withSummary store.CaseWithSummary
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", created.ID), nil, http.StatusOK, &withSummary)
	if withSummary.Summary.ContractTotal != 162500 {
		t.Fatalf("contract total = %d", withSummary.Summary.ContractTotal)
	}
}

func TestChangeOrdersPaymentsAndProgress(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()

	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "林小姐 老屋翻修"}, http.StatusCreated, &c)
	var quote store.Quote
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/quotes", c.ID), nil, http.StatusCreated, &quote)
	tc.do(http.MethodPut, fmt.Sprintf("/api/quotes/%d", quote.ID), map[string]any{"items": []map[string]any{item("水電", "全室配線", "式", 1000, 1000000)}}, http.StatusOK, &quote)
	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/send", quote.ID), nil, http.StatusOK, &quote)
	tc.anonymous().do(http.MethodPost, "/api/share/"+quote.ShareToken+"/confirm", map[string]string{"name": "林小姐"}, http.StatusOK, nil)

	photo := tc.uploadPhoto(c.ID)
	var order store.ChangeOrder
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/change-orders", c.ID), map[string]any{
		"title":    "拆除後發現管線老舊",
		"reason":   "業主同意更換",
		"items":    []map[string]any{item("水電", "更換給水管", "式", 1000, 150000), item("木作", "取消書櫃", "式", -1000, 30000)},
		"photoIds": []int64{photo.ID},
	}, http.StatusCreated, &order)
	if order.Number != 1 || order.Total != 120000 || len(order.PhotoIDs) != 1 {
		t.Fatalf("unexpected change order %+v", order)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/change-orders/%d/send", order.ID), nil, http.StatusOK, &order)

	var withSummary store.CaseWithSummary
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", c.ID), nil, http.StatusOK, &withSummary)
	if withSummary.Summary.PendingChangeTotal != 120000 || withSummary.Summary.ChangeOrderWarning {
		t.Fatalf("summary before approval: %+v", withSummary.Summary)
	}

	client := tc.anonymous()
	client.do(http.MethodGet, fmt.Sprintf("/api/share/%s/photos/%d", order.ShareToken, photo.ID), nil, http.StatusOK, nil)
	client.do(http.MethodPost, "/api/share/"+order.ShareToken+"/confirm", map[string]string{"name": "林小姐"}, http.StatusOK, nil)
	tc.do(http.MethodPut, fmt.Sprintf("/api/change-orders/%d", order.ID), map[string]any{"title": "x", "items": []map[string]any{}}, http.StatusConflict, nil)

	var big store.ChangeOrder
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/change-orders", c.ID), map[string]any{
		"title": "增設全熱交換器", "items": []map[string]any{item("空調", "全熱交換器", "台", 1000, 100000)},
	}, http.StatusCreated, &big)
	tc.do(http.MethodPost, fmt.Sprintf("/api/change-orders/%d/send", big.ID), nil, http.StatusOK, &big)
	client.do(http.MethodPost, "/api/share/"+big.ShareToken+"/reject", map[string]string{"name": "林小姐", "reason": "預算不足"}, http.StatusOK, nil)

	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", c.ID), nil, http.StatusOK, &withSummary)
	if withSummary.Summary.ContractTotal != 1120000 || withSummary.Summary.ApprovedChangeTotal != 120000 {
		t.Fatalf("summary after decisions: %+v", withSummary.Summary)
	}

	var payments paymentsResponse
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/payments", c.ID), nil, http.StatusOK, &payments)
	if len(payments.Suggested) != 6 || payments.Suggested[0].Amount != 224000 {
		t.Fatalf("suggested milestones: %+v", payments.Suggested)
	}
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d/payments", c.ID), paymentsRequest{Milestones: payments.Suggested}, http.StatusOK, &payments)
	first := payments.Milestones[0]
	var milestone store.PaymentMilestone
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/request", first.ID), nil, http.StatusOK, &milestone)
	if milestone.Status != "requested" || milestone.ShareToken == "" {
		t.Fatalf("request payment: %+v", milestone)
	}
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d/payments", c.ID), paymentsRequest{Milestones: payments.Suggested}, http.StatusConflict, nil)

	*tc.clock = tc.clock.Add(8 * 24 * time.Hour)
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", c.ID), nil, http.StatusOK, &withSummary)
	if withSummary.Summary.OverduePaymentsCount != 1 {
		t.Fatalf("overdue count = %d", withSummary.Summary.OverduePaymentsCount)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/paid", first.ID), store.PaymentInput{PaidAmount: 224000, PaidOn: "2026-12-09"}, http.StatusOK, &milestone)
	if milestone.Status != "paid" {
		t.Fatalf("status = %s", milestone.Status)
	}

	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/site-logs", c.ID), store.SiteLogInput{LogDate: "2026-12-09", Summary: "浴室防水", ConcealedWork: true}, http.StatusBadRequest, nil)
	logPhoto := tc.uploadPhoto(c.ID)
	var log store.SiteLog
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/site-logs", c.ID), store.SiteLogInput{LogDate: "2026-12-09", Summary: "浴室防水", ConcealedWork: true, PhotoIDs: []int64{logPhoto.ID}}, http.StatusCreated, &log)

	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", c.ID), nil, http.StatusOK, &link)
	var view shareView
	client.do(http.MethodGet, "/api/share/"+link.Token, nil, http.StatusOK, &view)
	if view.Progress == nil || len(view.Progress.SiteLogs) != 1 || len(view.Progress.ChangeOrders) != 2 || view.Progress.Summary.PaidTotal != 224000 {
		t.Fatalf("progress view: %+v", view.Progress)
	}
	client.do(http.MethodGet, fmt.Sprintf("/api/share/%s/photos/%d", link.Token, logPhoto.ID), nil, http.StatusOK, nil)
	client.do(http.MethodGet, fmt.Sprintf("/api/share/%s/photos/%d", link.Token, photo.ID), nil, http.StatusOK, nil)
	client.do(http.MethodPost, "/api/share/"+link.Token+"/confirm", map[string]string{"name": "林小姐"}, http.StatusBadRequest, nil)

	tc.do(http.MethodDelete, "/api/share-links/"+link.Token, nil, http.StatusNoContent, nil)
	client.do(http.MethodGet, "/api/share/"+link.Token, nil, http.StatusNotFound, nil)
}

func TestChangeOrderWarningAboveTwentyPercent(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "測試案"}, http.StatusCreated, &c)
	var quote store.Quote
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/quotes", c.ID), nil, http.StatusCreated, &quote)
	tc.do(http.MethodPut, fmt.Sprintf("/api/quotes/%d", quote.ID), map[string]any{"items": []map[string]any{item("木作", "櫃體", "尺", 10000, 10000)}}, http.StatusOK, &quote)
	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/send", quote.ID), nil, http.StatusOK, &quote)
	tc.anonymous().do(http.MethodPost, "/api/share/"+quote.ShareToken+"/confirm", map[string]string{"name": "業主"}, http.StatusOK, nil)

	var order store.ChangeOrder
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/change-orders", c.ID), map[string]any{
		"title": "加做衣櫃", "items": []map[string]any{item("木作", "衣櫃", "尺", 3000, 10000)},
	}, http.StatusCreated, &order)
	tc.do(http.MethodPost, fmt.Sprintf("/api/change-orders/%d/send", order.ID), nil, http.StatusOK, &order)

	var withSummary store.CaseWithSummary
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", c.ID), nil, http.StatusOK, &withSummary)
	if !withSummary.Summary.ChangeOrderWarning || withSummary.Summary.ChangeOrderPercent != 30 {
		t.Fatalf("expected warning at 30%%: %+v", withSummary.Summary)
	}
}

func TestRejectsUnsupportedPhotoAndUnknownShare(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "照片測試"}, http.StatusCreated, &c)

	var buffer bytes.Buffer
	writer := multipart.NewWriter(&buffer)
	header := textproto.MIMEHeader{}
	header.Set("Content-Disposition", `form-data; name="photo"; filename="x.exe"`)
	header.Set("Content-Type", "application/octet-stream")
	part, _ := writer.CreatePart(header)
	_, _ = part.Write([]byte("MZ"))
	_ = writer.Close()
	request, _ := http.NewRequest(http.MethodPost, fmt.Sprintf("%s/api/cases/%d/photos", tc.server.URL, c.ID), &buffer)
	request.Header.Set("Content-Type", writer.FormDataContentType())
	var failure errorResponse
	tc.send(request, http.StatusBadRequest, &failure)
	if failure.Message != "只接受 JPEG、PNG、WebP、HEIC 照片" {
		t.Fatalf("message = %q", failure.Message)
	}

	tc.anonymous().do(http.MethodGet, "/api/share/not-a-token", nil, http.StatusNotFound, nil)
}
