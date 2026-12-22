package httpapi

import (
	"bytes"
	"context"
	"fmt"
	"image"
	"image/png"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/drawingreview"
	"github.com/Jyunlion/interior_design/backend/internal/store"
	"github.com/Jyunlion/interior_design/backend/internal/storetest"
)

type fakeReviewer struct {
	requests []drawingreview.Request
	fail     error
	started  chan struct{}
	release  chan struct{}
}

func (f *fakeReviewer) Model() string {
	return "claude-opus-5-6"
}

func (f *fakeReviewer) Review(_ context.Context, request drawingreview.Request) (drawingreview.Review, error) {
	f.requests = append(f.requests, request)
	if f.started != nil {
		f.started <- struct{}{}
		<-f.release
	}
	if f.fail != nil {
		return drawingreview.Review{}, f.fail
	}
	return drawingreview.Review{Summary: "兩房平面圖", Items: []drawingreview.Item{
		{Audience: drawingreview.AudienceClient, Kind: drawingreview.KindConfirm, Area: "主臥", Title: "長輩夜間起身需要扶手嗎？", Reason: "需求提到長輩同住"},
		{Audience: drawingreview.AudienceSelf, Kind: drawingreview.KindImprove, Area: "玄關", Title: "玄關加一座鞋櫃", Reason: "圖上沒有鞋櫃"},
	}}, nil
}

func newReviewTestClient(t *testing.T, reviewer drawingreview.Reviewer) *testClient {
	t.Helper()
	tc := newTestClientWithStore(t, storetest.Open(t))
	tc.server = httptest.NewServer(NewRouter(Config{Store: tc.store, Password: testPassword, DrawingReviewer: reviewer}))
	t.Cleanup(tc.server.Close)
	jar, err := cookiejar.New(nil)
	if err != nil {
		t.Fatal(err)
	}
	tc.client = &http.Client{Jar: jar}
	tc.login()
	return tc
}

func pngImage(t *testing.T, width, height int) string {
	t.Helper()
	var buffer bytes.Buffer
	if err := png.Encode(&buffer, image.NewGray(image.Rect(0, 0, width, height))); err != nil {
		t.Fatal(err)
	}
	return buffer.String()
}

func (tc *testClient) reviewCase() int64 {
	tc.t.Helper()
	var intake store.ClientIntake
	tc.do(http.MethodPost, "/api/client-intakes", store.ClientIntakeCreateInput{Label: "王小姐"}, http.StatusCreated, &intake)
	tc.anonymous().do(http.MethodPut, "/api/share/"+intake.Token+"/intake", map[string]any{
		"contactName": "王美麗", "phone": "0912-345-678", "address": "台北市信義區松仁路 1 號", "areaPing": 28, "budget": 1200000, "houseType": store.IntakeHouseOld, "spaces": "王美麗的媽媽同住，養一隻貓",
		"lifestyle": map[string]any{"adults": 2, "styleNote": "只留在需求調查"},
	}, http.StatusOK, nil)
	var c store.CaseWithSummary
	tc.do(http.MethodPost, fmt.Sprintf("/api/client-intakes/%d/case", intake.ID), map[string]any{
		"name": "王美麗 松仁路", "clientName": "王美麗", "clientPhone": "0912-345-678", "address": "台北市信義區松仁路 1 號", "areaPing": 28,
		"notes": "新客需求調查\n預算：約 120 萬\n先打 0987 654 321 找先生\n想要大餐桌",
	}, http.StatusCreated, &c)
	return c.ID
}

