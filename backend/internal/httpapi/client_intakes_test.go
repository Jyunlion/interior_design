package httpapi

import (
	"fmt"
	"net/http"
	"reflect"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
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
			Lifestyle: store.IntakeLifestyle{
				Adults: 2, Children: 1, Elders: 1, Pets: []string{"cat"}, Cooking: "daily", Storage: []string{"clothes", "hidden"},
				KeepItems: []string{"piano"}, KeepNote: "餐桌想留著", StylesLiked: []string{"nordic", "cream"}, StylesDisliked: []string{"industrial"}, StyleNote: "不要太暗",
			},
		},
		IntakePhotoGroups: store.IntakePhotoGroups{PhotoIDs: photoIDs},
	}
}

func intakeAnswersWithReference(photoID, referenceID int64) store.ClientIntakeInput {
	input := intakeAnswers(photoID)
	input.ReferencePhotoIDs = []int64{referenceID}
	return input
}

func TestClientIntakeFlowFromLinkToCase(t *testing.T) {
	t.Parallel()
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
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	intake := tc.newIntake("", "")
	tc.do(http.MethodPost, fmt.Sprintf("/api/client-intakes/%d/case", intake.ID), store.CaseInput{Name: "林宅"}, http.StatusConflict, nil)
	tc.do(http.MethodPost, "/api/client-intakes/999999/case", store.CaseInput{Name: "林宅"}, http.StatusNotFound, nil)
}

