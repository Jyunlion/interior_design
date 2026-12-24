package httpapi

import (
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type clientPhotoPage struct {
	*testClient
	caseID int64
	token  string
}

func newClientPhotoPage(t *testing.T) clientPhotoPage {
	t.Helper()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &link)
	return clientPhotoPage{testClient: tc, caseID: caseID, token: link.Token}
}

func (p clientPhotoPage) choices() store.ClientPhotoChoices {
	p.t.Helper()
	var choices store.ClientPhotoChoices
	p.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/client-photo", p.caseID), nil, http.StatusOK, &choices)
	return choices
}

func (p clientPhotoPage) pick(input map[string]any, status int) store.ClientPhotoChoices {
	p.t.Helper()
	var choices store.ClientPhotoChoices
	var out any
	if status == http.StatusOK {
		out = &choices
	}
	p.do(http.MethodPut, fmt.Sprintf("/api/cases/%d/client-photo", p.caseID), input, status, out)
	return choices
}

func (p clientPhotoPage) opens(photoID int64, status int, when string) {
	p.t.Helper()
	if got, _ := p.anonymous().shareGet(fmt.Sprintf("/api/share/%s/photos/%d", p.token, photoID)); got != status {
		p.t.Fatalf("%s: photo %d answers %d, want %d", when, photoID, got, status)
	}
}

func (p clientPhotoPage) expect(want store.ClientPhoto, when string) {
	p.t.Helper()
	shown := p.anonymous().shareView(p.token).Progress.Photo
	if want.ID == 0 {
		if shown != nil {
			p.t.Fatalf("%s: client sees %+v, want no picture", when, *shown)
		}
		return
	}
	if shown == nil || *shown != want {
		p.t.Fatalf("%s: client sees %+v, want %+v", when, shown, want)
	}
	p.opens(want.ID, http.StatusOK, when)
}

func TestClientPageOpensWithTheChosenSchemeThenTheFinishedHome(t *testing.T) {
	t.Parallel()
	p := newClientPhotoPage(t)
	none := store.ClientPhoto{}
	site := p.logPhoto(p.caseID, false)
	finished := p.logPhoto(p.caseID, false)
	p.expect(none, "with only site photos")

	wood, white := p.uploadPhoto(p.caseID).ID, p.uploadPhoto(p.caseID).ID
	proposal := p.sentProposal(p.caseID, proposalInput(proposalOption("木質", wood), proposalOption("純白", white)))
	p.expect(none, "before the client chose")
	p.opens(wood, http.StatusNotFound, "before the client chose")
	p.chooseOption(proposal, 1)
	chosen := store.ClientPhoto{ID: white, Source: store.ClientPhotoScheme, Label: "純白"}
	p.expect(chosen, "after the client chose")
	p.opens(wood, http.StatusNotFound, "the scheme passed over")

	p.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/before-after", p.caseID), store.BeforeAfterPairInput{Space: "客廳", BeforePhotoID: site, AfterPhotoID: finished}, http.StatusCreated, nil)
	p.expect(chosen, "with a finished photo during construction")
	p.acceptCase(p.caseID)
	p.expect(store.ClientPhoto{ID: finished, Source: store.ClientPhotoFinished, Label: "客廳"}, "after acceptance")
}