func TestDrawingReviewSendsCaseContextWithoutPersonalDataOrPrices(t *testing.T) {
	t.Parallel()
	reviewer := &fakeReviewer{}
	tc := newReviewTestClient(t, reviewer)
	caseID := tc.reviewCase()
	var quote store.Quote
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/quotes", caseID), nil, http.StatusCreated, &quote)
	tc.do(http.MethodPut, fmt.Sprintf("/api/quotes/%d", quote.ID), map[string]any{"items": []domain.LineItem{
		{Trade: "木作", Name: "電視牆", Unit: "式", QuantityMilli: 1500, UnitPrice: 87654, UnitCost: 54321, Note: "王美麗指定"},
	}}, http.StatusOK, nil)
	document := tc.uploadDocument(caseID, map[string]string{"title": "王美麗平面圖", "category": "drawing"}, "image/png", pngImage(t, 3000, 1000), http.StatusCreated)

	var review store.DrawingReview
	tc.do(http.MethodPost, fmt.Sprintf("/api/documents/%d/review", document.ID), store.DrawingReviewInput{Focus: " 收納 "}, http.StatusOK, &review)
	if review.Summary != "兩房平面圖" || len(review.Items) != 2 || review.Focus != "收納" {
		t.Fatalf("review = %+v", review)
	}
	request := reviewer.requests[0]
	if request.Needs != "〇〇的媽媽同住，養一隻貓" || request.HouseType != "老屋" || request.AreaPing != 28 || request.Title != "〇〇平面圖" {
		t.Errorf("context = %+v", request)
	}
	if len(request.QuoteItems) != 1 || request.QuoteItems[0].Quantity != "1.5 式" || request.QuoteItems[0].Note != "〇〇指定" {
		t.Errorf("quote items = %+v", request.QuoteItems)
	}
	if request.MediaType != "image/jpeg" {
		t.Errorf("media type = %s, want a resized JPEG", request.MediaType)
	}
	config, _, err := image.DecodeConfig(bytes.NewReader(request.Data))
	if err != nil || config.Width != 2576 {
		t.Errorf("sent image = %+v, err = %v", config, err)
	}
	request.Data = nil
	sent := fmt.Sprintf("%+v", request)
	for _, secret := range []string{"王美麗", "0912", "0987", "松仁路", "120", "87654", "54321", "只留在需求調查"} {
		if strings.Contains(sent, secret) {
			t.Errorf("request leaks %q: %s", secret, sent)
		}
	}
	if !strings.Contains(request.CaseNotes, "想要大餐桌") {
		t.Errorf("case notes = %q", request.CaseNotes)
	}
}

func TestDrawingReviewItemsBecomeDesignerTodosOnce(t *testing.T) {
	t.Parallel()
	tc := newReviewTestClient(t, &fakeReviewer{})
	caseID := tc.reviewCase()
	document := tc.uploadDocument(caseID, map[string]string{"title": "平面圖", "category": "drawing"}, "application/pdf", "%PDF-1.4", http.StatusCreated)
	path := fmt.Sprintf("/api/documents/%d/review", document.ID)
	var review store.DrawingReview
	tc.do(http.MethodPost, path, store.DrawingReviewInput{}, http.StatusOK, &review)
	tc.do(http.MethodPost, path+"/todos", store.DrawingReviewTodosInput{}, http.StatusBadRequest, nil)
	tc.do(http.MethodPost, path+"/todos", store.DrawingReviewTodosInput{ItemIDs: []int64{999999}}, http.StatusNotFound, nil)
	both := store.DrawingReviewTodosInput{ItemIDs: []int64{review.Items[0].ID, review.Items[1].ID}}
	tc.do(http.MethodPost, path+"/todos", both, http.StatusOK, &review)
	tc.do(http.MethodPost, path+"/todos", both, http.StatusOK, &review)
	if review.Items[0].TodoID == nil || review.Items[1].TodoID == nil {
		t.Fatalf("items = %+v", review.Items)
	}
	var todos []store.Todo
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/todos", caseID), nil, http.StatusOK, &todos)
	if len(todos) != 2 || todos[0].Title != "問業主：主臥，長輩夜間起身需要扶手嗎？" || todos[1].Title != "檢查圖面：玄關加一座鞋櫃" || todos[0].ForClient {
		t.Fatalf("todos = %+v", todos)
	}
	tc.do(http.MethodDelete, fmt.Sprintf("/api/todos/%d", todos[0].ID), nil, http.StatusNoContent, nil)
	var listed caseDrawingReviews
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/drawing-reviews", caseID), nil, http.StatusOK, &listed)
	if !listed.Enabled || len(listed.Reviews) != 1 || listed.Reviews[0].Items[0].TodoID != nil {
		t.Fatalf("listed = %+v", listed)
	}

	tc.do(http.MethodDelete, fmt.Sprintf("/api/documents/%d", document.ID), nil, http.StatusNoContent, nil)
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/drawing-reviews", caseID), nil, http.StatusOK, &listed)
	if len(listed.Reviews) != 0 {
		t.Fatalf("reviews left after deleting the drawing: %+v", listed.Reviews)
	}
}

