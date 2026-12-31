package httpapi

import (
	"context"
	"crypto/sha256"
	"crypto/subtle"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strings"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/linechat"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

const (
	maxLineImportBytes = 10 << 20
	jobTokenHeader     = "X-Job-Token"
	jobLookbackDays    = 7
	jobMaxDigests      = 40

	digestFailureTimeout = 5 * time.Second
)

var taipei = time.FixedZone("Asia/Taipei", 8*60*60)

type lineImportRequest struct {
	ChatName string `json:"chatName"`
	Text     string `json:"text"`
}

type dailyDigestResponse struct {
	From      string            `json:"from"`
	To        string            `json:"to"`
	Generated int               `json:"generated"`
	Failed    int               `json:"failed"`
	Errors    []string          `json:"errors"`
	Backup    *autoBackupResult `json:"backup"`
}

func (a *api) registerLineChat(mux *http.ServeMux) {
	routes := map[string]http.HandlerFunc{
		"POST /api/cases/{id}/line-imports":             a.importLine,
		"GET /api/cases/{id}/line-days":                 a.listLineDays,
		"GET /api/cases/{id}/line-days/{date}/messages": a.listLineMessages,
		"POST /api/cases/{id}/line-days/{date}/digest":  a.generateDigest,
		"POST /api/line-digests/{id}/site-log":          a.saveDigestSiteLog,
	}
	for pattern, handler := range routes {
		mux.HandleFunc(pattern, a.requireDesigner(handler))
	}
	mux.HandleFunc("POST /api/jobs/daily-digest", a.dailyDigest)
}

func (a *api) importLine(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	if r.ContentLength > maxLineImportBytes {
		writeError(w, http.StatusBadRequest, "too_large", "聊天記錄超過 10 MB，請分段匯出或只貼需要的日期")
		return
	}
	var request lineImportRequest
	if !decodeJSONLimit(w, r, &request, maxLineImportBytes) {
		return
	}
	if strings.ContainsRune(request.Text+request.ChatName, 0) {
		writeError(w, http.StatusBadRequest, "encoding", "這份檔案的文字編碼讀不懂，請用 LINE「傳送聊天記錄」匯出的 .txt 再試一次")
		return
	}
	chat, err := linechat.Parse(request.Text)
	if err != nil {
		writeError(w, http.StatusBadRequest, "no_messages", "看不懂這份內容。請在 LINE 聊天室選「傳送聊天記錄」匯出 .txt，或複製包含日期那一行的對話再貼上")
		return
	}
	if name := strings.TrimSpace(request.ChatName); name != "" {
		chat.Name = name
	}
	result, err := a.store.ImportLineMessages(r.Context(), id, chat)
	respond(w, http.StatusOK, result, err)
}

func (a *api) listLineDays(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	days, err := a.store.ListLineDays(r.Context(), id)
	respond(w, http.StatusOK, days, err)
}

func (a *api) listLineMessages(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	messages, err := a.store.LineMessagesOn(r.Context(), id, r.PathValue("date"))
	respond(w, http.StatusOK, messages, err)
}

func (a *api) generateDigest(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	digest, err := a.summarizeDay(r.Context(), id, r.PathValue("date"))
	var summaryErr summaryError
	if errors.As(err, &summaryErr) {
		slog.Error("summarize line day", "case", id, "error", err)
		writeError(w, http.StatusBadGateway, "summary_failed", "AI 整理失敗，請稍後再試")
		return
	}
	respond(w, http.StatusOK, digest, err)
}

func (a *api) saveDigestSiteLog(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.SiteLogInput
	if !decodeJSON(w, r, &input) {
		return
	}
	log, err := a.store.SaveDigestAsSiteLog(r.Context(), id, input)
	respond(w, http.StatusCreated, log, err)
}

type summaryError struct {
	err error
}

func (e summaryError) Error() string {
	return e.err.Error()
}

func (e summaryError) Unwrap() error {
	return e.err
}

func (a *api) summarizeDay(ctx context.Context, caseID int64, date string) (store.LineDigest, error) {
	request, err := a.store.LineDayRequest(ctx, caseID, date)
	if err != nil {
		return store.LineDigest{}, err
	}
	content, err := a.summarizer.Summarize(ctx, request)
	if err != nil {
		a.recordDigestFailure(ctx, caseID, date)
		return store.LineDigest{}, summaryError{err: err}
	}
	return a.store.SaveLineDigest(ctx, caseID, date, a.summarizer.Source(), len(request.Messages), content)
}

func (a *api) recordDigestFailure(ctx context.Context, caseID int64, date string) {
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), digestFailureTimeout)
	defer cancel()
	if err := a.store.RecordLineDigestFailure(ctx, caseID, date); err != nil {
		slog.Error("record digest failure", "case", caseID, "date", date, "error", err)
	}
}

func (a *api) dailyDigest(w http.ResponseWriter, r *http.Request) {
	if !a.validJobToken(r.Header.Get(jobTokenHeader)) {
		writeError(w, http.StatusUnauthorized, "unauthenticated", "invalid job token")
		return
	}
	yesterday := a.store.Now().In(taipei).AddDate(0, 0, -1)
	response := dailyDigestResponse{
		From:   yesterday.AddDate(0, 0, 1-jobLookbackDays).Format(time.DateOnly),
		To:     yesterday.Format(time.DateOnly),
		Errors: []string{},
	}
	if backup, err := a.runAutoBackup(r.Context()); err != nil {
		response.Errors = append(response.Errors, fmt.Sprintf("backup: %v", err))
	} else {
		response.Backup = &backup
	}
	days, err := a.store.PendingDigestDays(r.Context(), response.From, response.To)
	if err != nil {
		writeStoreError(w, err)
		return
	}
	if len(days) > jobMaxDigests {
		days = days[len(days)-jobMaxDigests:]
	}
	for _, day := range days {
		if _, err := a.summarizeDay(r.Context(), day.CaseID, day.Date); err != nil {
			slog.Error("daily digest", "case", day.CaseID, "date", day.Date, "error", err)
			response.Failed++
			response.Errors = append(response.Errors, fmt.Sprintf("case %d %s: %v", day.CaseID, day.Date, err))
			continue
		}
		response.Generated++
	}
	slog.Info("daily digest finished", "from", response.From, "to", response.To, "generated", response.Generated, "failed", response.Failed)
	writeJSON(w, http.StatusOK, response)
}

func (a *api) validJobToken(given string) bool {
	if a.jobToken == "" || given == "" {
		return false
	}
	givenHash := sha256.Sum256([]byte(given))
	expectedHash := sha256.Sum256([]byte(a.jobToken))
	return subtle.ConstantTimeCompare(givenHash[:], expectedHash[:]) == 1
}
