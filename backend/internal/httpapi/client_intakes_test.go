package httpapi

import (
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) newIntake(label, note string) store.ClientIntake {
	tc.t.Helper()
	var intake store.ClientIntake
	tc.do(http.MethodPost, "/api/client-intakes", store.ClientIntakeCreateInput{Label: label, Note: note}, http.StatusCreated, &intake)
	return intake
}

func intakeAnswers(photoIDs ...int64) store.ClientIntakeInput {
	return store.ClientIntakeInput{
		ClientIntakeAnswers: store.ClientIntakeAnswers{
			ContactName: "王小姐", Phone: "0912345678", Address: "台北市大安區復興南路 1 號", AreaPing: 32.5,
			Budget: 1500000, HouseType: store.IntakeHouseResale, Spaces: "三房兩廳，主臥要更衣室", FinishBy: "2027-06",
		},
		PhotoIDs: photoIDs,
	}
}

func TestClientIntakeFlowFromLinkToCase(t *testing.T) {
	tc := newTestClient(t)
	tc.login()
	intake := tc.newIntake("王小姐", "朋友介紹")
	if intake.Status != store.IntakeWaiting || intake.Token == "" {
		t.Fatalf("new intake = %+v", intake)
	}
	client := tc.anonymous()
	var view clientIntakeView
	client.do(http.MethodGet, "/api/share/"+intake.Token, nil, http.StatusOK, &view)
	if view.Kind != store.ShareClientIntake || view.Intake.Label != "王小姐" || view.Intake.SubmittedAt != nil {
		t.Fatalf("view = %+v", view)
	}
	if body := tc.anonymous().rawGet("/api/share/" + intake.Token); strings.Contains(body, "朋友介紹") || strings.Contains(body, intake.Token) {
		t.Fatalf("client view leaks the designer note or token: %s", body)
	}

	var kept, dropped map[string]int64
	path := "/api/share/" + intake.Token + "/intake-photos"
	client.uploadPhotoTo(path, http.StatusCreated, &kept)
	client.uploadPhotoTo(path, http.StatusCreated, &dropped)
	client.do(http.MethodPut, "/api/share/"+intake.Token+"/intake", intakeAnswers(kept["id"]), http.StatusOK, &view)
	if view.Intake.SubmittedAt == nil || len(view.Intake.PhotoIDs) != 1 || view.Intake.Budget != 1500000 {
		t.Fatalf("submitted view = %+v", view.Intake)
	}
	client.fetchStatus(fmt.Sprintf("%s/%d", path, kept["id"]), http.StatusOK)
	client.fetchStatus(fmt.Sprintf("%s/%d", path, dropped["id"]), http.StatusNotFound)

	edited := intakeAnswers(kept["id"])
	edited.Phone = "0922000111"
	client.do(http.MethodPut, "/api/share/"+intake.Token+"/intake", edited, http.StatusOK, &view)

	var listed []store.ClientIntake
	tc.do(http.MethodGet, "/api/client-intakes", nil, http.StatusOK, &listed)
	if len(listed) != 1 || listed[0].Status != store.IntakeSubmitted || listed[0].Phone != "0922000111" || listed[0].Note != "朋友介紹" {
		t.Fatalf("listed = %+v", listed)
	}
	tc.fetchStatus(fmt.Sprintf("/api/client-intake-photos/%d", kept["id"]), http.StatusOK)
	client.fetchStatus(fmt.Sprintf("/api/client-intake-photos/%d", kept["id"]), http.StatusUnauthorized)

	var created store.Case
	tc.do(http.MethodPost, fmt.Sprintf("/api/client-intakes/%d/case", intake.ID),
		store.CaseInput{Name: "王小姐 大安區", ClientName: "王小姐", ClientPhone: "0922000111", AreaPing: 32.5}, http.StatusCreated, &created)
	tc.do(http.MethodPost, fmt.Sprintf("/api/client-intakes/%d/case", intake.ID), store.CaseInput{Name: "重複"}, http.StatusConflict, nil)
	var converted store.ClientIntake
	tc.do(http.MethodGet, fmt.Sprintf("/api/client-intakes/%d", intake.ID), nil, http.StatusOK, &converted)
	if converted.Status != store.IntakeConverted || converted.CaseID == nil || *converted.CaseID != created.ID {
		t.Fatalf("converted = %+v", converted)
	}

	client.do(http.MethodGet, "/api/share/"+intake.Token, nil, http.StatusOK, &view)
	if !view.Intake.Locked {
		t.Fatal("intake should be locked after the case is created")
	}
	client.do(http.MethodPut, "/api/share/"+intake.Token+"/intake", edited, http.StatusConflict, nil)
	client.uploadPhotoTo(path, http.StatusConflict, nil)
}

