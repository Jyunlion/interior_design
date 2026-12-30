package httpapi

import (
	"archive/zip"
	"bytes"
	"fmt"
	"io"
	"net/http"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func uploadedPhotoID(tc *testClient, path string) int64 {
	tc.t.Helper()
	var uploaded struct {
		ID int64 `json:"id"`
	}
	tc.uploadPhotoTo(path, http.StatusCreated, &uploaded)
	return uploaded.ID
}

func TestTransferScreenshotStaysWithDesignerAndPaymentLink(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	*tc.clock = time.Date(2026, 12, 10, 2, 0, 0, 0, time.UTC)
	caseID, milestones := tc.requestedMilestoneFor("陳先生", 30000, 20000)
	client := tc.anonymous()
	paymentPath := "/api/share/" + milestones[0].ShareToken
	var progress shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &progress)

	client.uploadPhotoTo("/api/share/"+progress.Token+"/transfer-photos", http.StatusBadRequest, nil)
	photoID := uploadedPhotoID(client, paymentPath+"/transfer-photos")
	client.do(http.MethodGet, fmt.Sprintf("%s/photos/%d", paymentPath, photoID), nil, http.StatusOK, nil)
	client.do(http.MethodGet, fmt.Sprintf("/api/share/%s/photos/%d", progress.Token, photoID), nil, http.StatusNotFound, nil)
	client.do(http.MethodPost, "/api/share/"+progress.Token+"/requests",
		store.ClientRequestInput{Description: "想加插座", Name: "陳先生", PhotoIDs: []int64{photoID}}, http.StatusBadRequest, nil)

	input := transferInput(30000, "2026-12-10", "")
	input.PhotoIDs = []int64{photoID, photoID}
	client.do(http.MethodPost, paymentPath+"/transfer", input, http.StatusBadRequest, nil)
	progressPhoto := uploadedPhotoID(client, "/api/share/"+progress.Token+"/photos")
	input.PhotoIDs = []int64{progressPhoto}
	client.do(http.MethodPost, paymentPath+"/transfer", input, http.StatusBadRequest, nil)
	otherMilestone := tc.requestPayment(milestones[1].ID)
	otherPhoto := uploadedPhotoID(client, "/api/share/"+otherMilestone.ShareToken+"/transfer-photos")
	input.PhotoIDs = []int64{otherPhoto}
	client.do(http.MethodPost, paymentPath+"/transfer", input, http.StatusBadRequest, nil)

	input.PhotoIDs = []int64{photoID}
	var view shareView
	client.do(http.MethodPost, paymentPath+"/transfer", input, http.StatusCreated, &view)
	report := view.Payment.TransferReports[0]
	if report.PhotoID == nil || *report.PhotoID != photoID {
		t.Fatalf("report = %+v", report)
	}
	client.do(http.MethodPost, paymentPath+"/transfer", transferInput(1000, "2026-12-10", ""), http.StatusCreated, nil)
	again := transferInput(1000, "2026-12-10", "")
	again.PhotoIDs = []int64{photoID}
	client.do(http.MethodPost, paymentPath+"/transfer", again, http.StatusBadRequest, nil)

	var listed struct {
		Milestones []store.PaymentMilestone `json:"milestones"`
	}
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/payments", caseID), nil, http.StatusOK, &listed)
	if got := listed.Milestones[0].TransferReports[0].PhotoID; got == nil || *got != photoID {
		t.Fatalf("designer report photo = %v", got)
	}
	tc.do(http.MethodGet, fmt.Sprintf("/api/photos/%d", photoID), nil, http.StatusOK, nil)
	tc.anonymous().do(http.MethodGet, fmt.Sprintf("/api/photos/%d", photoID), nil, http.StatusUnauthorized, nil)
	if names := archiveEntries(t, tc, caseID); len(names) != 0 {
		t.Fatalf("photo archive = %v", names)
	}

	tc.recordPayment(milestones[0].ID, 30000, "2026-12-10", "")
	tc.recordPayment(milestones[1].ID, 20000, "2026-12-10", "")
	client.uploadPhotoTo(paymentPath+"/transfer-photos", http.StatusConflict, nil)
}

func archiveEntries(t *testing.T, tc *testClient, caseID int64) []string {
	t.Helper()
	response, err := tc.client.Get(fmt.Sprintf("%s/api/cases/%d/photos.zip", tc.server.URL, caseID))
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = response.Body.Close() }()
	body, err := io.ReadAll(response.Body)
	if err != nil {
		t.Fatal(err)
	}
	archive, err := zip.NewReader(bytes.NewReader(body), int64(len(body)))
	if err != nil {
		t.Fatal(err)
	}
	names := []string{}
	for _, file := range archive.File {
		names = append(names, file.Name)
	}
	return names
}

func TestDismissedReportNoticeOnProgressLink(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	*tc.clock = time.Date(2026, 12, 1, 2, 0, 0, 0, time.UTC)
	caseID, milestones := tc.requestedMilestoneFor("周小姐", 30000)
	client := tc.anonymous()
	var view shareView
	client.do(http.MethodPost, "/api/share/"+milestones[0].ShareToken+"/transfer", transferInput(30000, "2026-12-01", ""), http.StatusCreated, &view)
	tc.do(http.MethodPost, fmt.Sprintf("/api/transfer-reports/%d/dismiss", view.Payment.TransferReports[0].ID),
		store.TransferReportDismissInput{Reason: "金額不符"}, http.StatusOK, nil)

	var progress shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &progress)
	view = shareView{}
	client.do(http.MethodGet, "/api/share/"+progress.Token, nil, http.StatusOK, &view)
	todo := view.Progress.Todos[0]
	if todo.DismissedReport == nil || todo.DismissedReport.Reason != "金額不符" || todo.DismissedReport.Amount != 30000 || todo.TransferReported {
		t.Fatalf("todo = %+v", todo)
	}
	line := view.Progress.Money.Construction.Lines[0]
	if line.DismissedReport == nil || line.DismissedReport.Reason != "金額不符" {
		t.Fatalf("money line = %+v", line)
	}
	var todos []clientTodo
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/client-todos", caseID), nil, http.StatusOK, &todos)
	if todos[0].DismissedReport == nil {
		t.Fatalf("designer client todos = %+v", todos)
	}

	*tc.clock = time.Date(2026, 12, 16, 2, 0, 0, 0, time.UTC)
	view = shareView{}
	client.do(http.MethodGet, "/api/share/"+progress.Token, nil, http.StatusOK, &view)
	if view.Progress.Todos[0].DismissedReport != nil || view.Progress.Money.Construction.Lines[0].DismissedReport != nil {
		t.Fatalf("notice after %d days = %+v", store.DismissNoticeDays, view.Progress.Todos[0])
	}
}
