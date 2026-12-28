package httpapi

import (
	"bytes"
	"image"
	"image/color"
	"image/png"
	"net/http"
	"os"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestStudioColorTakesOnlySixDigitHex(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	var saved store.Studio
	tc.do(http.MethodPut, "/api/studio", store.Studio{Name: "林設計", Color: " #27415E "}, http.StatusOK, &saved)
	if saved.Color != "#27415e" {
		t.Fatalf("saved colour = %q", saved.Color)
	}
	for _, bad := range []string{"27415e", "#274", "#27415e80", "red", "#27415g", `#27415e"><script>`, "url(//x)"} {
		tc.do(http.MethodPut, "/api/studio", store.Studio{Name: "林設計", Color: bad}, http.StatusBadRequest, nil)
	}
	tc.do(http.MethodPut, "/api/studio", store.Studio{Name: "林設計"}, http.StatusOK, &saved)
	if saved.Color != "" {
		t.Fatalf("back to the default kept %q", saved.Color)
	}
}

func TestStudioColorReachesClientLinksOnly(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	seed := tc.seedLeakSweepCase()
	tc.do(http.MethodPut, "/api/studio", store.Studio{Name: "林設計", Color: "#27415e"}, http.StatusOK, nil)
	site := shareSiteWithTheme(t, tc.store)
	withoutColor := map[store.ShareKind]bool{
		store.ShareCrew: true, store.ShareCrewPrice: true, store.ShareCrewAsk: true, store.ShareSiteWall: true, store.SharePunch: true, store.SharePeer: true,
		store.ShareCrewSchedule: true, store.ShareCrewStatement: true,
	}
	for _, kind := range declaredShareKinds(t) {
		var view map[string]any
		tc.anonymous().do(http.MethodGet, "/api/share/"+seed.links[kind], nil, http.StatusOK, &view)
		page := fetchStatic(t, site, "/s/"+seed.links[kind], "").Body.String()
		if studio, ok := view["studio"].(map[string]any); ok && studio["color"] != "" {
			t.Errorf("%s studio repeats the colour", kind)
		}
		if withoutColor[kind] {
			if view["color"] != nil || strings.Contains(page, "27415e") {
				t.Errorf("%s link shows the studio colour", kind)
			}
			continue
		}
		if view["color"] != "#27415e" {
			t.Errorf("%s colour = %v", kind, view["color"])
		}
		if !strings.Contains(page, `<meta name="theme-color" content="#27415e" />`) || !strings.Contains(page, "/share-preview-27415e.png") {
			t.Errorf("%s page does not carry the studio colour:\n%s", kind, page)
		}
	}
	unknown := fetchStatic(t, site, "/s/unknown", "").Body.String()
	if strings.Contains(unknown, "27415e") {
		t.Error("an unknown link tells the studio colour")
	}
}

func shareSiteWithTheme(t *testing.T, dataStore *store.Store) http.Handler {
	t.Helper()
	picture, err := os.ReadFile("../../../frontend/public/share-preview.png")
	if err != nil {
		t.Fatal(err)
	}
	index := strings.Replace(titledShareIndex, "<title>", `<meta name="theme-color" content="#ffffff" /><title>`, 1)
	dir := writeStaticFixture(t, map[string]string{"index.html": index, ".vite/manifest.json": shareFixtureManifest, sharePreviewImage: string(picture)})
	return NewRouter(Config{Store: dataStore, Password: testPassword, StaticDir: dir})
}

func TestLinkPreviewPictureTakesTheCurrentColorOnly(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	tc.do(http.MethodPut, "/api/studio", store.Studio{Color: "#97a68e"}, http.StatusOK, nil)
	site := shareSiteWithTheme(t, tc.store)
	original := fetchStatic(t, site, "/share-preview.png", "").Body.Bytes()
	if other := fetchStatic(t, site, "/share-preview-123456.png", "").Body.Bytes(); !bytes.Equal(other, original) {
		t.Error("a colour that is not the studio's should get the plain picture")
	}
	before, after := decodePNG(t, original), decodePNG(t, fetchStatic(t, site, "/share-preview-97a68e.png", "").Body.Bytes())
	if after.Bounds() != before.Bounds() {
		t.Fatalf("size changed to %v", after.Bounds())
	}
	if got := color.RGBAModel.Convert(after.At(5, 5)); got != (color.RGBA{0x97, 0xa6, 0x8e, 255}) {
		t.Errorf("background = %v", got)
	}
	for name, at := range map[string]image.Point{"paper": {600, 120}, "ink": {458, 300}, "tape": {445, 500}} {
		if color.RGBAModel.Convert(after.At(at.X, at.Y)) != color.RGBAModel.Convert(before.At(at.X, at.Y)) {
			t.Errorf("%s was recoloured", name)
		}
	}
}

func decodePNG(t *testing.T, body []byte) image.Image {
	t.Helper()
	picture, err := png.Decode(bytes.NewReader(body))
	if err != nil {
		t.Fatal(err)
	}
	return picture
}
