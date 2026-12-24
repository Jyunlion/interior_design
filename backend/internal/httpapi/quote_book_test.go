package httpapi

import (
	"encoding/json"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type quoteBookPage struct {
	*testClient
	caseID int64
	token  string
}

func newQuoteBookPage(t *testing.T) quoteBookPage {
	t.Helper()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	quote := tc.draftQuoteVersion(caseID, itemIn("客廳", item("油漆", "乳膠漆", "坪", 14500, 1200)), itemIn("主 浴", item("水電", "龍頭安裝", "式", 1000, 3000)), item("清潔", "細清", "式", 1000, 9000))
	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/send", quote.ID), nil, http.StatusOK, &quote)
	return quoteBookPage{testClient: tc, caseID: caseID, token: quote.ShareToken}
}

func (p quoteBookPage) material(location, name string) (store.Selection, int64) {
	p.t.Helper()
	photo := p.uploadPhoto(p.caseID).ID
	return p.addSelection(p.caseID, store.SelectionInput{Location: location, Item: name, Spec: "霧面", Note: "內部備註", PhotoIDs: []int64{photo}}), photo
}

func (p quoteBookPage) expectSamples(when string, want ...store.QuoteSample) {
	p.t.Helper()
	got := p.anonymous().shareView(p.token).QuoteBook.Samples
	if !slices.Equal(got, want) {
		p.t.Fatalf("%s: samples = %+v, want %+v", when, got, want)
	}
}

func (p quoteBookPage) opens(photoID int64, status int, when string) {
	p.t.Helper()
	if got, _ := p.anonymous().shareGet(fmt.Sprintf("/api/share/%s/photos/%d", p.token, photoID)); got != status {
		p.t.Fatalf("%s: photo %d answers %d, want %d", when, photoID, got, status)
	}
}

func TestQuoteLinkOpensWithTheChosenSchemeOfTheSameRooms(t *testing.T) {
	t.Parallel()
	p := newQuoteBookPage(t)
	wood, white := p.uploadPhoto(p.caseID).ID, p.uploadPhoto(p.caseID).ID
	proposal := p.sentProposal(p.caseID, proposalInput(proposalOption("木質", wood), proposalOption("純白", white)))
	if book := p.anonymous().shareView(p.token).QuoteBook; book.Photo != nil || len(book.Samples) != 0 {
		t.Fatalf("before the client chose: %+v", book)
	}
	p.opens(white, http.StatusNotFound, "before the client chose")
	p.chooseOption(proposal, 1)
	if photo := p.anonymous().shareView(p.token).QuoteBook.Photo; photo == nil || *photo != (store.ClientPhoto{ID: white, Source: store.ClientPhotoScheme, Label: "純白"}) {
		t.Fatalf("cover = %+v", photo)
	}
	p.expectSamples("after the client chose", store.QuoteSample{Space: "客廳", PhotoID: white, State: store.SampleScheme, Name: "純白"})
	p.opens(white, http.StatusOK, "after the client chose")
	p.opens(wood, http.StatusNotFound, "the scheme passed over")
	p.do(http.MethodPut, fmt.Sprintf("/api/cases/%d/client-photo", p.caseID), map[string]any{"photoId": 0}, http.StatusOK, nil)
	if photo := p.anonymous().shareView(p.token).QuoteBook.Photo; photo != nil {
		t.Fatalf("the designer chose no picture, the client sees %+v", photo)
	}
}

func TestQuoteLinkShowsOnlyMaterialsTheClientMaySee(t *testing.T) {
	t.Parallel()
	p := newQuoteBookPage(t)
	paint, paintPhoto := p.material("客廳", "牆面漆")
	_, tapPhoto := p.material("主浴", "龍頭")
	_, otherPhoto := p.material("書房", "書桌")
	bare := p.addSelection(p.caseID, store.SelectionInput{Location: "客廳", Item: "窗簾", Spec: "米白"})
	receipt := p.uploadPhoto(p.caseID).ID
	p.expectSamples("before the selections are sent")
	p.opens(paintPhoto, http.StatusNotFound, "before the selections are sent")

	p.sentShareLink("/api/cases/%d/selections-link", p.caseID)
	proposed := func(space, name string, photoID int64) store.QuoteSample {
		return store.QuoteSample{Space: space, PhotoID: photoID, State: store.SampleProposed, Name: name, Spec: "霧面"}
	}
	p.expectSamples("after sending them", proposed("客廳", "牆面漆", paintPhoto), proposed("主 浴", "龍頭", tapPhoto))
	p.confirmSelections(p.caseID, paint.ID, bare.ID)
	agreed := proposed("客廳", "牆面漆", paintPhoto)
	agreed.State = store.SampleAgreed
	p.expectSamples("after the client answered", agreed, proposed("主 浴", "龍頭", tapPhoto))
	p.opens(paintPhoto, http.StatusOK, "agreed")
	p.opens(tapPhoto, http.StatusOK, "proposed")
	for name, photoID := range map[string]int64{"a room outside the quote": otherPhoto, "a loose upload": receipt} {
		p.opens(photoID, http.StatusNotFound, name)
	}
	body, err := json.Marshal(p.anonymous().shareView(p.token).QuoteBook)
	if err != nil || strings.Contains(string(body), "內部備註") {
		t.Fatalf("quote book = %s, %v", body, err)
	}
}