func TestClientIntakeCannotBecomeACaseBeforeItIsFilled(t *testing.T) {
	tc := newTestClient(t)
	tc.login()
	intake := tc.newIntake("", "")
	tc.do(http.MethodPost, fmt.Sprintf("/api/client-intakes/%d/case", intake.ID), store.CaseInput{Name: "林宅"}, http.StatusConflict, nil)
	tc.do(http.MethodPost, "/api/client-intakes/999999/case", store.CaseInput{Name: "林宅"}, http.StatusNotFound, nil)
}

func TestDisabledClientIntakeLinkStopsWorking(t *testing.T) {
	tc := newTestClient(t)
	tc.login()
	intake := tc.newIntake("陳先生", "")
	client := tc.anonymous()
	var disabled store.ClientIntake
	tc.do(http.MethodPost, fmt.Sprintf("/api/client-intakes/%d/disable", intake.ID), nil, http.StatusOK, &disabled)
	if disabled.Status != store.IntakeDisabled {
		t.Fatalf("status = %s", disabled.Status)
	}
	client.do(http.MethodGet, "/api/share/"+intake.Token, nil, http.StatusNotFound, nil)
	client.do(http.MethodPut, "/api/share/"+intake.Token+"/intake", intakeAnswers(), http.StatusNotFound, nil)
	client.uploadPhotoTo("/api/share/"+intake.Token+"/intake-photos", http.StatusNotFound, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/client-intakes/%d/enable", intake.ID), nil, http.StatusOK, nil)
	client.do(http.MethodPut, "/api/share/"+intake.Token+"/intake", intakeAnswers(), http.StatusOK, nil)
}

func TestClientIntakeValidatesAnswers(t *testing.T) {
	tc := newTestClient(t)
	tc.login()
	intake := tc.newIntake("", "")
	client := tc.anonymous()
	submit := "/api/share/" + intake.Token + "/intake"
	cases := map[string]func(*store.ClientIntakeInput){
		"no name":        func(input *store.ClientIntakeInput) { input.ContactName = " " },
		"house type":     func(input *store.ClientIntakeInput) { input.HouseType = "castle" },
		"finish month":   func(input *store.ClientIntakeInput) { input.FinishBy = "2027-13" },
		"negative area":  func(input *store.ClientIntakeInput) { input.AreaPing = -1 },
		"budget":         func(input *store.ClientIntakeInput) { input.Budget = -5 },
		"foreign photo":  func(input *store.ClientIntakeInput) { input.PhotoIDs = []int64{424242} },
		"too many photo": func(input *store.ClientIntakeInput) { input.PhotoIDs = make([]int64, store.MaxIntakePhotos+1) },
	}
	for name, mutate := range cases {
		t.Run(name, func(t *testing.T) {
			input := intakeAnswers()
			mutate(&input)
			client.do(http.MethodPut, submit, input, http.StatusBadRequest, nil)
		})
	}
	other := tc.newIntake("", "")
	var foreign map[string]int64
	client.uploadPhotoTo("/api/share/"+other.Token+"/intake-photos", http.StatusCreated, &foreign)
	client.do(http.MethodPut, submit, intakeAnswers(foreign["id"]), http.StatusBadRequest, nil)
	client.fetchStatus(fmt.Sprintf("/api/share/%s/intake-photos/%d", intake.Token, foreign["id"]), http.StatusNotFound)
	tc.do(http.MethodPost, "/api/client-intakes", store.ClientIntakeCreateInput{Label: strings.Repeat("名", 41)}, http.StatusBadRequest, nil)
	tc.anonymous().do(http.MethodPost, "/api/client-intakes", store.ClientIntakeCreateInput{}, http.StatusUnauthorized, nil)
}

func TestClientIntakePhotoUploadsAreCapped(t *testing.T) {
	tc := newTestClient(t)
	tc.login()
	intake := tc.newIntake("", "")
	client := tc.anonymous()
	path := "/api/share/" + intake.Token + "/intake-photos"
	for range 30 {
		client.uploadPhotoTo(path, http.StatusCreated, nil)
	}
	*tc.clock = tc.clock.Add(time.Hour)
	client.uploadPhotoTo(path, http.StatusConflict, nil)
}

func (tc *testClient) fetchStatus(path string, want int) {
	tc.t.Helper()
	response, err := tc.client.Get(tc.server.URL + path)
	if err != nil {
		tc.t.Fatal(err)
	}
	_ = response.Body.Close()
	if response.StatusCode != want {
		tc.t.Fatalf("GET %s: status %d, want %d", path, response.StatusCode, want)
	}
}