func TestDrawingReviewRefusesWhatItShouldNotSend(t *testing.T) {
	t.Parallel()
	reviewer := &fakeReviewer{}
	tc := newReviewTestClient(t, reviewer)
	caseID := tc.reviewCase()
	contract := tc.uploadDocument(caseID, map[string]string{"title": "合約", "category": "contract"}, "application/pdf", "%PDF-1.4", http.StatusCreated)
	old := tc.uploadDocument(caseID, map[string]string{"title": "平面圖", "category": "drawing"}, "application/pdf", "%PDF-1.4", http.StatusCreated)
	broken := tc.uploadDocument(caseID, map[string]string{"groupId": fmt.Sprint(old.GroupID)}, "image/png", "\x89PNG\r\n\x1a\nbroken", http.StatusCreated)
	large := tc.uploadDocument(caseID, map[string]string{"title": "施工圖", "category": "drawing"}, "application/pdf", "%PDF-"+strings.Repeat("x", 10<<20), http.StatusCreated)
	review := func(id int64, focus string, status int) {
		tc.do(http.MethodPost, fmt.Sprintf("/api/documents/%d/review", id), store.DrawingReviewInput{Focus: focus}, status, nil)
	}
	review(contract.ID, "", http.StatusBadRequest)
	review(old.ID, "", http.StatusConflict)
	var body errorResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/documents/%d/review", broken.ID), store.DrawingReviewInput{}, http.StatusBadRequest, &body)
	if !strings.Contains(body.Message, "格式讀不懂") {
		t.Errorf("broken image message = %q", body.Message)
	}
	review(large.ID, "", http.StatusBadRequest)
	review(old.ID, strings.Repeat("字", 201), http.StatusBadRequest)
	review(999999, "", http.StatusNotFound)
	tc.anonymous().do(http.MethodPost, fmt.Sprintf("/api/documents/%d/review", old.ID), store.DrawingReviewInput{}, http.StatusUnauthorized, nil)
	if len(reviewer.requests) != 0 {
		t.Fatalf("sent %d drawings", len(reviewer.requests))
	}
}

func TestDrawingReviewExplainsFailures(t *testing.T) {
	t.Parallel()
	reviewer := &fakeReviewer{}
	tc := newReviewTestClient(t, reviewer)
	document := tc.uploadDocument(tc.reviewCase(), map[string]string{"title": "平面圖", "category": "drawing"}, "application/pdf", "%PDF-1.4", http.StatusCreated)
	path := fmt.Sprintf("/api/documents/%d/review", document.ID)
	for failure, want := range map[error]string{
		drawingreview.ErrOutOfCredit: "額度用完",
		drawingreview.ErrBadKey:      "金鑰無效",
		drawingreview.ErrBusy:        "很忙",
		drawingreview.ErrRejected:    "無法讀",
	} {
		reviewer.fail = fmt.Errorf("%w: upstream detail", failure)
		var body errorResponse
		tc.do(http.MethodPost, path, store.DrawingReviewInput{}, http.StatusBadGateway, &body)
		if !strings.Contains(body.Message, want) || strings.Contains(body.Message, "upstream") {
			t.Errorf("%v: message = %q", failure, body.Message)
		}
	}

	disabled := newReviewTestClient(t, nil)
	caseID := disabled.reviewCase()
	document = disabled.uploadDocument(caseID, map[string]string{"title": "平面圖", "category": "drawing"}, "application/pdf", "%PDF-1.4", http.StatusCreated)
	disabled.do(http.MethodPost, fmt.Sprintf("/api/documents/%d/review", document.ID), store.DrawingReviewInput{}, http.StatusServiceUnavailable, nil)
	var listed caseDrawingReviews
	disabled.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/drawing-reviews", caseID), nil, http.StatusOK, &listed)
	if listed.Enabled {
		t.Error("reviews must be off without a reviewer")
	}
}

func TestDrawingReviewRunsOneAtATime(t *testing.T) {
	t.Parallel()
	reviewer := &fakeReviewer{started: make(chan struct{}), release: make(chan struct{})}
	tc := newReviewTestClient(t, reviewer)
	document := tc.uploadDocument(tc.reviewCase(), map[string]string{"title": "平面圖", "category": "drawing"}, "application/pdf", "%PDF-1.4", http.StatusCreated)
	path := fmt.Sprintf("/api/documents/%d/review", document.ID)
	finished := make(chan struct{})
	go func() {
		defer close(finished)
		tc.do(http.MethodPost, path, store.DrawingReviewInput{}, http.StatusOK, nil)
	}()
	<-reviewer.started
	tc.do(http.MethodPost, path, store.DrawingReviewInput{}, http.StatusConflict, nil)
	close(reviewer.release)
	<-finished
	if len(reviewer.requests) != 1 {
		t.Fatalf("requests = %d", len(reviewer.requests))
	}
}
