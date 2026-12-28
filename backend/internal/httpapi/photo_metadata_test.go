package httpapi

import (
	"bytes"
	"encoding/base64"
	"fmt"
	"net/http"
	"regexp"
	"slices"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/photometa/photometatest"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

var shareReadRoutePattern = regexp.MustCompile(`"GET (/api/share/\{token\}[^"]*)"`)

var shareReadsWithoutImages = []string{
	"/api/share/{token}",
	"/api/share/{token}/todos",
	"/api/share/{token}/closing",
	"/api/share/{token}/final",
	"/api/share/{token}/schedule.ics",
	"/api/share/{token}/calendar.ics",
	"/api/share/{token}/appointments/{id}/calendar.ics",
}

type sharedImage struct {
	route    string
	path     string
	original string
}

func (tc *testClient) sharedDocumentImages(caseID int64, sample photometatest.Sample) []sharedImage {
	tc.t.Helper()
	var progress, latest shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &progress)
	drawing := tc.uploadDocument(caseID, map[string]string{"title": "平面圖", "category": "drawing"}, sample.ContentType, string(sample.Data), http.StatusCreated)
	tc.do(http.MethodPost, fmt.Sprintf("/api/documents/%d/link", drawing.ID), nil, http.StatusOK, &latest)
	file := fmt.Sprintf("/api/share/%s/documents/%d", progress.Token, drawing.ID)
	original := fmt.Sprintf("/api/documents/%d/file", drawing.ID)
	const single, listed = "/api/share/{token}/document", "/api/share/{token}/documents/{id}"
	images := []sharedImage{
		{listed, file, original},
		{listed, file + "?size=plan", original},
		{listed, file + "?size=thumb", original},
		{single, "/api/share/" + latest.Token + "/document", original},
	}
	if sample.ContentType != "image/webp" {
		pdf := tc.uploadDocument(caseID, map[string]string{"title": "PDF", "category": "drawing"}, "application/pdf", "%PDF-1.7", http.StatusCreated)
		tc.savePlanImage(pdf.ID, 1, sample.ContentType, string(sample.Data), http.StatusOK)
		images = append(images, sharedImage{listed, fmt.Sprintf("/api/share/%s/documents/%d?size=plan", progress.Token, pdf.ID), fmt.Sprintf("/api/documents/%d/file?size=plan", pdf.ID)})
	}
	return images
}

func (tc *testClient) sharedSignature(caseID int64, sample photometatest.Sample) []sharedImage {
	tc.t.Helper()
	drawing := tc.uploadDocument(caseID, map[string]string{"title": "要簽的圖", "category": "drawing"}, "application/pdf", "%PDF-1.7", http.StatusCreated)
	token := tc.requestDrawingApproval(drawing.ID, http.StatusOK)
	signature := "data:image/png;base64," + base64.StdEncoding.EncodeToString(sample.Data)
	tc.anonymous().do(http.MethodPost, "/api/share/"+token+"/confirm", map[string]string{"name": "王先生", "signature": signature}, http.StatusOK, nil)
	var quote store.Quote
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/quotes", caseID), nil, http.StatusCreated, &quote)
	tc.do(http.MethodPut, fmt.Sprintf("/api/quotes/%d", quote.ID), map[string]any{"items": []map[string]any{item("水電", "配線", "式", 1000, 80000)}}, http.StatusOK, &quote)
	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/send", quote.ID), nil, http.StatusOK, &quote)
	tc.anonymous().do(http.MethodPost, "/api/share/"+quote.ShareToken+"/confirm", map[string]string{"name": "王先生", "signature": signature}, http.StatusOK, nil)
	return []sharedImage{
		{"/api/share/{token}/signature", "/api/share/" + token + "/signature", fmt.Sprintf("/api/signatures/drawing/%d", drawing.ID)},
		{"/api/share/{token}/signatures/{kind}/{id}", fmt.Sprintf("/api/share/%s/signatures/quote/%d", tc.sharedProgressToken(caseID), quote.ID), fmt.Sprintf("/api/signatures/quote/%d", quote.ID)},
	}
}

