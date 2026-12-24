package httpapi

import (
	"bytes"
	"fmt"
	"image"
	"image/jpeg"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func photographWithLocation(t *testing.T, width, height int) []byte {
	t.Helper()
	var encoded bytes.Buffer
	if err := jpeg.Encode(&encoded, image.NewRGBA(image.Rect(0, 0, width, height)), nil); err != nil {
		t.Fatal(err)
	}
	const note = "Exif\x00\x00GPSCANARY 25.0330N 121.5654E"
	segment := []byte{0xFF, 0xE1, 0, byte(len(note) + 2)}
	return slices.Concat(encoded.Bytes()[:2], segment, []byte(note), encoded.Bytes()[2:])
}

func (tc *testClient) deleteCase(caseID int64) {
	tc.t.Helper()
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", caseID), nil, http.StatusOK, nil)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/cases/%d", caseID), nil, http.StatusNoContent, nil)
}

type portfolioCase struct {
	id     int64
	before int64
	after  int64
	finish []int64
}

func (tc *testClient) logDecodablePhoto(caseID int64, day string) int64 {
	tc.t.Helper()
	id := tc.uploadFileTo(fmt.Sprintf("/api/cases/%d/photos", caseID), "image/jpeg", photographWithLocation(tc.t, 40, 30), http.StatusCreated)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/site-logs", caseID), store.SiteLogInput{LogDate: day, Summary: "現場紀錄", PhotoIDs: []int64{id}}, http.StatusCreated, nil)
	return id
}

