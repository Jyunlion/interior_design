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

func (tc *testClient) uploadPNG(caseID int64, width, height int) store.Photo {
	tc.t.Helper()
	img := image.NewRGBA(image.Rect(0, 0, width, height))
	for x := range width {
		img.Set(x, x%height, color.RGBA{R: 200, A: 255})
	}
	var encoded bytes.Buffer
	if err := png.Encode(&encoded, img); err != nil {
		tc.t.Fatal(err)
	}
	var body bytes.Buffer
	writer := multipart.NewWriter(&body)
	header := textproto.MIMEHeader{}
	header.Set("Content-Disposition", `form-data; name="photo"; filename="wall.png"`)
	header.Set("Content-Type", "image/png")
	part, err := writer.CreatePart(header)
	if err != nil {
		tc.t.Fatal(err)
	}
	_, _ = part.Write(encoded.Bytes())
	_ = writer.Close()
	request, err := http.NewRequest(http.MethodPost, fmt.Sprintf("%s/api/cases/%d/photos", tc.server.URL, caseID), &body)
	if err != nil {
		tc.t.Fatal(err)
	}
	request.Header.Set("Content-Type", writer.FormDataContentType())
	var photo store.Photo
	tc.send(request, http.StatusCreated, &photo)
	return photo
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
	photo := tc.uploadPhoto(c.ID)
	contentType, data := tc.fetch(fmt.Sprintf("/api/photos/%d?size=thumb", photo.ID))
	if contentType != "image/jpeg" || !bytes.HasPrefix(data, []byte("\xff\xd8\xff fake")) {
		t.Errorf("fallback = %q %q", contentType, data)
	}
}