func (tc *testClient) sharedFixedPhoto(caseID int64, sample photometatest.Sample) sharedImage {
	tc.t.Helper()
	defect := tc.punchItem(caseID, store.PunchItemInput{Location: "客廳", Description: "刮傷", Trade: "木作"})
	base := fmt.Sprintf("/api/share/%s/punch-items/%d", tc.dispatchPunch(caseID, "木作").Token, defect.ID)
	fixed := tc.uploadFileTo(base+"/photos", sample.ContentType, sample.Data, http.StatusCreated)
	tc.anonymous().do(http.MethodPost, base+"/fix", store.PunchFixInput{Name: "阿木", PhotoIDs: []int64{fixed}}, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/punch-items/%d/fixed", defect.ID), nil, http.StatusOK, nil)
	var acceptance shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/acceptance-link", caseID), nil, http.StatusOK, &acceptance)
	return sharedImage{route: "/api/share/{token}/photos/{id}", path: fmt.Sprintf("/api/share/%s/photos/%d", acceptance.Token, fixed), original: fmt.Sprintf("/api/photos/%d", fixed)}
}

func (tc *testClient) sharedReportPhoto(caseID int64, sample photometatest.Sample) sharedImage {
	tc.t.Helper()
	token := tc.acceptanceToken(caseID)
	photo := tc.uploadFileTo("/api/share/"+token+"/photos", sample.ContentType, sample.Data, http.StatusCreated)
	tc.anonymous().do(http.MethodPost, "/api/share/"+token+"/defect-reports", store.DefectReportInput{Name: "王先生", Description: "刮傷", PhotoIDs: []int64{photo}}, http.StatusCreated, nil)
	return sharedImage{route: "/api/share/{token}/photos/{id}", path: fmt.Sprintf("/api/share/%s/photos/%d", token, photo), original: fmt.Sprintf("/api/photos/%d", photo)}
}

func (tc *testClient) sharedImages(sample photometatest.Sample) []sharedImage {
	tc.t.Helper()
	caseID := tc.newCase("照片裡的位置 " + sample.ContentType)
	photo := tc.uploadFileTo(fmt.Sprintf("/api/cases/%d/photos", caseID), sample.ContentType, sample.Data, http.StatusCreated)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/site-logs", caseID), store.SiteLogInput{LogDate: "2026-12-02", Summary: "現場", PhotoIDs: []int64{photo}}, http.StatusCreated, nil)
	shared, original := fmt.Sprintf("/api/share/%s/photos/%d", tc.sharedProgressToken(caseID), photo), fmt.Sprintf("/api/photos/%d", photo)
	const route = "/api/share/{token}/photos/{id}"
	images := []sharedImage{{route, shared, original}, {route, shared + "?size=thumb", original}, {route, shared + "?size=screen", original}}

	intake := tc.newIntake("", "")
	intakePhoto := tc.uploadFileTo("/api/share/"+intake.Token+"/intake-photos", sample.ContentType, sample.Data, http.StatusCreated)
	images = append(images, sharedImage{"/api/share/{token}/intake-photos/{id}", fmt.Sprintf("/api/share/%s/intake-photos/%d", intake.Token, intakePhoto), fmt.Sprintf("/api/client-intake-photos/%d", intakePhoto)})

	images = append(images, tc.sharedFixedPhoto(caseID, sample), tc.sharedReportPhoto(caseID, sample))
	if sample.ContentType != "image/heic" {
		images = append(images, tc.sharedDocumentImages(caseID, sample)...)
		work := tc.newWork(caseID, workInput("作品", photo))
		tc.publishWork(work.ID, store.PortfolioAgreementInput{AgreedBy: "王先生", AgreedOn: "2026-12-01", AgreedHow: "line"}, http.StatusOK)
		images = append(images, sharedImage{route: "/api/share/{token}/portfolio-photos/{id}", path: fmt.Sprintf("/api/share/%s/portfolio-photos/%d", tc.portfolioLink(), work.CoverPhotoID)})
	}
	if sample.ContentType == "image/png" {
		images = append(images, tc.sharedSignature(caseID, sample)...)
	}
	return images
}

func TestSharedImagesNeverTellWhereTheyWereTaken(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	visitor := tc.anonymous()
	covered := map[string]bool{}
	for _, sample := range photometatest.Samples() {
		for _, shared := range tc.sharedImages(sample) {
			covered[shared.route] = true
			contentType, body := visitor.fetch(shared.path)
			if !strings.HasPrefix(contentType, "image/") || len(body) == 0 {
				t.Errorf("%s %s: %d bytes of %s", sample.ContentType, shared.route, len(body), contentType)
			}
			if bytes.Contains(body, []byte(photometatest.Place)) {
				t.Errorf("%s %s still tells where it was taken", sample.ContentType, shared.path)
			}
			if shared.original == "" {
				continue
			}
			if _, kept := tc.fetch(shared.original); !bytes.Equal(kept, sample.Data) {
				t.Errorf("%s: the designer's original at %s changed", sample.ContentType, shared.original)
			}
		}
	}
	for _, match := range shareReadRoutePattern.FindAllStringSubmatch(productionSources(t), -1) {
		if route := match[1]; covered[route] == slices.Contains(shareReadsWithoutImages, route) {
			t.Errorf("%s must be fetched by this test or listed in shareReadsWithoutImages", route)
		}
	}
}

func TestStudioLogoHasNoMetadata(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	for _, sample := range photometatest.Samples()[:3] {
		logo := tc.uploadLogo(sample.ContentType, sample.Data, http.StatusOK)
		if _, body := tc.anonymous().fetch("/api/studio-logo/" + logo.Version); bytes.Contains(body, []byte(photometatest.Place)) {
			t.Errorf("%s logo still tells where it was taken", sample.ContentType)
		}
	}
}

func TestUnreadablePhotoIsNotShared(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("壞掉的照片")
	broken := []byte("\xff\xd8\xff " + photometatest.Place)
	photo := tc.uploadFileTo(fmt.Sprintf("/api/cases/%d/photos", caseID), "image/jpeg", broken, http.StatusCreated)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/site-logs", caseID), store.SiteLogInput{LogDate: "2026-12-02", Summary: "現場", PhotoIDs: []int64{photo}}, http.StatusCreated, nil)
	response := tc.anonymous().raw(http.MethodGet, fmt.Sprintf("/api/share/%s/photos/%d", tc.sharedProgressToken(caseID), photo))
	if response.StatusCode != http.StatusNotFound || bytes.Contains(response.Body, []byte(photometatest.Place)) || response.Header.Get("Cache-Control") != "no-store" || response.Header.Get("Content-Disposition") != "" {
		t.Errorf("shared broken photo: status %d, headers %v, body %q", response.StatusCode, response.Header, response.Body)
	}
	if _, kept := tc.fetch(fmt.Sprintf("/api/photos/%d", photo)); !bytes.Equal(kept, broken) {
		t.Error("the designer should still get the stored file")
	}
}
