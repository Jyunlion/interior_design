package httpapi

import (
	"fmt"
	"io"
	"net/http"
	"strconv"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) requestDrawingApproval(documentID int64, wantStatus int) string {
	tc.t.Helper()
	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/documents/%d/approval", documentID), nil, wantStatus, &link)
	return link.Token
}

func (tc *testClient) caseDocument(caseID, documentID int64) store.CaseDocument {
	tc.t.Helper()
	var documents []store.CaseDocument
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/documents", caseID), nil, http.StatusOK, &documents)
	for _, document := range documents {
		if document.ID == documentID {
			return document
		}
	}
	tc.t.Fatalf("document %d not listed", documentID)
	return store.CaseDocument{}
}

func (tc *testClient) drawingTodos(caseID int64) []designerClientTodo {
	tc.t.Helper()
	var todos []designerClientTodo
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/client-todos", caseID), nil, http.StatusOK, &todos)
	var drawings []designerClientTodo
	for _, todo := range todos {
		if todo.Kind == todoDrawing {
			drawings = append(drawings, todo)
		}
	}
	return drawings
}

func (tc *testClient) progressView(caseID int64) shareView {
	tc.t.Helper()
	var progress shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &progress)
	var view shareView
	tc.anonymous().do(http.MethodGet, "/api/share/"+progress.Token, nil, http.StatusOK, &view)
	return view
}

func TestDrawingApprovalSignLocksVersionAndShowsInTodos(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	tc.anonymous().do(http.MethodPost, "/api/documents/1/approval", nil, http.StatusUnauthorized, nil)
	tc.requestDrawingApproval(999999, http.StatusNotFound)
	caseID := tc.newCase("簽圖案")
	plan := tc.uploadDocument(caseID, map[string]string{"title": "平面配置圖", "category": "drawing", "clientVisible": "false"}, "application/pdf", "%PDF-1.4 v1", http.StatusCreated)
	if plan.Approval != nil {
		t.Fatalf("new upload already has an approval: %+v", plan.Approval)
	}

	token := tc.requestDrawingApproval(plan.ID, http.StatusOK)
	if again := tc.requestDrawingApproval(plan.ID, http.StatusOK); again != token || token == "" {
		t.Fatalf("second request made another link: %q vs %q", again, token)
	}
	listed := tc.caseDocument(caseID, plan.ID)
	if listed.Approval == nil || listed.Approval.ConfirmedAt != nil || listed.Approval.ShareToken != token {
		t.Fatalf("listed approval = %+v", listed.Approval)
	}
	todos := tc.drawingTodos(caseID)
	if len(todos) != 1 || todos[0].Token != token || todos[0].Title != "平面配置圖 第 1 版" || todos[0].TargetID != plan.ID {
		t.Fatalf("designer todos = %+v", todos)
	}
	if kinds := progressTodoKinds(tc.progressView(caseID)); len(kinds) != 1 || kinds[0] != "drawing:平面配置圖 第 1 版" {
		t.Fatalf("progress todos = %v", kinds)
	}

	client := tc.anonymous()
	var view shareView
	client.do(http.MethodGet, "/api/share/"+token, nil, http.StatusOK, &view)
	if view.DrawingApproval == nil || view.DrawingApproval.Superseded || view.DrawingApproval.Document.Title != "平面配置圖" || view.DrawingApproval.Document.Approval == nil {
		t.Fatalf("share view = %+v", view.DrawingApproval)
	}
	file := client.raw(http.MethodGet, "/api/share/"+token+"/document")
	if file.StatusCode != http.StatusOK || string(file.Body) != "%PDF-1.4 v1" {
		t.Fatalf("document file = %d %q", file.StatusCode, file.Body)
	}
	client.do(http.MethodPost, "/api/share/"+token+"/confirm", map[string]string{"name": "王小明"}, http.StatusBadRequest, nil)
	signature, png := signaturePNG(t)
	client.do(http.MethodPost, "/api/share/"+token+"/confirm", map[string]string{"name": "王小明", "signature": signature}, http.StatusOK, &view)
	approval := view.DrawingApproval.Document.Approval
	if approval.ConfirmedAt == nil || approval.ConfirmedBy != "王小明" || !approval.Signed {
		t.Fatalf("confirmed approval = %+v", approval)
	}
	client.do(http.MethodPost, "/api/share/"+token+"/confirm", map[string]string{"name": "王小明", "signature": signature}, http.StatusConflict, nil)
	if image := client.raw(http.MethodGet, "/api/share/"+token+"/signature"); image.StatusCode != http.StatusOK || string(image.Body) != string(png) {
		t.Fatalf("signature = %d", image.StatusCode)
	}
	if len(tc.drawingTodos(caseID)) != 0 {
		t.Fatal("confirmed drawing still waits on the client")
	}
	tc.do(http.MethodDelete, fmt.Sprintf("/api/documents/%d", plan.ID), nil, http.StatusConflict, nil)

	var export caseExport
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/export", caseID), nil, http.StatusOK, &export)
	if len(export.Documents) != 1 || export.Documents[0].Approval == nil || export.Documents[0].Approval.ConfirmedBy != "王小明" {
		t.Fatalf("export documents = %+v", export.Documents)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", caseID), nil, http.StatusOK, nil)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/cases/%d", caseID), nil, http.StatusNoContent, nil)
}