func TestDesignerPicksWhatTheClientSeesApartFromTheCaseCover(t *testing.T) {
	t.Parallel()
	p := newClientPhotoPage(t)
	site := p.logPhoto(p.caseID, false)
	hidden := p.logPhoto(p.caseID, true)
	defect, receipt := p.uploadPhoto(p.caseID).ID, p.uploadPhoto(p.caseID).ID
	p.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/punch-items", p.caseID), store.PunchItemInput{Location: "客廳", Description: "刮傷", PhotoIDs: []int64{defect}}, http.StatusCreated, nil)
	p.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/expenses", p.caseID), store.ExpenseInput{SpentOn: "2026-12-01", Payee: "建材行", Amount: 100, PhotoIDs: []int64{receipt}}, http.StatusCreated, nil)
	wood, white := p.uploadPhoto(p.caseID).ID, p.uploadPhoto(p.caseID).ID
	proposal := p.sentProposal(p.caseID, proposalInput(proposalOption("木質", wood), proposalOption("純白", white)))
	for _, undecided := range []int64{wood, white} {
		p.pick(map[string]any{"photoId": undecided}, http.StatusBadRequest)
	}
	p.chooseOption(proposal, 1)
	for name, photoID := range map[string]int64{"concealed work": hidden, "defect": defect, "receipt": receipt, "passed-over scheme": wood, "another case": p.uploadPhoto(p.newCase("李宅")).ID} {
		p.pick(map[string]any{"photoId": photoID}, http.StatusBadRequest)
		if shown := p.choices().Shown; shown == nil || shown.ID != white {
			t.Fatalf("a refused %s photo changed what the client sees to %+v", name, shown)
		}
	}
	offered := p.choices()
	if offered.Mode != store.CoverAuto || len(offered.Photos) != 2 || offered.Photos[0].ID != white || offered.Photos[1].ID != site {
		t.Fatalf("offered %+v", offered)
	}

	p.setCover(p.caseID, defect, http.StatusOK)
	p.expect(store.ClientPhoto{ID: white, Source: store.ClientPhotoScheme, Label: "純白"}, "after changing the designer's own cover")

	uploaded := p.uploadPhoto(p.caseID).ID
	p.opens(uploaded, http.StatusNotFound, "an upload nobody picked")
	if picked := p.pick(map[string]any{"photoId": uploaded}, http.StatusOK); picked.Mode != store.CoverPicked || picked.Shown.ID != uploaded {
		t.Fatalf("picked %+v", picked)
	}
	p.expect(store.ClientPhoto{ID: uploaded, Source: store.ClientPhotoUpload}, "an uploaded picture")
	p.expectCover(p.caseID, defect, "after picking the client's picture")

	p.pick(map[string]any{"photoId": 0}, http.StatusOK)
	p.expect(store.ClientPhoto{}, "turned off")
	p.pick(map[string]any{"photoId": nil}, http.StatusOK)
	p.expect(store.ClientPhoto{ID: white, Source: store.ClientPhotoScheme, Label: "純白"}, "back to automatic")
	p.pick(map[string]any{"photoId": 999999}, http.StatusBadRequest)
	p.anonymous().do(http.MethodGet, fmt.Sprintf("/api/cases/%d/client-photo", p.caseID), nil, http.StatusUnauthorized, nil)
	p.do(http.MethodPut, "/api/cases/999999/client-photo", map[string]any{"photoId": nil}, http.StatusNotFound, nil)
}

func TestARenderFromTheDrawingsCanOpenTheClientPage(t *testing.T) {
	t.Parallel()
	p := newClientPhotoPage(t)
	drawing := func(title, visible, contentType, body string) int64 {
		return p.uploadDocument(p.caseID, map[string]string{"title": title, "category": "drawing", "clientVisible": visible}, contentType, body, http.StatusCreated).ID
	}
	render := drawing("客廳 3D", "true", "image/png", string(logoPNG(t, 40, 20, true)))
	private := drawing("還沒給業主", "false", "image/png", string(logoPNG(t, 40, 20, true)))
	plan := drawing("平面圖", "true", "application/pdf", "%PDF-1.4 plan")
	if offered := p.choices().Drawings; len(offered) != 1 || offered[0].DocumentID != render || offered[0].Title != "客廳 3D" {
		t.Fatalf("offered drawings %+v", offered)
	}
	for _, id := range []int64{private, plan, 999999} {
		p.do(http.MethodPut, fmt.Sprintf("/api/cases/%d/client-photo", p.caseID), map[string]any{"documentId": id}, map[bool]int{true: http.StatusNotFound, false: http.StatusBadRequest}[id == 999999], nil)
	}
	first := p.pick(map[string]any{"documentId": render}, http.StatusOK)
	p.expect(store.ClientPhoto{ID: first.Shown.ID, Source: store.ClientPhotoDrawing, Label: "客廳 3D"}, "a 3D render")
	if again := p.pick(map[string]any{"documentId": render}, http.StatusOK); again.Shown.ID != first.Shown.ID {
		t.Fatalf("the same render was copied twice: %d and %d", first.Shown.ID, again.Shown.ID)
	}
	p.do(http.MethodDelete, fmt.Sprintf("/api/documents/%d", render), nil, http.StatusNoContent, nil)
	p.expect(store.ClientPhoto{}, "after the drawing was deleted")
	p.opens(first.Shown.ID, http.StatusNotFound, "after the drawing was deleted")
}

func (p clientPhotoPage) write(input store.ClientCoverInput, status int) store.ClientPhotoChoices {
	p.t.Helper()
	var choices store.ClientPhotoChoices
	var out any
	if status == http.StatusOK {
		out = &choices
	}
	p.do(http.MethodPut, fmt.Sprintf("/api/cases/%d/client-cover", p.caseID), input, status, out)
	return choices
}

