package httpapi

import (
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type defectReportFixture struct {
	tc     *testClient
	client *testClient
	caseID int64
	token  string
}

func (tc *testClient) acceptanceToken(caseID int64) string {
	tc.t.Helper()
	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/acceptance-link", caseID), nil, http.StatusOK, &link)
	return link.Token
}

func newDefectReportFixture(t *testing.T) defectReportFixture {
	t.Helper()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("自己圈要修的")
	return defectReportFixture{tc: tc, client: tc.anonymous(), caseID: caseID, token: tc.acceptanceToken(caseID)}
}

func (f defectReportFixture) share(path string) string {
	return "/api/share/" + f.token + path
}

func (f defectReportFixture) report(input store.DefectReportInput, wantStatus int) shareAcceptance {
	f.tc.t.Helper()
	if input.Name == "" {
		input.Name = "王先生"
	}
	var view shareView
	f.client.do(http.MethodPost, f.share("/defect-reports"), input, wantStatus, &view)
	if view.Acceptance == nil {
		return shareAcceptance{}
	}
	return *view.Acceptance
}

func (f defectReportFixture) clientView() shareAcceptance {
	f.tc.t.Helper()
	var view shareView
	f.client.do(http.MethodGet, f.share(""), nil, http.StatusOK, &view)
	return *view.Acceptance
}

func (f defectReportFixture) sign(wantStatus int) {
	f.tc.t.Helper()
	signature, _ := signaturePNG(f.tc.t)
	f.client.do(http.MethodPost, f.share("/confirm"), map[string]string{"name": "王先生", "signature": signature}, wantStatus, nil)
}

func (tc *testClient) defectReports(caseID int64) []store.DefectReport {
	tc.t.Helper()
	var reports []store.DefectReport
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/defect-reports", caseID), nil, http.StatusOK, &reports)
	return reports
}

func (tc *testClient) declineReports(caseID int64, reply string) {
	tc.t.Helper()
	for _, report := range tc.defectReports(caseID) {
		if report.Status == store.DefectReportOpen {
			tc.do(http.MethodPost, fmt.Sprintf("/api/defect-reports/%d/decline", report.ID), store.DefectDeclineInput{Reply: reply}, http.StatusNoContent, nil)
		}
	}
}

func (f defectReportFixture) accept(wantStatus int, items ...store.DefectAcceptInput) {
	f.tc.t.Helper()
	f.tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/defect-reports/accept", f.caseID), store.DefectAcceptancesInput{Items: items}, wantStatus, nil)
}

func (f defectReportFixture) punchItems() []store.PunchItem {
	f.tc.t.Helper()
	var items []store.PunchItem
	f.tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/punch-items", f.caseID), nil, http.StatusOK, &items)
	return items
}

func TestClientReportBecomesAnOrdinaryDefect(t *testing.T) {
	t.Parallel()
	f := newDefectReportFixture(t)
	f.tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d/measurements", f.caseID), measurementsRequest{Items: []store.MeasurementInput{{Name: "主臥", LengthCm: 400, WidthCm: 300}, {Name: "客浴", LengthCm: 200, WidthCm: 150}}}, http.StatusOK, nil)
	if view := f.clientView(); !view.CanReport || !slices.Equal(view.Rooms, []string{"主臥", "客浴"}) || len(view.Reports) != 0 {
		t.Fatalf("before any report: %+v", view)
	}
	photo := uploadedPhotoID(f.client, f.share("/photos"))
	photoPath := f.share(fmt.Sprintf("/photos/%d", photo))
	f.client.do(http.MethodGet, photoPath, nil, http.StatusOK, nil)
	mark := &store.PunchMark{PhotoID: photo, X: 0.25, Y: 0.75}
	view := f.report(store.DefectReportInput{Key: "one", Location: "客浴", Description: "磁磚缺角", PhotoIDs: []int64{photo}, Mark: mark}, http.StatusCreated)
	if len(view.Reports) != 1 || view.Reports[0].Status != store.DefectReportOpen || *view.Reports[0].Mark != *mark || view.Reports[0].PhotoIDs[0] != photo || len(view.Items) != 0 {
		t.Fatalf("what the client sees after reporting: %+v", view)
	}
	if again := f.report(store.DefectReportInput{Key: "one", Location: "客浴", Description: "磁磚缺角", PhotoIDs: []int64{photo}, Mark: mark}, http.StatusCreated); len(again.Reports) != 1 {
		t.Fatalf("sending the same report twice keeps %d", len(again.Reports))
	}
	f.report(store.DefectReportInput{Key: "two", Location: "主臥", Description: "門關不緊"}, http.StatusCreated)
	if summary := f.tc.listedCases()[f.caseID]; summary.OpenDefectReports != 2 || summary.OpenPunchItems != 0 || summary.WaitingSince["defectReports"] == "" {
		t.Fatalf("home summary: %+v", summary)
	}
	if activity := f.tc.read("/api/activity"); !strings.Contains(activity, "要修的地方 2 處") || !strings.Contains(activity, "客浴 磁磚缺角；主臥 門關不緊") {
		t.Fatalf("activity: %s", activity)
	}
	reports := f.tc.defectReports(f.caseID)
	f.accept(http.StatusOK,
		store.DefectAcceptInput{ID: reports[0].ID, Location: "客浴", Description: "壁磚左下缺角", Trade: "泥作"},
		store.DefectAcceptInput{ID: reports[1].ID, Location: "主臥", Description: "門關不緊", Trade: "木作"})
	items := f.punchItems()
	if len(items) != 2 || items[0].Description != "壁磚左下缺角" || items[0].Trade != "泥作" || items[0].Mark == nil || *items[0].Mark != *mark || !slices.Equal(items[0].PhotoIDs, []int64{photo}) || !items[0].FromClient {
		t.Fatalf("accepted defects: %+v", items)
	}
	f.accept(http.StatusConflict, store.DefectAcceptInput{ID: reports[0].ID, Description: "再收一次"})
	if view = f.clientView(); len(view.Reports) != 0 || len(view.Items) != 2 || !view.Items[0].FromClient {
		t.Fatalf("the client now sees ordinary defects: %+v", view)
	}
	f.client.do(http.MethodGet, photoPath, nil, http.StatusOK, nil)

	crew := f.tc.dispatchPunch(f.caseID, "泥作").Token
	if body := f.tc.read("/api/share/" + crew); strings.Contains(body, "fromClient") || strings.Contains(body, "王先生") || !strings.Contains(body, "壁磚左下缺角") {
		t.Fatalf("the crew sees where the defect came from, or misses it: %s", body)
	}
	f.client.do(http.MethodGet, fmt.Sprintf("/api/share/%s/photos/%d", crew, photo), nil, http.StatusOK, nil)

	f.tc.do(http.MethodDelete, fmt.Sprintf("/api/punch-items/%d", items[0].ID), nil, http.StatusNoContent, nil)
	if reports = f.tc.defectReports(f.caseID); reports[0].Status != store.DefectReportOpen || reports[0].PunchItemID != nil || len(reports[0].PhotoIDs) != 1 {
		t.Fatalf("a deleted defect hands the report back: %+v", reports[0])
	}
}

func TestAcceptanceWaitsForEveryReportToBeAnswered(t *testing.T) {
	t.Parallel()
	f := newDefectReportFixture(t)
	f.report(store.DefectReportInput{Location: "玄關", Description: "地板有刮痕"}, http.StatusCreated)
	f.sign(http.StatusConflict)
	f.tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/acceptance-reminded", f.caseID), nil, http.StatusConflict, nil)
	waits := func() bool {
		return f.tc.listedCases()[f.caseID].ClientTodos > 0
	}
	if waits() {
		t.Fatal("the acceptance waits for the designer, not for the client")
	}
	report := f.tc.defectReports(f.caseID)[0]
	decline := fmt.Sprintf("/api/defect-reports/%d/decline", report.ID)
	f.tc.do(http.MethodPost, decline, store.DefectDeclineInput{Reply: " "}, http.StatusBadRequest, nil)
	f.client.do(http.MethodPost, decline, store.DefectDeclineInput{Reply: "不收"}, http.StatusUnauthorized, nil)
	f.tc.do(http.MethodPost, decline, store.DefectDeclineInput{Reply: "這是木紋，不是刮痕"}, http.StatusNoContent, nil)
	if view := f.clientView(); len(view.Reports) != 1 || view.Reports[0].Reply != "這是木紋，不是刮痕" || view.Reports[0].Status != store.DefectReportDeclined {
		t.Fatalf("the client reads the reason: %+v", view.Reports)
	}
	if !waits() {
		t.Fatal("once answered, the acceptance waits for the client")
	}
	f.tc.do(http.MethodPost, fmt.Sprintf("/api/defect-reports/%d/reopen", report.ID), nil, http.StatusNoContent, nil)
	f.sign(http.StatusConflict)
	f.client.do(http.MethodPost, f.share(fmt.Sprintf("/defect-reports/%d/withdraw", report.ID)), nil, http.StatusOK, nil)
	f.sign(http.StatusOK)

	f.report(store.DefectReportInput{Description: "簽完才看到"}, http.StatusConflict)
	f.client.uploadPhotoTo(f.share("/photos"), http.StatusBadRequest, nil)
	if view := f.clientView(); view.CanReport || view.Rooms != nil {
		t.Fatalf("the form is gone after signing: %+v", view)
	}
}

func TestDefectReportLimits(t *testing.T) {
	t.Parallel()
	f := newDefectReportFixture(t)
	own := f.tc.uploadPhoto(f.caseID)
	f.client.do(http.MethodGet, f.share(fmt.Sprintf("/photos/%d", own.ID)), nil, http.StatusNotFound, nil)
	f.report(store.DefectReportInput{Description: "拿設計師的照片", PhotoIDs: []int64{own.ID}}, http.StatusBadRequest)
	f.report(store.DefectReportInput{Description: "太多照片", PhotoIDs: []int64{1, 2, 3, 4, 5, 6}}, http.StatusBadRequest)
	f.report(store.DefectReportInput{Description: " "}, http.StatusBadRequest)
	photo := uploadedPhotoID(f.client, f.share("/photos"))
	f.report(store.DefectReportInput{Description: "圈在照片外", PhotoIDs: []int64{photo}, Mark: &store.PunchMark{PhotoID: photo, X: 2}}, http.StatusBadRequest)
	f.report(store.DefectReportInput{Description: "第一處", PhotoIDs: []int64{photo}}, http.StatusCreated)
	f.report(store.DefectReportInput{Description: "同一張照片", PhotoIDs: []int64{photo}}, http.StatusBadRequest)

	progress := f.tc.progressToken(f.caseID)
	f.client.do(http.MethodPost, "/api/share/"+progress+"/defect-reports", store.DefectReportInput{Name: "王先生", Description: "走錯連結"}, http.StatusBadRequest, nil)
	f.client.do(http.MethodPost, "/api/share/"+progress+"/requests", store.ClientRequestInput{Name: "王先生", Description: "拿同一張", PhotoIDs: []int64{photo}}, http.StatusBadRequest, nil)

	other := f.tc.newCase("別的案件")
	report := f.tc.defectReports(f.caseID)[0]
	f.tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/defect-reports/accept", other), store.DefectAcceptancesInput{Items: []store.DefectAcceptInput{{ID: report.ID, Description: "別案"}}}, http.StatusNotFound, nil)

	for index := range 19 {
		f.report(store.DefectReportInput{Description: fmt.Sprintf("第 %d 處", index+2)}, http.StatusCreated)
	}
	f.report(store.DefectReportInput{Description: "第 21 處"}, http.StatusConflict)
}
