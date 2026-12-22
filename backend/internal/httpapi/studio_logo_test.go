package httpapi

import (
	"bytes"
	"encoding/base64"
	"fmt"
	"image"
	"image/color"
	"image/jpeg"
	"image/png"
	"io"
	"mime/multipart"
	"net/http"
	"net/textproto"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
	"github.com/Jyunlion/interior_design/backend/internal/storetest"
)

const transparentWebP = "UklGRlIAAABXRUJQVlA4TEUAAAAvJ8AEEA8wXuMwV/Mf8GBU21aVw4ghEYjyokk0orwIBnCt418jRPR/AnibAWwW0MrQxtROarDq8lNqMLUztIFW2CyQwT0A"

func logoPNG(t *testing.T, width, height int, transparent bool) []byte {
	t.Helper()
	logo := image.NewNRGBA(image.Rect(0, 0, width, height))
	for y := range height {
		for x := range width {
			if transparent && x < width/2 {
				continue
			}
			logo.Set(x, y, color.NRGBA{R: 14, G: 94, B: 87, A: 255})
		}
	}
	var buffer bytes.Buffer
	if err := png.Encode(&buffer, logo); err != nil {
		t.Fatal(err)
	}
	return buffer.Bytes()
}

func (tc *testClient) uploadLogo(contentType string, content []byte, wantStatus int) *store.StudioLogo {
	tc.t.Helper()
	var buffer bytes.Buffer
	writer := multipart.NewWriter(&buffer)
	header := textproto.MIMEHeader{}
	header.Set("Content-Disposition", `form-data; name="logo"; filename="logo"`)
	header.Set("Content-Type", contentType)
	part, err := writer.CreatePart(header)
	if err != nil {
		tc.t.Fatal(err)
	}
	_, _ = part.Write(content)
	_ = writer.Close()
	request, err := http.NewRequest(http.MethodPut, tc.server.URL+"/api/studio/logo", &buffer)
	if err != nil {
		tc.t.Fatal(err)
	}
	request.Header.Set("Content-Type", writer.FormDataContentType())
	var response studioLogoResponse
	tc.send(request, wantStatus, &response)
	return response.Logo
}

func (tc *testClient) fetchLogo(version string, wantStatus int) ([]byte, http.Header) {
	tc.t.Helper()
	response, err := tc.client.Get(tc.server.URL + "/api/studio-logo/" + version)
	if err != nil {
		tc.t.Fatal(err)
	}
	defer func() { _ = response.Body.Close() }()
	body, err := io.ReadAll(response.Body)
	if err != nil {
		tc.t.Fatal(err)
	}
	if response.StatusCode != wantStatus {
		tc.t.Fatalf("GET logo: status %d, want %d, body %s", response.StatusCode, wantStatus, body)
	}
	return body, response.Header
}

func (tc *testClient) sharedLogo(token string) *store.StudioLogo {
	tc.t.Helper()
	var view struct {
		Logo *store.StudioLogo `json:"logo"`
	}
	tc.anonymous().do(http.MethodGet, "/api/share/"+token, nil, http.StatusOK, &view)
	return view.Logo
}

func TestStudioLogoIsResizedKeepsTransparencyAndIsPublic(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.uploadLogo("image/png", logoPNG(t, 10, 10, true), http.StatusUnauthorized)
	tc.login()
	var none studioLogoResponse
	tc.do(http.MethodGet, "/api/studio/logo", nil, http.StatusOK, &none)
	if none.Logo != nil {
		t.Fatalf("logo = %+v, want none before upload", none.Logo)
	}

	saved := tc.uploadLogo("image/png", logoPNG(t, 1600, 400, true), http.StatusOK)
	if saved.Width != 512 || saved.Height != 128 {
		t.Errorf("size = %dx%d, want 512x128", saved.Width, saved.Height)
	}
	body, header := tc.anonymous().fetchLogo(saved.Version, http.StatusOK)
	if header.Get("Cache-Control") != hashedAssetCacheControl || header.Get("Content-Type") != "image/png" || header.Get("X-Content-Type-Options") != "nosniff" {
		t.Errorf("headers = %v", header)
	}
	decoded, err := png.Decode(bytes.NewReader(body))
	if err != nil {
		t.Fatal(err)
	}
	if _, _, _, alpha := decoded.At(0, 0).RGBA(); alpha != 0 {
		t.Errorf("alpha = %d, want the transparent corner kept", alpha)
	}

	webP, err := base64.StdEncoding.DecodeString(transparentWebP)
	if err != nil {
		t.Fatal(err)
	}
	fromWebP := tc.uploadLogo("image/webp", webP, http.StatusOK)
	if _, header := tc.fetchLogo(fromWebP.Version, http.StatusOK); header.Get("Content-Type") != "image/png" {
		t.Errorf("webp logo served as %q, want png so Excel can show it", header.Get("Content-Type"))
	}
	_, header = tc.fetchLogo(saved.Version, http.StatusNotFound)
	if header.Get("Cache-Control") != "no-store" {
		t.Errorf("replaced logo cache = %q, want no-store", header.Get("Cache-Control"))
	}
}

