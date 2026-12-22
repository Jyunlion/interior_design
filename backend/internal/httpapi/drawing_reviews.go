package httpapi

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/drawingreview"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

const drawingReviewTimeout = 10 * time.Minute

type caseDrawingReviews struct {
	Enabled bool                  `json:"enabled"`
	Reviews []store.DrawingReview `json:"reviews"`
}

func (a *api) registerDrawingReviews(mux *http.ServeMux) {
	routes := map[string]http.HandlerFunc{
		"GET /api/cases/{id}/drawing-reviews":   a.listDrawingReviews,
		"POST /api/documents/{id}/review":       a.reviewDrawing,
		"POST /api/documents/{id}/review/todos": a.addDrawingReviewTodos,
	}
	for pattern, handler := range routes {
		mux.HandleFunc(pattern, a.requireDesigner(handler))
	}
}

func (a *api) listDrawingReviews(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	reviews, err := a.store.ListDrawingReviews(r.Context(), id)
	respond(w, http.StatusOK, caseDrawingReviews{Enabled: a.drawingReviewer != nil, Reviews: reviews}, err)
}

func (a *api) reviewDrawing(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.DrawingReviewInput
	if !decodeJSON(w, r, &input) {
		return
	}
	if a.drawingReviewer == nil {
		writeError(w, http.StatusServiceUnavailable, "review_disabled", "還沒設定 Claude API 金鑰，無法使用 AI 檢查")
		return
	}
	if !a.drawingReviews.TryLock() {
		writeError(w, http.StatusConflict, "review_running", "有一張圖正在檢查，完成後再送下一張")
		return
	}
	defer a.drawingReviews.Unlock()
	ctx, cancel := context.WithTimeout(context.WithoutCancel(r.Context()), drawingReviewTimeout)
	defer cancel()
	request, err := a.store.DrawingReviewRequest(ctx, id, input)
	if err != nil {
		writeStoreError(w, err)
		return
	}
	review, err := a.drawingReviewer.Review(ctx, request)
	if err != nil {
		slog.Error("review drawing", "document", id, "error", err)
		writeError(w, http.StatusBadGateway, "review_failed", drawingReviewFailure(err))
		return
	}
	saved, err := a.store.SaveDrawingReview(ctx, id, input.Focus, a.drawingReviewer.Model(), review)
	respond(w, http.StatusOK, saved, err)
}

func drawingReviewFailure(err error) string {
	switch {
	case errors.Is(err, drawingreview.ErrOutOfCredit):
		return "Claude API 額度用完了，要等下個月重置，或到 Claude Console 加值後再試"
	case errors.Is(err, drawingreview.ErrBadKey):
		return "Claude API 金鑰無效，請重新設定 ANTHROPIC_API_KEY 後再部署一次"
	case errors.Is(err, drawingreview.ErrBusy):
		return "AI 現在很忙，請過幾分鐘再試"
	case errors.Is(err, drawingreview.ErrRejected):
		return "AI 無法讀這份檔案，請換成清楚的 JPG、PNG 或頁數少一點的 PDF 再試"
	default:
		return "AI 檢查失敗，請稍後再試"
	}
}

func (a *api) addDrawingReviewTodos(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.DrawingReviewTodosInput
	if !decodeJSON(w, r, &input) {
		return
	}
	review, err := a.store.AddDrawingReviewTodos(r.Context(), id, input)
	respond(w, http.StatusOK, review, err)
}
