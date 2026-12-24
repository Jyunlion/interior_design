package httpapi

import (
	"bytes"
	"fmt"
	"image/jpeg"
	"net/http"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestProspectNoteAndNameCanBeEditedAndStayWithTheDesigner(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	intake := tc.newIntake("王小姐", "朋友介紹")
	path := fmt.Sprintf("/api/client-intakes/%d", intake.ID)
	client := tc.anonymous()

	var saved store.ClientIntake
	tc.do(http.MethodPut, path, store.ClientIntakeCreateInput{Label: " 王太太 ", Note: "怕吵，週末才能看屋"}, http.StatusOK, &saved)
	if saved.Label != "王太太" || saved.Note != "怕吵，週末才能看屋" || saved.Token != intake.Token {
		t.Fatalf("saved = %+v", saved)
	}
	tc.do(http.MethodPut, path, store.ClientIntakeCreateInput{Note: strings.Repeat("字", 501)}, http.StatusBadRequest, nil)
	tc.do(http.MethodPut, fmt.Sprintf("/api/client-intakes/%d", intake.ID+1), store.ClientIntakeCreateInput{}, http.StatusNotFound, nil)
	client.do(http.MethodPut, path, store.ClientIntakeCreateInput{}, http.StatusUnauthorized, nil)
	if body := client.rawGet("/api/share/" + intake.Token); strings.Contains(body, "怕吵") || !strings.Contains(body, "王太太") {
		t.Fatalf("share view = %s", body)
	}
}

func TestCaseLeadCarriesWhatTheListShows(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	tc.do(http.MethodPost, "/api/cases", store.CaseInput{Name: "林宅", ClientPhone: "0911222333", Address: "台北市信義區松仁路 1 號", AreaPing: 28.5}, http.StatusCreated, nil)
	found := tc.wantLead("林宅", leadCaseCreated, leadWaitsForDesigner, leadDesignStep)
	if found.Phone != "0911222333" || found.Address != "台北市信義區松仁路 1 號" || found.AreaPing != 28.5 {
		t.Fatalf("lead = %+v", found)
	}
}

func TestProspectPhotosHaveAScreenSize(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	intake := tc.newIntake("王小姐", "")
	client := tc.anonymous()
	uploads := "/api/share/" + intake.Token + "/intake-photos"
	photoID := client.sendPNG(uploads, 1600, 800)["id"]
	client.do(http.MethodPut, "/api/share/"+intake.Token+"/intake", intakeAnswers(photoID), http.StatusOK, nil)

	for _, path := range []string{fmt.Sprintf("/api/client-intake-photos/%d", photoID), fmt.Sprintf("%s/%d", uploads, photoID)} {
		for size, width := range map[string]int{"thumb": 480, "screen": 1280} {
			contentType, data := tc.fetch(path + "?size=" + size)
			sized, err := jpeg.Decode(bytes.NewReader(data))
			if err != nil || contentType != "image/jpeg" || sized.Bounds().Dx() != width {
				t.Fatalf("%s at %s: type %q, error %v", path, size, contentType, err)
			}
		}
		if contentType, _ := tc.fetch(path); contentType != "image/png" {
			t.Fatalf("%s original type = %q", path, contentType)
		}
	}
}