func TestStudioLogoRejectsOtherFiles(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	tc.uploadLogo("image/svg+xml", []byte(`<svg xmlns="http://www.w3.org/2000/svg"/>`), http.StatusBadRequest)
	tc.uploadLogo("image/png", []byte(`<svg xmlns="http://www.w3.org/2000/svg"/>`), http.StatusBadRequest)
	tc.uploadLogo("image/png", []byte("\x89PNG\r\n\x1a\nbroken"), http.StatusBadRequest)
	tc.uploadLogo("image/jpeg", append([]byte("\xff\xd8\xff"), make([]byte, store.MaxStudioLogoBytes)...), http.StatusBadRequest)
	tc.fetchLogo("not-a-version", http.StatusNotFound)
}

func TestStudioLogoShowsOnClientLinksRightAwayButNotOnCrewLinks(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.caseWithConfirmedQuote(100000)
	var progress, peer, crewSchedule shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &progress)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/peer-link", caseID), nil, http.StatusOK, &peer)
	var contact store.CrewContact
	tc.do(http.MethodPost, "/api/crew-contacts", store.CrewContactInput{Name: "阿明"}, http.StatusCreated, &contact)
	tc.do(http.MethodPost, fmt.Sprintf("/api/crew-contacts/%d/schedule-link", contact.ID), nil, http.StatusOK, &crewSchedule)
	intake := tc.newIntake("王小姐", "")
	clientTokens := []string{progress.Token, intake.Token}
	otherTokens := []string{peer.Token, crewSchedule.Token, tc.crewLink(caseID, "水電")}

	for _, token := range append(clientTokens, otherTokens...) {
		if logo := tc.sharedLogo(token); logo != nil {
			t.Fatalf("logo = %+v before upload, want none", logo)
		}
	}
	first := tc.uploadLogo("image/png", logoPNG(t, 40, 20, false), http.StatusOK)
	second := tc.uploadLogo("image/png", logoPNG(t, 60, 20, false), http.StatusOK)
	if first.Version == second.Version {
		t.Fatal("a replaced logo must get a new address")
	}
	for _, token := range clientTokens {
		if logo := tc.sharedLogo(token); logo == nil || *logo != *second {
			t.Errorf("client logo = %+v, want %+v", logo, second)
		}
	}
	for _, token := range otherTokens {
		if logo := tc.sharedLogo(token); logo != nil {
			t.Errorf("logo = %+v on a crew or peer link, want none", logo)
		}
	}
	tc.do(http.MethodDelete, "/api/studio/logo", nil, http.StatusOK, nil)
	for _, token := range clientTokens {
		if logo := tc.sharedLogo(token); logo != nil {
			t.Errorf("logo = %+v after removal, want none", logo)
		}
	}
	tc.fetchLogo(second.Version, http.StatusNotFound)
}

func TestStudioLogoIsInQuoteAndChangeOrderExcel(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.caseWithConfirmedQuote(100000)
	var quotes []store.Quote
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/quotes", caseID), nil, http.StatusOK, &quotes)
	order := tc.approvedChangeOrder(caseID, "加做書櫃", 1000, 12000)
	paths := []string{fmt.Sprintf("/api/quotes/%d/quote.xlsx", quotes[0].ID), fmt.Sprintf("/api/change-orders/%d/change-order.xlsx", order.ID)}
	pictureCells := func(path string) []string {
		file, _, _ := tc.downloadXLSX(path)
		cells, err := file.GetPictureCells(file.GetSheetList()[0])
		if err != nil {
			t.Fatal(err)
		}
		return cells
	}
	for _, path := range paths {
		if cells := pictureCells(path); len(cells) != 0 {
			t.Errorf("%s has pictures at %v without a logo", path, cells)
		}
	}
	tc.uploadLogo("image/png", logoPNG(t, 300, 100, true), http.StatusOK)
	for _, path := range paths {
		if cells := pictureCells(path); len(cells) != 1 || !strings.HasSuffix(cells[0], "1") {
			t.Errorf("%s has pictures at %v, want one in the first row", path, cells)
		}
	}
}

func TestStudioLogoSurvivesCleanupAndRestore(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	var photo bytes.Buffer
	if err := jpeg.Encode(&photo, image.NewGray(image.Rect(0, 0, 80, 40)), nil); err != nil {
		t.Fatal(err)
	}
	saved := tc.uploadLogo("image/jpeg", photo.Bytes(), http.StatusOK)
	want, _ := tc.fetchLogo(saved.Version, http.StatusOK)
	*tc.clock = tc.clock.Add(2 * store.StaleShareUploadAge)
	if _, err := tc.store.PruneStaleShareUploads(t.Context()); err != nil {
		t.Fatal(err)
	}
	tc.fetchLogo(saved.Version, http.StatusOK)

	target := storetest.Open(t)
	if _, err := target.RestoreTables(t.Context(), backupTablesOf(t, tc.rawExport()), true); err != nil {
		t.Fatal(err)
	}
	restored, err := target.StudioLogoFileByVersion(t.Context(), saved.Version)
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(restored.Content, want) {
		t.Error("restored logo differs from the uploaded one")
	}
}
