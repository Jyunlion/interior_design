package httpapi

import (
	"bytes"
	"fmt"
	"image"
	"image/color"
	"image/jpeg"
	"image/png"
	"mime/multipart"
	"net/http"
	"net/textproto"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func encodedPNG(t *testing.T, width, height int) []byte {
	t.Helper()
	img := image.NewRGBA(image.Rect(0, 0, width, height))
	for x := range width {
		img.Set(x, x%height, color.RGBA{R: 200, A: 255})
	}
	var encoded bytes.Buffer
	if err := png.Encode(&encoded, img); err != nil {
		t.Fatal(err)
	}
	return encoded.Bytes()
}

func (tc *testClient) uploadPNG(caseID int64, width, height int) store.Photo {
	tc.t.Helper()
	var photo store.Photo
	tc.sendPNGTo(fmt.Sprintf("/api/cases/%d/photos", caseID), width, height, &photo)
	return photo
}

func (tc *testClient) sendPNG(path string, width, height int) map[string]int64 {
	tc.t.Helper()
	var uploaded map[string]int64
	tc.sendPNGTo(path, width, height, &uploaded)
	return uploaded
}

func (tc *testClient) sendPNGTo(path string, width, height int, uploaded any) {
	tc.t.Helper()
	encoded := encodedPNG(tc.t, width, height)
	var body bytes.Buffer
	writer := multipart.NewWriter(&body)
	header := textproto.MIMEHeader{}
	header.Set("Content-Disposition", `form-data; name="photo"; filename="wall.png"`)
	header.Set("Content-Type", "image/png")
	part, err := writer.CreatePart(header)
	if err != nil {
		tc.t.Fatal(err)
	}
	_, _ = part.Write(encoded)
	_ = writer.Close()
	request, err := http.NewRequest(http.MethodPost, tc.server.URL+path, &body)
	if err != nil {
		tc.t.Fatal(err)
	}
	request.Header.Set("Content-Type", writer.FormDataContentType())
	tc.send(request, http.StatusCreated, uploaded)
}

func (tc *testClient) fetch(path string) (string, []byte) {
	tc.t.Helper()
	response, err := tc.client.Get(tc.server.URL + path)
	if err != nil {
		tc.t.Fatal(err)
	}
	defer func() { _ = response.Body.Close() }()
	if response.StatusCode != http.StatusOK {
		tc.t.Fatalf("GET %s: status %d", path, response.StatusCode)
	}
	var body bytes.Buffer
	_, _ = body.ReadFrom(response.Body)
	return response.Header.Get("Content-Type"), body.Bytes()
}

func TestPhotoThumbnailIsSmallJPEG(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "縮圖"}, http.StatusCreated, &c)
	photo := tc.uploadPNG(c.ID, 1200, 600)

	contentType, data := tc.fetch(fmt.Sprintf("/api/photos/%d?size=thumb", photo.ID))
	if contentType != "image/jpeg" {
		t.Fatalf("thumb content type = %q", contentType)
	}
	thumb, err := jpeg.Decode(bytes.NewReader(data))
	if err != nil {
		t.Fatal(err)
	}
	if thumb.Bounds().Dx() != 480 || thumb.Bounds().Dy() != 240 {
		t.Errorf("thumb size = %v, want 480x240", thumb.Bounds())
	}
	_, again := tc.fetch(fmt.Sprintf("/api/photos/%d?size=thumb", photo.ID))
	if !bytes.Equal(data, again) {
		t.Error("second thumbnail request should return the stored thumbnail")
	}
	contentType, _ = tc.fetch(fmt.Sprintf("/api/photos/%d", photo.ID))
	if contentType != "image/png" {
		t.Errorf("full size content type = %q", contentType)
	}
}

func TestPhotoScreenSizeFillsAPhone(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("手機大圖")
	photo := tc.uploadPNG(caseID, 1600, 800)
	path := fmt.Sprintf("/api/photos/%d", photo.ID)

	contentType, data := tc.fetch(path + "?size=screen")
	screen, err := jpeg.Decode(bytes.NewReader(data))
	if err != nil || contentType != "image/jpeg" {
		t.Fatalf("screen size type %q, error %v", contentType, err)
	}
	if screen.Bounds().Dx() != 1280 || screen.Bounds().Dy() != 640 {
		t.Errorf("screen size = %v, want 1280x640", screen.Bounds())
	}
	_, thumb := tc.fetch(path + "?size=thumb")
	if len(thumb) >= len(data) {
		t.Errorf("thumb has %d bytes, screen size %d", len(thumb), len(data))
	}
	if contentType, _ := tc.fetch(path + "?size=huge"); contentType != "image/png" {
		t.Errorf("unknown size type = %q, want the original", contentType)
	}
}

func TestSmallPhotoIsServedAsIs(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "小圖"}, http.StatusCreated, &c)
	photo := tc.uploadPNG(c.ID, 300, 200)
	contentType, _ := tc.fetch(fmt.Sprintf("/api/photos/%d?size=thumb", photo.ID))
	if contentType != "image/png" {
		t.Errorf("small photo thumb content type = %q, want the original png", contentType)
	}
}

func TestPhotoThumbnailFallsBackToOriginal(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "無法解碼"}, http.StatusCreated, &c)
	broken := []byte("\xff\xd8\xff not a picture")
	photo := tc.uploadFileTo(fmt.Sprintf("/api/cases/%d/photos", c.ID), "image/jpeg", broken, http.StatusCreated)
	contentType, data := tc.fetch(fmt.Sprintf("/api/photos/%d?size=thumb", photo))
	if contentType != "image/jpeg" || !bytes.Equal(data, broken) {
		t.Errorf("fallback = %q %q", contentType, data)
	}
}

func TestCrewDrawingThumbnailIsSmallOnWhitePaper(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("圖面縮圖")
	plan := tc.uploadDocument(caseID, map[string]string{"title": "配電圖", "category": "drawing", "trades": "水電"}, "image/png", string(encodedPNG(t, 1200, 600)), http.StatusCreated)
	pdf := tc.uploadDocument(caseID, map[string]string{"title": "平面圖", "category": "drawing"}, "application/pdf", "%PDF-1.4", http.StatusCreated)
	token := tc.crewLink(caseID, "水電")
	crew := tc.anonymous()
	path := fmt.Sprintf("/api/share/%s/documents/%d", token, plan.ID)

	contentType, data := crew.fetch(path + "?size=thumb")
	thumb, err := jpeg.Decode(bytes.NewReader(data))
	if err != nil || contentType != "image/jpeg" || thumb.Bounds().Dx() != 480 {
		t.Fatalf("thumbnail type %q, error %v", contentType, err)
	}
	if red, _, _, _ := thumb.At(240, 200).RGBA(); red < 0xf000 {
		t.Fatalf("a transparent drawing should turn white, red = %x", red)
	}
	if contentType, _ := crew.fetch(path); contentType != "image/png" {
		t.Fatalf("original type = %q", contentType)
	}
	if contentType, _ := crew.fetch(fmt.Sprintf("/api/share/%s/documents/%d?size=thumb", token, pdf.ID)); contentType != "application/pdf" {
		t.Fatalf("PDF thumbnail type = %q", contentType)
	}
	tc.do(http.MethodDelete, fmt.Sprintf("/api/documents/%d", plan.ID), nil, http.StatusNoContent, nil)
	crew.do(http.MethodGet, path+"?size=thumb", nil, http.StatusNotFound, nil)
}