func (tc *testClient) finishedCase() portfolioCase {
	tc.t.Helper()
	*tc.clock = time.Date(2026, 12, 13, 2, 0, 0, 0, time.UTC)
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", store.CaseInput{Name: "王宅翻新", ClientName: "王雅婷", ClientPhone: "0912345678", Address: "台北市信義區松仁路100號8樓", AreaPing: 28}, http.StatusCreated, &c)
	finished := portfolioCase{id: c.ID, before: tc.logDecodablePhoto(c.ID, "2026-09-01"), after: tc.logDecodablePhoto(c.ID, "2026-12-08")}
	for _, day := range []string{"2026-12-09", "2026-12-10", "2026-12-11"} {
		finished.finish = append(finished.finish, tc.logDecodablePhoto(c.ID, day))
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/before-after", c.ID), store.BeforeAfterPairInput{Space: "客廳", BeforePhotoID: finished.before, AfterPhotoID: finished.after}, http.StatusCreated, nil)
	tc.acceptCase(c.ID)
	return finished
}

func (tc *testClient) giveFeedback(caseID int64, consent bool) {
	tc.t.Helper()
	tc.anonymous().do(http.MethodPost, "/api/share/"+tc.progressToken(caseID)+"/feedback",
		store.ClientFeedbackInput{Rating: 5, DisplayName: "王小姐", ConsentPhotos: consent}, http.StatusOK, nil)
}

func workInput(title string, photos ...int64) store.PortfolioWorkInput {
	input := store.PortfolioWorkInput{Title: title, Styles: []string{"nordic"}, AreaPing: 28, District: "台北市信義區"}
	for _, id := range photos {
		input.Items = append(input.Items, store.PortfolioItemInput{Photo: store.PortfolioPhotoRef{CasePhotoID: id}, Space: "客廳"})
	}
	return input
}

func (tc *testClient) newWork(caseID int64, input store.PortfolioWorkInput) store.PortfolioWork {
	tc.t.Helper()
	var work store.PortfolioWork
	tc.do(http.MethodPost, "/api/portfolio/works", store.PortfolioWorkCreateInput{CaseID: caseID, PortfolioWorkInput: input}, http.StatusCreated, &work)
	return work
}

func (tc *testClient) publishWork(id int64, agreement store.PortfolioAgreementInput, wantStatus int) store.PortfolioWork {
	tc.t.Helper()
	var work store.PortfolioWork
	tc.do(http.MethodPost, fmt.Sprintf("/api/portfolio/works/%d/publish", id), agreement, wantStatus, &work)
	return work
}

func (tc *testClient) portfolio() portfolioOverview {
	tc.t.Helper()
	var overview portfolioOverview
	tc.do(http.MethodGet, "/api/portfolio", nil, http.StatusOK, &overview)
	return overview
}

func (tc *testClient) portfolioLink() string {
	tc.t.Helper()
	var link store.PortfolioLink
	tc.do(http.MethodPost, "/api/portfolio/link", nil, http.StatusOK, &link)
	return link.Token
}

func (tc *testClient) sharedWorks(token string) portfolioShareView {
	tc.t.Helper()
	var view portfolioShareView
	tc.anonymous().do(http.MethodGet, "/api/share/"+token, nil, http.StatusOK, &view)
	return view
}

func (tc *testClient) caseSource(caseID int64) store.PortfolioSource {
	tc.t.Helper()
	var source store.PortfolioSource
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/portfolio-source", caseID), nil, http.StatusOK, &source)
	return source
}

func sharePhotoStatus(tc *testClient, token string, photoID int64) int {
	status, _ := tc.anonymous().shareGet(fmt.Sprintf("/api/share/%s/portfolio-photos/%d", token, photoID))
	return status
}

var agreedOnLine = store.PortfolioAgreementInput{AgreedBy: "王小姐", AgreedOn: "2026-12-12", AgreedHow: "line"}

func TestPortfolioWorkFromAnAgreedCase(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	finished := tc.finishedCase()
	tc.giveFeedback(finished.id, true)

	source := tc.caseSource(finished.id)
	if source.Consent.State != store.PortfolioAgreed || source.District != "台北市信義區" || source.AreaPing != 28 || !source.Worth {
		t.Fatalf("source = %+v", source)
	}
	first := store.PortfolioSuggestion{CasePhotoID: finished.after, BeforeCasePhotoID: finished.before, Space: "客廳"}
	if len(source.Suggested) != 4 || source.Suggested[0] != first || source.Suggested[1].CasePhotoID != finished.finish[2] {
		t.Fatalf("suggested = %+v", source.Suggested)
	}

	input := workInput("信義區 28 坪北歐宅", finished.after, finished.finish[0])
	input.Items[0].Before = &store.PortfolioPhotoRef{CasePhotoID: finished.before}
	work := tc.newWork(finished.id, input)
	if work.Visible || work.Published || len(work.Items) != 2 || work.Items[0].BeforePhotoID == 0 || work.CoverPhotoID != work.Items[0].PhotoID {
		t.Fatalf("draft = %+v", work)
	}
	token := tc.portfolioLink()
	if works := tc.sharedWorks(token).Works; len(works) != 0 {
		t.Fatalf("a draft is shown: %+v", works)
	}
	if status := sharePhotoStatus(tc, token, work.CoverPhotoID); status != http.StatusNotFound {
		t.Fatalf("draft photo status = %d", status)
	}
	if work = tc.publishWork(work.ID, store.PortfolioAgreementInput{}, http.StatusOK); !work.Visible {
		t.Fatalf("published = %+v", work)
	}
	view := tc.sharedWorks(token)
	if len(view.Works) != 1 || view.Works[0].Title != input.Title || view.Works[0].Items[0].BeforePhotoID != work.Items[0].BeforePhotoID {
		t.Fatalf("shared = %+v", view)
	}

	tc.deleteCase(finished.id)
	kept := tc.portfolio().Works[0]
	if !kept.Visible || kept.CaseID != 0 || kept.Consent.State != store.PortfolioAgreed || kept.Consent.How != "feedback" {
		t.Fatalf("work after its case is gone = %+v", kept)
	}
	for _, size := range []string{"", "?size=thumb", "?size=screen"} {
		status, body := tc.anonymous().shareGet(fmt.Sprintf("/api/share/%s/portfolio-photos/%d%s", token, work.CoverPhotoID, size))
		if status != http.StatusOK || strings.Contains(body, "GPSCANARY") || strings.Contains(body, "Exif") {
			t.Fatalf("photo%s: status %d, carries metadata: %v", size, status, strings.Contains(body, "Exif"))
		}
	}
	tc.do(http.MethodDelete, fmt.Sprintf("/api/portfolio/works/%d", work.ID), nil, http.StatusNoContent, nil)
	if status := sharePhotoStatus(tc, token, work.CoverPhotoID); status != http.StatusNotFound {
		t.Fatalf("deleted work photo status = %d", status)
	}
}

func TestPortfolioNeedsTheClientsPermission(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	finished := tc.finishedCase()
	work := tc.newWork(finished.id, workInput("信義區 28 坪", finished.after))
	token := tc.portfolioLink()
	if work.Consent.State != store.PortfolioNotAsked {
		t.Fatalf("consent = %+v", work.Consent)
	}
	tc.publishWork(work.ID, store.PortfolioAgreementInput{}, http.StatusConflict)
	tc.publishWork(work.ID, store.PortfolioAgreementInput{AgreedBy: "王小姐", AgreedOn: "2026-12-12"}, http.StatusBadRequest)
	tc.publishWork(work.ID, store.PortfolioAgreementInput{AgreedBy: "王小姐", AgreedOn: "2026-12-14", AgreedHow: "line"}, http.StatusBadRequest)
	work = tc.publishWork(work.ID, agreedOnLine, http.StatusOK)
	if want := (store.PortfolioConsent{State: store.PortfolioAgreed, By: "王小姐", On: "2026-12-12", How: "line"}); work.Consent != want || !work.Visible {
		t.Fatalf("consent = %+v", work.Consent)
	}
	second := tc.newWork(finished.id, workInput("客廳改造", finished.finish[0]))
	if second = tc.publishWork(second.ID, store.PortfolioAgreementInput{}, http.StatusOK); !second.Visible {
		t.Fatalf("a second work of an agreed case = %+v", second)
	}

	*tc.clock = tc.clock.Add(time.Hour)
	tc.giveFeedback(finished.id, false)
	if works := tc.sharedWorks(token).Works; len(works) != 0 {
		t.Fatalf("declined works stay online: %+v", works)
	}
	if status := sharePhotoStatus(tc, token, work.CoverPhotoID); status != http.StatusNotFound {
		t.Fatalf("declined photo status = %d", status)
	}
	if source := tc.caseSource(finished.id); source.Consent.State != store.PortfolioDeclined || source.Works[0].Visible {
		t.Fatalf("source = %+v", source)
	}
	tc.publishWork(work.ID, store.PortfolioAgreementInput{}, http.StatusConflict)
	tc.publishWork(work.ID, agreedOnLine, http.StatusBadRequest)

	*tc.clock = tc.clock.Add(48 * time.Hour)
	work = tc.publishWork(work.ID, store.PortfolioAgreementInput{AgreedBy: "王小姐", AgreedOn: "2026-12-14", AgreedHow: "in_person"}, http.StatusOK)
	if !work.Visible || work.Consent.On != "2026-12-14" {
		t.Fatalf("agreed after declining = %+v", work)
	}

	*tc.clock = tc.clock.Add(time.Hour)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/portfolio/works/%d/consent", work.ID), nil, http.StatusOK, &work)
	if work.Published || work.Consent.State != store.PortfolioWithdrawn {
		t.Fatalf("withdrawn = %+v", work)
	}
	for _, other := range tc.portfolio().Works {
		if other.Visible {
			t.Fatalf("a work of the same case stays online: %+v", other)
		}
	}
	tc.deleteCase(finished.id)
	if state := tc.portfolio().Works[0].Consent.State; state != store.PortfolioWithdrawn {
		t.Fatalf("consent after the case is gone = %s", state)
	}
}

func TestPortfolioKeepsADeclineAfterTheCaseIsDeleted(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	finished := tc.finishedCase()
	work := tc.newWork(finished.id, workInput("信義區 28 坪", finished.after))
	tc.giveFeedback(finished.id, false)
	tc.deleteCase(finished.id)
	tc.publishWork(work.ID, store.PortfolioAgreementInput{}, http.StatusConflict)
	if state := tc.portfolio().Works[0].Consent.State; state != store.PortfolioWithdrawn {
		t.Fatalf("consent = %s", state)
	}
}

func TestPortfolioTextsStayAnonymous(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	finished := tc.finishedCase()
	refuse := func(change func(*store.PortfolioWorkInput)) {
		t.Helper()
		input := workInput("信義區 28 坪", finished.after)
		change(&input)
		tc.do(http.MethodPost, "/api/portfolio/works", store.PortfolioWorkCreateInput{CaseID: finished.id, PortfolioWorkInput: input}, http.StatusBadRequest, nil)
	}
	refuse(func(input *store.PortfolioWorkInput) { input.Title = "王宅翻新" })
	refuse(func(input *store.PortfolioWorkInput) { input.Story = "謝謝王雅婷的信任" })
	refuse(func(input *store.PortfolioWorkInput) { input.Story = "松仁路 100 號的老屋" })
	refuse(func(input *store.PortfolioWorkInput) { input.Items[0].Space = "0912-345-678" })
	refuse(func(input *store.PortfolioWorkInput) { input.District = "台北市信義區松仁路" })
	refuse(func(input *store.PortfolioWorkInput) { input.Title = " " })
	refuse(func(input *store.PortfolioWorkInput) { input.Items = nil })
	refuse(func(input *store.PortfolioWorkInput) { input.Styles = []string{"modern", "nordic", "cream", "luxury"} })
	other := tc.newCase("另一案")
	refuse(func(input *store.PortfolioWorkInput) {
		input.Items[0].Photo.CasePhotoID = tc.logDecodablePhoto(other, "2026-12-01")
	})
	if works := tc.portfolio().Works; len(works) != 0 {
		t.Fatalf("refused works were kept: %+v", works)
	}
}

func TestPortfolioPhotosComeFromUploadsAndOwnFinishedWork(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	uploaded := tc.uploadFileTo("/api/portfolio/photos", "image/jpeg", photographWithLocation(t, 2400, 1200), http.StatusCreated)
	tc.uploadFileTo("/api/portfolio/photos", "image/jpeg", []byte("\xff\xd8\xff not a picture"), http.StatusBadRequest)
	_, stored := tc.fetch(fmt.Sprintf("/api/portfolio/photos/%d", uploaded))
	config, err := jpeg.DecodeConfig(bytes.NewReader(stored))
	if err != nil || config.Width != 1920 || config.Height != 960 || bytes.Contains(stored, []byte("GPSCANARY")) {
		t.Fatalf("stored photo = %+v, %v", config, err)
	}
	saveInspiration := func(source string) int64 {
		id := tc.uploadFileTo("/api/inspiration-photos", "image/jpeg", slices.Concat(photographWithLocation(t, 30, 30), []byte(source)), http.StatusCreated)
		tc.addInspirations(store.InspirationBatchInput{PhotoIDs: []int64{id}, Source: source})
		return id
	}
	own, borrowed := saveInspiration(""), saveInspiration("設計雜誌")
	input := workInput("老屋改造")
	input.Items = []store.PortfolioItemInput{{Photo: store.PortfolioPhotoRef{ID: uploaded}}, {Photo: store.PortfolioPhotoRef{InspirationID: own}, Cover: true}}
	work := tc.newWork(0, input)
	if work.Items[1].InspirationID != own || work.CoverPhotoID != work.Items[1].PhotoID {
		t.Fatalf("work = %+v", work)
	}
	input.Items[1].Photo.InspirationID = borrowed
	tc.do(http.MethodPut, fmt.Sprintf("/api/portfolio/works/%d", work.ID), input, http.StatusBadRequest, nil)

	input.Items = []store.PortfolioItemInput{{Photo: store.PortfolioPhotoRef{ID: work.Items[1].PhotoID}, Space: "書房"}}
	tc.do(http.MethodPut, fmt.Sprintf("/api/portfolio/works/%d", work.ID), input, http.StatusOK, &work)
	if len(work.Items) != 1 || work.Items[0].Space != "書房" {
		t.Fatalf("after the edit = %+v", work)
	}
	tc.do(http.MethodGet, fmt.Sprintf("/api/portfolio/photos/%d", uploaded), nil, http.StatusNotFound, nil)

	many := workInput("太多照片")
	for id := range int64(store.MaxPortfolioPhotos + 1) {
		many.Items = append(many.Items, store.PortfolioItemInput{Photo: store.PortfolioPhotoRef{CasePhotoID: id + 1}})
	}
	tc.do(http.MethodPost, "/api/portfolio/works", store.PortfolioWorkCreateInput{PortfolioWorkInput: many}, http.StatusBadRequest, nil)
}

func TestPortfolioLinksForEveryoneAndForOneProspect(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	finished := tc.finishedCase()
	tc.giveFeedback(finished.id, true)
	tc.do(http.MethodPost, "/api/portfolio/sends", store.PortfolioSendInput{Label: "張小姐"}, http.StatusConflict, nil)
	older := tc.publishWork(tc.newWork(finished.id, workInput("客廳改造", finished.after)).ID, store.PortfolioAgreementInput{}, http.StatusOK)
	newer := tc.publishWork(tc.newWork(finished.id, workInput("餐廚合一", finished.finish[0])).ID, store.PortfolioAgreementInput{}, http.StatusOK)

	token := tc.portfolioLink()
	if again := tc.portfolioLink(); again != token {
		t.Fatal("the portfolio link changed by itself")
	}
	titles := func(token string) string {
		names := []string{}
		for _, work := range tc.sharedWorks(token).Works {
			names = append(names, work.Title)
		}
		return strings.Join(names, ",")
	}
	if got := titles(token); got != "餐廚合一,客廳改造" {
		t.Fatalf("order = %s", got)
	}
	tc.do(http.MethodPut, "/api/portfolio/order", store.PortfolioOrderInput{WorkIDs: []int64{older.ID}}, http.StatusConflict, nil)
	tc.do(http.MethodPut, "/api/portfolio/order", store.PortfolioOrderInput{WorkIDs: []int64{older.ID, newer.ID}}, http.StatusOK, nil)
	if got := titles(token); got != "客廳改造,餐廚合一" {
		t.Fatalf("order = %s", got)
	}

	var sent store.PortfolioLink
	tc.do(http.MethodPost, "/api/portfolio/sends", store.PortfolioSendInput{Label: "張小姐", WorkIDs: []int64{newer.ID}}, http.StatusOK, &sent)
	if sent.Name != "張小姐" || sent.IntakeID == 0 || titles(sent.Token) != "餐廚合一" {
		t.Fatalf("sent = %+v", sent)
	}
	if status := sharePhotoStatus(tc, sent.Token, older.CoverPhotoID); status != http.StatusNotFound {
		t.Fatalf("photo of a work left out: status %d", status)
	}
	view := tc.sharedWorks(sent.Token)
	if view.IntakeToken == "" || tc.sharedWorks(token).IntakeToken != "" {
		t.Fatalf("intake token = %q", view.IntakeToken)
	}
	tc.anonymous().do(http.MethodPut, "/api/share/"+view.IntakeToken+"/intake", intakeAnswers(), http.StatusOK, nil)
	if tc.sharedWorks(sent.Token).IntakeToken != "" {
		t.Fatal("the link still opens an answered questionnaire")
	}
	var again store.PortfolioLink
	tc.do(http.MethodPost, "/api/portfolio/sends", store.PortfolioSendInput{IntakeID: sent.IntakeID}, http.StatusOK, &again)
	if again.Token != sent.Token || titles(sent.Token) != "客廳改造,餐廚合一" {
		t.Fatalf("sent again = %+v", again)
	}
	overview := tc.portfolio()
	if overview.Link == nil || overview.Link.OpenCount != 1 || len(overview.Sends) != 1 || overview.Sends[0].OpenCount != 1 {
		t.Fatalf("overview = %+v", overview)
	}

	var reset store.PortfolioLink
	tc.do(http.MethodPost, "/api/portfolio/link/reset", nil, http.StatusOK, &reset)
	tc.anonymous().do(http.MethodGet, "/api/share/"+token, nil, http.StatusNotFound, nil)
	if status := sharePhotoStatus(tc, token, older.CoverPhotoID); status != http.StatusNotFound || titles(reset.Token) == "" {
		t.Fatalf("old link photo status %d", status)
	}
	tc.do(http.MethodDelete, "/api/portfolio/link", nil, http.StatusNoContent, nil)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/portfolio/sends/%d", sent.ID), nil, http.StatusNoContent, nil)
	for _, closed := range []string{reset.Token, sent.Token} {
		var answer errorResponse
		tc.anonymous().do(http.MethodGet, "/api/share/"+closed, nil, http.StatusNotFound, &answer)
		if !strings.Contains(answer.Message, "作品集") {
			t.Fatalf("closed link message = %q", answer.Message)
		}
	}
	if overview := tc.portfolio(); overview.Link != nil || len(overview.Sends) != 0 {
		t.Fatalf("overview after closing = %+v", overview)
	}
}

func TestPortfolioAsksAgainWhenTheClientOnlyAgreedToBeforeAndAfterPhotos(t *testing.T) {
	t.Parallel()
	env := newBackupTestEnv(t)
	tc := env.testClient
	tc.login()
	finished := tc.finishedCase()
	tc.giveFeedback(finished.id, true)
	if _, err := env.db.Exec(`UPDATE client_feedback SET consent_finish_photos = FALSE`); err != nil {
		t.Fatal(err)
	}
	work := tc.newWork(finished.id, workInput("信義區 28 坪", finished.after))
	if work.Consent.State != store.PortfolioNotAsked || tc.caseSource(finished.id).Consent.State != store.PortfolioNotAsked {
		t.Fatalf("consent = %+v", work.Consent)
	}
	tc.publishWork(work.ID, store.PortfolioAgreementInput{}, http.StatusConflict)
	if work = tc.publishWork(work.ID, agreedOnLine, http.StatusOK); !work.Visible {
		t.Fatalf("work = %+v", work)
	}
}

func TestPortfolioDraftRemembersWhoAgreedWithoutCountingAsConsent(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	finished := tc.finishedCase()
	input := workInput("信義區 28 坪", finished.after)
	unfinished := store.PortfolioAgreementInput{AgreedBy: " 王小姐 ", AgreedHow: "line"}
	input.AgreementDraft = &unfinished
	work := tc.newWork(finished.id, input)
	if work.Consent.State != store.PortfolioNotAsked || work.AgreementDraft == nil || *work.AgreementDraft != (store.PortfolioAgreementInput{AgreedBy: "王小姐", AgreedHow: "line"}) {
		t.Fatalf("draft = %+v, consent = %+v", work.AgreementDraft, work.Consent)
	}
	tc.publishWork(work.ID, store.PortfolioAgreementInput{}, http.StatusConflict)
	update := func(input store.PortfolioWorkInput, wantStatus int) store.PortfolioWork {
		var changed store.PortfolioWork
		tc.do(http.MethodPut, fmt.Sprintf("/api/portfolio/works/%d", work.ID), input, wantStatus, &changed)
		return changed
	}
	input.Items[0].Photo = store.PortfolioPhotoRef{ID: work.CoverPhotoID}
	input.AgreementDraft = nil
	if kept := update(input, http.StatusOK).AgreementDraft; kept == nil || kept.AgreedBy != "王小姐" {
		t.Fatalf("a save without the draft forgot it: %+v", kept)
	}
	input.AgreementDraft = &store.PortfolioAgreementInput{AgreedHow: "guess"}
	update(input, http.StatusBadRequest)
	input.AgreementDraft = &store.PortfolioAgreementInput{AgreedOn: "yesterday"}
	update(input, http.StatusBadRequest)
	if source := tc.caseSource(finished.id); source.Consent.State != store.PortfolioNotAsked {
		t.Fatalf("the case counts a draft as consent: %+v", source.Consent)
	}

	*tc.clock = tc.clock.Add(time.Hour)
	tc.giveFeedback(finished.id, false)
	if declined := tc.portfolio().Works[0]; declined.Consent.State != store.PortfolioDeclined || declined.AgreementDraft != nil {
		t.Fatalf("a draft from before the client declined comes back: %+v", declined)
	}
	*tc.clock = tc.clock.Add(48 * time.Hour)
	later := store.PortfolioAgreementInput{AgreedBy: "王小姐", AgreedOn: "2026-12-15", AgreedHow: "phone"}
	input.AgreementDraft = &later
	if work = update(input, http.StatusOK); work.AgreementDraft == nil || *work.AgreementDraft != later || work.Consent.State != store.PortfolioDeclined {
		t.Fatalf("a newer draft = %+v", work)
	}
	if work = tc.publishWork(work.ID, later, http.StatusOK); work.AgreementDraft != nil || !work.Visible {
		t.Fatalf("published = %+v", work)
	}
	tc.do(http.MethodDelete, fmt.Sprintf("/api/portfolio/works/%d/consent", work.ID), nil, http.StatusOK, &work)
	if work.AgreementDraft != nil || work.Consent.State != store.PortfolioWithdrawn {
		t.Fatalf("withdrawn = %+v", work)
	}
}

func TestPortfolioMarksAPhotoFromBeforeTheWork(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	finished := tc.finishedCase()
	tc.giveFeedback(finished.id, true)
	input := workInput("信義區 28 坪", finished.before, finished.after)
	input.Items[0].IsBefore = true
	work := tc.newWork(finished.id, input)
	if len(work.Items) != 2 || !work.Items[0].IsBefore || work.Items[1].IsBefore || work.CoverPhotoID != work.Items[1].PhotoID {
		t.Fatalf("work = %+v", work)
	}
	tc.publishWork(work.ID, store.PortfolioAgreementInput{}, http.StatusOK)
	if items := tc.sharedWorks(tc.portfolioLink()).Works[0].Items; !items[0].IsBefore || items[1].IsBefore {
		t.Fatalf("shared = %+v", items)
	}
	refuse := func(change func(*store.PortfolioWorkInput)) {
		t.Helper()
		refused := workInput("信義區 28 坪", finished.before, finished.after)
		refused.Items[0].IsBefore = true
		change(&refused)
		tc.do(http.MethodPost, "/api/portfolio/works", store.PortfolioWorkCreateInput{CaseID: finished.id, PortfolioWorkInput: refused}, http.StatusBadRequest, nil)
	}
	refuse(func(input *store.PortfolioWorkInput) { input.Items[0].Cover = true })
	refuse(func(input *store.PortfolioWorkInput) { input.Items = input.Items[:1] })
	refuse(func(input *store.PortfolioWorkInput) {
		input.Items[0].Before = &store.PortfolioPhotoRef{CasePhotoID: finished.finish[0]}
	})

	input.Items = []store.PortfolioItemInput{{Photo: store.PortfolioPhotoRef{ID: work.Items[1].PhotoID}, Before: &store.PortfolioPhotoRef{ID: work.Items[0].PhotoID}}}
	var paired store.PortfolioWork
	tc.do(http.MethodPut, fmt.Sprintf("/api/portfolio/works/%d", work.ID), input, http.StatusOK, &paired)
	if len(paired.Items) != 1 || paired.Items[0].BeforePhotoID == 0 || paired.Items[0].IsBefore {
		t.Fatalf("paired = %+v", paired)
	}
}

func TestIntakesSayWhetherTheProspectOpenedThePortfolio(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	finished := tc.finishedCase()
	tc.giveFeedback(finished.id, true)
	tc.publishWork(tc.newWork(finished.id, workInput("客廳改造", finished.after)).ID, store.PortfolioAgreementInput{}, http.StatusOK)
	tc.do(http.MethodPost, "/api/client-intakes", store.ClientIntakeCreateInput{Label: "沒傳過"}, http.StatusCreated, nil)
	var sent store.PortfolioLink
	tc.do(http.MethodPost, "/api/portfolio/sends", store.PortfolioSendInput{Label: "張小姐"}, http.StatusOK, &sent)
	portfolioOf := func(label string) *store.PortfolioLink {
		t.Helper()
		var intakes []store.ClientIntake
		tc.do(http.MethodGet, "/api/client-intakes", nil, http.StatusOK, &intakes)
		index := slices.IndexFunc(intakes, func(intake store.ClientIntake) bool { return intake.Label == label })
		return intakes[index].Portfolio
	}
	if portfolioOf("沒傳過") != nil {
		t.Fatal("a prospect without the portfolio shows one")
	}
	if link := portfolioOf("張小姐"); link == nil || link.Token != sent.Token || link.LastOpenedAt != nil {
		t.Fatalf("sent = %+v", link)
	}
	tc.sharedWorks(sent.Token)
	if link := portfolioOf("張小姐"); link.OpenCount != 1 || link.LastOpenedAt == nil {
		t.Fatalf("opened = %+v", link)
	}
	tc.do(http.MethodDelete, fmt.Sprintf("/api/portfolio/sends/%d", sent.ID), nil, http.StatusNoContent, nil)
	if portfolioOf("張小姐") != nil {
		t.Fatal("a closed link is still listed")
	}
}