func TestDisabledClientIntakeLinkStopsWorking(t *testing.T) {
	t.Parallel()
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
	t.Parallel()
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
		"too many references": func(input *store.ClientIntakeInput) {
			input.ReferencePhotoIDs = make([]int64, store.MaxIntakeReferencePhotos+1)
		},
		"foreign reference": func(input *store.ClientIntakeInput) { input.ReferencePhotoIDs = []int64{424242} },
		"household":         func(input *store.ClientIntakeInput) { input.Lifestyle.Children = -1 },
		"crowded household": func(input *store.ClientIntakeInput) { input.Lifestyle.Adults = 21 },
		"cooking":           func(input *store.ClientIntakeInput) { input.Lifestyle.Cooking = "never" },
		"pet":               func(input *store.ClientIntakeInput) { input.Lifestyle.Pets = []string{"dragon"} },
		"repeated style":    func(input *store.ClientIntakeInput) { input.Lifestyle.StylesLiked = []string{"nordic", "nordic"} },
		"long style note": func(input *store.ClientIntakeInput) {
			input.Lifestyle.StyleNote = strings.Repeat("字", 301)
		},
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
	t.Parallel()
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

func (tc *testClient) intake(id int64) store.ClientIntake {
	tc.t.Helper()
	var intake store.ClientIntake
	tc.do(http.MethodGet, fmt.Sprintf("/api/client-intakes/%d", id), nil, http.StatusOK, &intake)
	return intake
}

func TestClientIntakeRecordsProspectOpensOncePerVisit(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	intake := tc.newIntake("林小姐", "")
	if fresh := tc.intake(intake.ID); fresh.LastOpenedAt != nil || fresh.OpenCount != 0 {
		t.Fatalf("fresh intake = %+v", fresh)
	}
	tc.do(http.MethodGet, "/api/share/"+intake.Token, nil, http.StatusOK, nil)
	if previewed := tc.intake(intake.ID); previewed.OpenCount != 0 {
		t.Fatalf("designer preview counted as an open: %+v", previewed)
	}
	client := tc.anonymous()
	client.do(http.MethodGet, "/api/share/"+intake.Token, nil, http.StatusOK, nil)
	client.do(http.MethodGet, "/api/share/"+intake.Token, nil, http.StatusOK, nil)
	opened := tc.intake(intake.ID)
	if opened.OpenCount != 1 || opened.LastOpenedAt == nil || !opened.LastOpenedAt.Equal(*tc.clock) || opened.Status != store.IntakeWaiting {
		t.Fatalf("after first visit = %+v", opened)
	}
	*tc.clock = tc.clock.Add(store.LinkVisitWindow)
	client.do(http.MethodGet, "/api/share/"+intake.Token, nil, http.StatusOK, nil)
	if again := tc.intake(intake.ID); again.OpenCount != 2 || !again.LastOpenedAt.Equal(*tc.clock) {
		t.Fatalf("after second visit = %+v", again)
	}
}

func TestCaseFromIntakeKeepsProspectPhotosInFirstSiteLog(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	intake := tc.newIntake("王小姐", "")
	client := tc.anonymous()
	path := "/api/share/" + intake.Token + "/intake-photos"
	var first, second, dropped map[string]int64
	client.uploadPhotoTo(path, http.StatusCreated, &first)
	client.uploadPhotoTo(path, http.StatusCreated, &second)
	client.uploadPhotoTo(path, http.StatusCreated, &dropped)
	client.do(http.MethodPut, "/api/share/"+intake.Token+"/intake", intakeAnswers(first["id"], second["id"]), http.StatusOK, nil)

	var created store.Case
	tc.do(http.MethodPost, fmt.Sprintf("/api/client-intakes/%d/case", intake.ID), store.CaseInput{Name: "王小姐 大安區", ClientName: "王小姐"}, http.StatusCreated, &created)
	var logs []store.SiteLog
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/site-logs", created.ID), nil, http.StatusOK, &logs)
	if len(logs) != 1 || len(logs[0].PhotoIDs) != 2 || logs[0].Summary != store.IntakePhotoLogSummary(2) || logs[0].LogDate != tc.clock.In(domain.Taipei).Format(time.DateOnly) {
		t.Fatalf("site logs = %+v", logs)
	}
	for _, id := range logs[0].PhotoIDs {
		tc.fetchStatus(fmt.Sprintf("/api/photos/%d", id), http.StatusOK)
	}
	tc.fetchStatus(fmt.Sprintf("/api/client-intake-photos/%d", first["id"]), http.StatusOK)
}

func TestCaseFromIntakeWithoutPhotosHasNoSiteLog(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	intake := tc.newIntake("", "")
	tc.anonymous().do(http.MethodPut, "/api/share/"+intake.Token+"/intake", intakeAnswers(), http.StatusOK, nil)
	var created store.Case
	tc.do(http.MethodPost, fmt.Sprintf("/api/client-intakes/%d/case", intake.ID), store.CaseInput{Name: "王宅"}, http.StatusCreated, &created)
	var logs []store.SiteLog
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/site-logs", created.ID), nil, http.StatusOK, &logs)
	if len(logs) != 0 {
		t.Fatalf("site logs = %+v", logs)
	}
}

func TestSubmittedIntakeShowsInRecentActivity(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	intake := tc.newIntake("", "")
	hidden := tc.newIntake("", "")
	client := tc.anonymous()
	client.do(http.MethodPut, "/api/share/"+intake.Token+"/intake", intakeAnswers(), http.StatusOK, nil)
	client.do(http.MethodPut, "/api/share/"+hidden.Token+"/intake", intakeAnswers(), http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/client-intakes/%d/disable", hidden.ID), nil, http.StatusOK, nil)

	intakeActivities := func() []store.Activity {
		var activities []store.Activity
		tc.do(http.MethodGet, "/api/activity", nil, http.StatusOK, &activities)
		var found []store.Activity
		for _, activity := range activities {
			if activity.Kind == store.ActivityIntakeSubmitted {
				found = append(found, activity)
			}
		}
		return found
	}
	found := intakeActivities()
	if len(found) != 1 || found[0].IntakeID != intake.ID || found[0].By != "王小姐" || found[0].Title != "填好需求調查" {
		t.Fatalf("intake activity = %+v", found)
	}
	*tc.clock = tc.clock.Add(time.Hour)
	client.do(http.MethodPut, "/api/share/"+intake.Token+"/intake", intakeAnswers(), http.StatusOK, nil)
	if found := intakeActivities(); len(found) != 1 || found[0].Title != "修改了需求調查" || !found[0].At.Equal(*tc.clock) {
		t.Fatalf("updated intake activity = %+v", found)
	}
}

func TestClientIntakeKeepsLifestyleAndReferencePhotosApart(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	intake := tc.newIntake("王小姐", "")
	client := tc.anonymous()
	path := "/api/share/" + intake.Token
	condition, reference := uploadedPhotoID(client, path+"/intake-photos"), uploadedPhotoID(client, path+"/intake-photos")

	client.do(http.MethodPut, path+"/intake", store.ClientIntakeInput{
		ClientIntakeAnswers: store.ClientIntakeAnswers{ContactName: "王小姐"},
		IntakePhotoGroups:   store.IntakePhotoGroups{PhotoIDs: []int64{condition}, ReferencePhotoIDs: []int64{condition}},
	}, http.StatusBadRequest, nil)

	answers := intakeAnswersWithReference(condition, reference)
	var view clientIntakeView
	client.do(http.MethodPut, path+"/intake", answers, http.StatusOK, &view)
	for name, got := range map[string]store.ClientIntakeInput{
		"client":   {ClientIntakeAnswers: view.Intake.ClientIntakeAnswers, IntakePhotoGroups: view.Intake.IntakePhotoGroups},
		"designer": {ClientIntakeAnswers: tc.intake(intake.ID).ClientIntakeAnswers, IntakePhotoGroups: tc.intake(intake.ID).IntakePhotoGroups},
	} {
		if !reflect.DeepEqual(got, answers) {
			t.Errorf("%s sees %+v, want %+v", name, got, answers)
		}
	}

	var created store.Case
	tc.do(http.MethodPost, fmt.Sprintf("/api/client-intakes/%d/case", intake.ID), store.CaseInput{Name: "王宅"}, http.StatusCreated, &created)
	var logs []store.SiteLog
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/site-logs", created.ID), nil, http.StatusOK, &logs)
	photosBySummary := map[string][]int64{}
	for _, log := range logs {
		photosBySummary[log.Summary] = log.PhotoIDs
	}
	conditions, references := photosBySummary[store.IntakePhotoLogSummary(1)], photosBySummary[store.IntakeReferenceLogSummary(1)]
	if len(logs) != 2 || len(conditions) != 1 || len(references) != 1 || conditions[0] == references[0] {
		t.Fatalf("site logs = %+v", logs)
	}

	pairable, err := tc.store.ListPairablePhotos(t.Context(), created.ID)
	if err != nil || len(pairable) != 1 || pairable[0].ID != conditions[0] {
		t.Errorf("pairable photos = %+v, err = %v", pairable, err)
	}
	archive, err := tc.store.ListArchivePhotos(t.Context(), created.ID)
	if err != nil {
		t.Fatal(err)
	}
	folders := map[int64]string{}
	for _, photo := range archive {
		folders[photo.ID] = photo.Folder
	}
	if folders[references[0]] != "參考照片" || folders[conditions[0]] != "施工日誌" {
		t.Errorf("archive folders = %v", folders)
	}
}

func TestIntakeSubmittedBeforeLifestyleQuestionsStaysReadable(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	intake := tc.newIntake("", "")
	tc.anonymous().do(http.MethodPut, "/api/share/"+intake.Token+"/intake", map[string]any{"contactName": "王小姐", "photoIds": []int64{}}, http.StatusOK, nil)
	want := store.IntakeLifestyle{Pets: []string{}, Storage: []string{}, KeepItems: []string{}, StylesLiked: []string{}, StylesDisliked: []string{}}
	if got := tc.intake(intake.ID); !reflect.DeepEqual(got.Lifestyle, want) || got.ReferencePhotoIDs == nil {
		t.Errorf("intake = %+v", got)
	}
}

func TestRepeatingACaseCreationUpdatesTheFirstCase(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	intake := tc.newIntake("王小姐", "")
	tc.anonymous().do(http.MethodPut, "/api/share/"+intake.Token+"/intake", intakeAnswers(), http.StatusOK, nil)
	intakeCase := fmt.Sprintf("/api/client-intakes/%d/case", intake.ID)
	for name, path := range map[string]string{"typed": "/api/cases", "from an intake": intakeCase} {
		var first, again store.Case
		key := "case-form-" + name
		tc.do(http.MethodPost, path, store.NewCaseInput{CaseInput: store.CaseInput{Name: "林宅", FinishOn: "2027-03-01"}, Key: key}, http.StatusCreated, &first)
		tc.do(http.MethodPost, path, store.NewCaseInput{CaseInput: store.CaseInput{Name: "林宅二樓", FinishOn: "2027-04-01"}, Key: key}, http.StatusCreated, &again)
		if again.ID != first.ID || again.Name != "林宅二樓" || again.FinishOn != "2027-04-01" {
			t.Errorf("%s: case %d became %+v", name, first.ID, again)
		}
	}
	tc.do(http.MethodPost, intakeCase, store.NewCaseInput{CaseInput: store.CaseInput{Name: "林宅"}, Key: "another-form"}, http.StatusConflict, nil)
	tc.do(http.MethodPost, "/api/cases", store.NewCaseInput{CaseInput: store.CaseInput{Name: "林宅"}, Key: strings.Repeat("k", 65)}, http.StatusBadRequest, nil)
	var cases []store.CaseWithSummary
	tc.do(http.MethodGet, "/api/cases", nil, http.StatusOK, &cases)
	if len(cases) != 2 {
		t.Fatalf("%d cases, want one from each form", len(cases))
	}
}