func TestDesignerWritesTheTitleWordsAndCaptionTheClientSees(t *testing.T) {
	t.Parallel()
	p := newClientPhotoPage(t)
	if view := p.anonymous().shareView(p.token); view.Progress.Title != "" || view.Progress.Words != "" || view.Case.Name != "王宅" {
		t.Fatalf("before anything was written: %q %q", view.Progress.Title, view.Progress.Words)
	}
	uploaded, other := p.uploadPhoto(p.caseID).ID, p.uploadPhoto(p.caseID).ID
	p.pick(map[string]any{"photoId": uploaded}, http.StatusOK)
	saved := p.write(store.ClientCoverInput{Title: " 王先生的家 ", Words: "春天\n就能搬進來", CaptionPhotoID: uploaded, Caption: "選磚那天"}, http.StatusOK)
	if saved.Title != "王先生的家" || saved.Words != "春天 就能搬進來" || saved.CaseName != "王宅" || saved.Shown.Caption != "選磚那天" {
		t.Fatalf("saved %+v, photo %+v", saved, saved.Shown)
	}
	view := p.anonymous().shareView(p.token)
	if view.Progress.Title != "王先生的家" || view.Progress.Words != "春天 就能搬進來" || view.Case.Name != "王宅" {
		t.Fatalf("client sees %q %q on case %q", view.Progress.Title, view.Progress.Words, view.Case.Name)
	}
	captioned := store.ClientPhoto{ID: uploaded, Source: store.ClientPhotoUpload, Caption: "選磚那天"}
	p.expect(captioned, "with a caption")

	p.pick(map[string]any{"photoId": other}, http.StatusOK)
	p.expect(store.ClientPhoto{ID: other, Source: store.ClientPhotoUpload}, "another photo does not take the caption")
	p.write(store.ClientCoverInput{CaptionPhotoID: uploaded, Caption: "不是現在這張"}, http.StatusBadRequest)
	p.pick(map[string]any{"photoId": uploaded}, http.StatusOK)
	p.expect(captioned, "the caption stays with its photo")
	if view := p.anonymous().shareView(p.token); view.Progress.Title != "王先生的家" {
		t.Fatalf("a refused save changed the title to %q", view.Progress.Title)
	}

	p.write(store.ClientCoverInput{Title: strings.Repeat("家", 31)}, http.StatusBadRequest)
	p.anonymous().do(http.MethodPut, fmt.Sprintf("/api/cases/%d/client-cover", p.caseID), store.ClientCoverInput{}, http.StatusUnauthorized, nil)
	p.do(http.MethodPut, "/api/cases/999999/client-cover", store.ClientCoverInput{}, http.StatusNotFound, nil)
}

func TestAChosenSchemeKeepsSayingItIsAScheme(t *testing.T) {
	t.Parallel()
	p := newClientPhotoPage(t)
	white := p.uploadPhoto(p.caseID).ID
	p.pick(map[string]any{"photoId": white}, http.StatusOK)
	p.write(store.ClientCoverInput{CaptionPhotoID: white, Caption: "完工照"}, http.StatusOK)
	p.chooseOption(p.sentProposal(p.caseID, proposalInput(proposalOption("純白", white))), 0)
	p.expect(store.ClientPhoto{ID: white, Source: store.ClientPhotoScheme, Label: "純白"}, "after the client chose it")
	p.write(store.ClientCoverInput{CaptionPhotoID: white, Caption: "完工照"}, http.StatusBadRequest)
}

func TestALoneSchemeWithTheDefaultNameIsNotNamed(t *testing.T) {
	t.Parallel()
	p := newClientPhotoPage(t)
	white := p.uploadPhoto(p.caseID).ID
	p.chooseOption(p.sentProposal(p.caseID, proposalInput(proposalOption("方案 A", white))), 0)
	p.expect(store.ClientPhoto{ID: white, Source: store.ClientPhotoScheme}, "with a single scheme")

	two := newClientPhotoPage(t)
	white, wood := two.uploadPhoto(two.caseID).ID, two.uploadPhoto(two.caseID).ID
	two.chooseOption(two.sentProposal(two.caseID, proposalInput(proposalOption("方案 A", white), proposalOption("方案 B", wood))), 0)
	two.expect(store.ClientPhoto{ID: white, Source: store.ClientPhotoScheme, Label: "方案 A"}, "with two schemes")
}