func TestDrawingApprovalStaysOnOldVersionWhenNewOneIsUploaded(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("改圖案")
	first := tc.uploadDocument(caseID, map[string]string{"title": "水電圖", "category": "drawing"}, "application/pdf", "%PDF-1.4 v1", http.StatusCreated)
	confirmedToken := tc.requestDrawingApproval(first.ID, http.StatusOK)
	signature, _ := signaturePNG(t)
	tc.anonymous().do(http.MethodPost, "/api/share/"+confirmedToken+"/confirm", map[string]string{"name": "王小明", "signature": signature}, http.StatusOK, nil)

	second := tc.uploadDocument(caseID, map[string]string{"groupId": strconv.FormatInt(first.GroupID, 10)}, "application/pdf", "%PDF-1.4 v2", http.StatusCreated)
	if second.Approval != nil || tc.caseDocument(caseID, first.ID).Approval.ConfirmedBy != "王小明" {
		t.Fatal("confirmation must stay on the old version only")
	}
	var view shareView
	tc.anonymous().do(http.MethodGet, "/api/share/"+confirmedToken, nil, http.StatusOK, &view)
	if !view.DrawingApproval.Superseded || view.DrawingApproval.LatestVersion != 2 || view.DrawingApproval.Document.Approval.ConfirmedAt == nil {
		t.Fatalf("old confirmed link = %+v", view.DrawingApproval)
	}
	file := tc.anonymous().raw(http.MethodGet, "/api/share/"+confirmedToken+"/document")
	if string(file.Body) != "%PDF-1.4 v1" {
		t.Fatalf("old link must keep serving the confirmed version, got %q", file.Body)
	}

	pendingToken := tc.requestDrawingApproval(second.ID, http.StatusOK)
	tc.requestDrawingApproval(first.ID, http.StatusOK)
	third := tc.uploadDocument(caseID, map[string]string{"groupId": strconv.FormatInt(first.GroupID, 10)}, "application/pdf", "%PDF-1.4 v3", http.StatusCreated)
	tc.do(http.MethodPost, fmt.Sprintf("/api/documents/%d/approval/reminded", second.ID), nil, http.StatusConflict, nil)
	if len(tc.drawingTodos(caseID)) != 0 {
		t.Fatal("an outdated pending version must leave the todo list")
	}
	tc.anonymous().do(http.MethodPost, "/api/share/"+pendingToken+"/confirm", map[string]string{"name": "王小明", "signature": signature}, http.StatusConflict, nil)
	tc.requestDrawingApproval(second.ID, http.StatusOK)

	tc.requestDrawingApproval(third.ID, http.StatusOK)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/documents/%d", third.ID), nil, http.StatusNoContent, nil)
	if todos := tc.drawingTodos(caseID); len(todos) != 1 || todos[0].TargetID != second.ID {
		t.Fatalf("after deleting v3 the pending v2 waits again: %+v", todos)
	}
}

func TestDrawingApprovalReminderAfterThreeDays(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("提醒簽圖")
	plan := tc.uploadDocument(caseID, map[string]string{"title": "立面圖", "category": "drawing"}, "application/pdf", "%PDF-1.4 elevation", http.StatusCreated)
	tc.do(http.MethodPost, fmt.Sprintf("/api/documents/%d/approval/reminded", plan.ID), nil, http.StatusConflict, nil)
	token := tc.requestDrawingApproval(plan.ID, http.StatusOK)
	if due := tc.listedCases()[caseID].ClientRemindsDue; due != 0 {
		t.Fatalf("reminds due right after sending = %d", due)
	}
	tc.anonymous().do(http.MethodGet, "/api/share/"+token, nil, http.StatusOK, nil)
	tc.laterDays(3)
	if due := tc.listedCases()[caseID].ClientRemindsDue; due != 1 {
		t.Fatalf("reminds due after 3 days = %d", due)
	}
	todos := tc.drawingTodos(caseID)
	if len(todos) != 1 || todos[0].OpenedAt == nil || todos[0].WaitingDays != 3 {
		t.Fatalf("todo = %+v", todos)
	}
	var reminded store.CaseDocument
	tc.do(http.MethodPost, fmt.Sprintf("/api/documents/%d/approval/reminded", plan.ID), nil, http.StatusOK, &reminded)
	if reminded.Approval.RemindCount != 1 || reminded.Approval.LastRemindedAt == nil {
		t.Fatalf("reminded = %+v", reminded.Approval)
	}
	if due := tc.listedCases()[caseID].ClientRemindsDue; due != 0 {
		t.Fatalf("reminds due after reminding = %d", due)
	}
	var view shareView
	tc.anonymous().do(http.MethodGet, "/api/share/"+token, nil, http.StatusOK, &view)
	if view.DrawingApproval.Document.Approval.RemindCount != 0 || view.DrawingApproval.Document.Approval.ShareToken != "" {
		t.Fatal("client view must not show reminder data")
	}
}

type rawResponse struct {
	StatusCode int
	Header     http.Header
	Body       []byte
}

func (tc *testClient) raw(method, path string) rawResponse {
	tc.t.Helper()
	request, err := http.NewRequest(method, tc.server.URL+path, nil)
	if err != nil {
		tc.t.Fatal(err)
	}
	response, err := tc.client.Do(request)
	if err != nil {
		tc.t.Fatal(err)
	}
	defer func() { _ = response.Body.Close() }()
	body, _ := io.ReadAll(response.Body)
	return rawResponse{StatusCode: response.StatusCode, Header: response.Header, Body: body}
}
