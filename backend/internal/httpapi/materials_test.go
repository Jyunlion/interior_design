package httpapi

import (
	"bytes"
	"fmt"
	"io"
	"net/http"
	"os"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/blob"
	"github.com/Jyunlion/interior_design/backend/internal/store"
	"github.com/Jyunlion/interior_design/backend/internal/storetest"
)

func (tc *testClient) newMaterial(input store.MaterialInput) store.Material {
	tc.t.Helper()
	var material store.Material
	tc.do(http.MethodPost, "/api/materials", input, http.StatusCreated, &material)
	return material
}

func (tc *testClient) listMaterials() []store.Material {
	tc.t.Helper()
	var materials []store.Material
	tc.do(http.MethodGet, "/api/materials", nil, http.StatusOK, &materials)
	return materials
}

func (tc *testClient) selectionFromMaterial(caseID, materialID int64) store.SelectionInput {
	tc.t.Helper()
	var input store.SelectionInput
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/selection-from-material/%d", caseID, materialID), nil, http.StatusOK, &input)
	return input
}

func (tc *testClient) newSelection(caseID int64, input store.SelectionInput) store.Selection {
	tc.t.Helper()
	var selection store.Selection
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/selections", caseID), input, http.StatusCreated, &selection)
	return selection
}

func (tc *testClient) photoBytes(path string) []byte {
	tc.t.Helper()
	response, err := tc.client.Get(tc.server.URL + path)
	if err != nil {
		tc.t.Fatal(err)
	}
	defer func() { _ = response.Body.Close() }()
	content, err := io.ReadAll(response.Body)
	if err != nil || response.StatusCode != http.StatusOK {
		tc.t.Fatalf("%s: status %d, %v", path, response.StatusCode, err)
	}
	return content
}

func newPhotoDirClient(t *testing.T) (*testClient, string) {
	t.Helper()
	dir := t.TempDir()
	photos, err := blob.NewDir(dir)
	if err != nil {
		t.Fatal(err)
	}
	tc := newTestClientWithStore(t, storetest.OpenWithPhotos(t, photos))
	tc.login()
	return tc, dir
}

func fileCount(t *testing.T, dir string) int {
	t.Helper()
	entries, err := os.ReadDir(dir)
	if err != nil {
		t.Fatal(err)
	}
	return len(entries)
}

func grayTile() store.MaterialInput {
	return store.MaterialInput{Trade: "泥作", Name: "地磚", Spec: "冠軍 60x60 霧面灰", Vendor: "大同建材", VendorContact: "02-2345-6789", Price: 1800, Unit: "坪", Note: "交期兩週"}
}

func TestMaterialLibraryKeepsAndEditsMaterials(t *testing.T) {
	t.Parallel()
	tc, dir := newPhotoDirClient(t)
	first, second := uploadedPhotoID(tc, "/api/material-photos"), uploadedPhotoID(tc, "/api/material-photos")
	input := grayTile()
	input.PhotoIDs = []int64{first, second}
	created := tc.newMaterial(input)
	if fmt.Sprint(created.PhotoIDs) != fmt.Sprint(input.PhotoIDs) || created.Price != 1800 || created.VendorContact != "02-2345-6789" {
		t.Fatalf("created = %+v", created)
	}

	*tc.clock = tc.clock.Add(time.Minute)
	bare := tc.newMaterial(store.MaterialInput{Name: "壁磚"})
	if list := tc.listMaterials(); len(list) != 2 || list[0].ID != bare.ID || len(list[1].PhotoIDs) != 2 {
		t.Fatalf("list = %+v", list)
	}
	tc.newMaterial(store.MaterialInput{Name: "壁磚"})

	path := fmt.Sprintf("/api/materials/%d", created.ID)
	input.Price, input.PhotoIDs = 2000, []int64{second}
	var updated store.Material
	tc.do(http.MethodPut, path, input, http.StatusOK, &updated)
	if updated.Price != 2000 || len(updated.PhotoIDs) != 1 || fileCount(t, dir) != 1 {
		t.Fatalf("updated = %+v, files = %d", updated, fileCount(t, dir))
	}
	tc.do(http.MethodGet, fmt.Sprintf("/api/material-photos/%d", first), nil, http.StatusNotFound, nil)

	tc.do(http.MethodDelete, path, nil, http.StatusNoContent, nil)
	tc.do(http.MethodGet, path, nil, http.StatusNotFound, nil)
	tc.do(http.MethodDelete, path, nil, http.StatusNotFound, nil)
	tc.do(http.MethodPut, path, input, http.StatusNotFound, nil)
	if fileCount(t, dir) != 0 {
		t.Fatal("deleting a material should delete its photo files")
	}
}

func TestMaterialLibraryRejectsBadInput(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	existing := grayTile()
	existing.PhotoIDs = []int64{uploadedPhotoID(tc, "/api/material-photos")}
	tc.newMaterial(existing)

	sameTyping := grayTile()
	sameTyping.Spec = "冠軍６０×６０霧面灰"
	negative := store.MaterialInput{Name: "漆", Price: -1}
	long := store.MaterialInput{Name: strings.Repeat("磚", 61)}
	taken := store.MaterialInput{Name: "木地板", PhotoIDs: existing.PhotoIDs}
	for label, input := range map[string]store.MaterialInput{
		"no name": {Spec: "A01"}, "same material": sameTyping, "negative price": negative, "long name": long, "photo of another material": taken,
	} {
		t.Run(label, func(t *testing.T) {
			tc.do(http.MethodPost, "/api/materials", input, http.StatusBadRequest, nil)
		})
	}
	otherVendor := grayTile()
	otherVendor.Vendor = "小林磁磚"
	tc.newMaterial(otherVendor)
}

func TestMaterialsNeedLogin(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	photo := uploadedPhotoID(tc, "/api/material-photos")
	visitor := tc.anonymous()
	visitor.do(http.MethodGet, "/api/materials", nil, http.StatusUnauthorized, nil)
	visitor.do(http.MethodPost, "/api/materials", grayTile(), http.StatusUnauthorized, nil)
	visitor.do(http.MethodGet, fmt.Sprintf("/api/material-photos/%d", photo), nil, http.StatusUnauthorized, nil)
}

func TestSelectionFilledFromMaterialKeepsItsOwnPhotos(t *testing.T) {
	t.Parallel()
	tc, dir := newPhotoDirClient(t)
	caseID := tc.newCase("林宅")
	input := grayTile()
	input.PhotoIDs = []int64{uploadedPhotoID(tc, "/api/material-photos")}
	material := tc.newMaterial(input)

	filled := tc.selectionFromMaterial(caseID, material.ID)
	if filled.Item != "地磚" || filled.Spec != "冠軍 60x60 霧面灰" || filled.Note != "" || filled.Location != "" || len(filled.PhotoIDs) != 1 {
		t.Fatalf("filled = %+v", filled)
	}
	selection := tc.newSelection(caseID, filled)
	original := tc.photoBytes(fmt.Sprintf("/api/material-photos/%d", material.PhotoIDs[0]))

	tc.do(http.MethodDelete, fmt.Sprintf("/api/materials/%d", material.ID), nil, http.StatusNoContent, nil)
	if copied := tc.photoBytes(fmt.Sprintf("/api/photos/%d", selection.PhotoIDs[0])); !bytes.Equal(copied, original) {
		t.Fatal("the case photo should survive deleting the material")
	}
	if fileCount(t, dir) != 1 {
		t.Fatalf("files = %d, want only the case copy", fileCount(t, dir))
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/selection-from-material/%d", caseID, material.ID), nil, http.StatusNotFound, nil)
}

func TestDeletingACaseLeavesTheLibraryAlone(t *testing.T) {
	t.Parallel()
	tc, dir := newPhotoDirClient(t)
	caseID := tc.newCase("要刪的案件")
	selection := tc.newSelection(caseID, store.SelectionInput{Item: "地磚", Spec: "霧面灰", PhotoIDs: []int64{tc.uploadPhoto(caseID).ID}})
	var saved store.SavedMaterial
	tc.do(http.MethodPost, fmt.Sprintf("/api/selections/%d/material", selection.ID), nil, http.StatusCreated, &saved)
	tc.newSelection(caseID, tc.selectionFromMaterial(caseID, saved.Material.ID))
	tc.do(http.MethodPost, fmt.Sprintf("/api/selections/%d/material", selection.ID), nil, http.StatusOK, nil)

	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", caseID), nil, http.StatusOK, nil)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/cases/%d", caseID), nil, http.StatusNoContent, nil)
	if len(tc.photoBytes(fmt.Sprintf("/api/material-photos/%d", saved.Material.PhotoIDs[0]))) == 0 || fileCount(t, dir) != 1 {
		t.Fatalf("library photo should be the only file left, files = %d", fileCount(t, dir))
	}
}

func TestSelectionIsSavedToTheLibraryOnlyOnce(t *testing.T) {
	t.Parallel()
	tc, dir := newPhotoDirClient(t)
	caseID := tc.newCase("林宅")
	photo := tc.uploadPhoto(caseID)
	selection := tc.newSelection(caseID, store.SelectionInput{Location: "客浴", Item: "地磚", Spec: "冠軍 60x60 霧面灰", Note: "貼法 1/3 錯縫", PhotoIDs: []int64{photo.ID}})
	path := fmt.Sprintf("/api/selections/%d/material", selection.ID)

	tc.useProductionPool()
	var taps sync.WaitGroup
	for range 4 {
		taps.Go(func() {
			response, err := tc.client.Post(tc.server.URL+path, "application/json", nil)
			if err != nil {
				t.Error(err)
				return
			}
			_ = response.Body.Close()
			if response.StatusCode != http.StatusCreated && response.StatusCode != http.StatusOK {
				t.Errorf("status %d", response.StatusCode)
			}
		})
	}
	taps.Wait()
	list := tc.listMaterials()
	if len(list) != 1 || len(list[0].PhotoIDs) != 1 || list[0].Note != "" || fileCount(t, dir) != 2 {
		t.Fatalf("library = %+v, files = %d", list, fileCount(t, dir))
	}

	priced := list[0].MaterialInput
	priced.Vendor, priced.Price = "大同建材", 1800
	tc.do(http.MethodPut, fmt.Sprintf("/api/materials/%d", list[0].ID), priced, http.StatusOK, nil)
	again := tc.newSelection(caseID, store.SelectionInput{Item: "地磚", Spec: "冠軍 60×60霧面灰"})
	var saved store.SavedMaterial
	tc.do(http.MethodPost, fmt.Sprintf("/api/selections/%d/material", again.ID), nil, http.StatusOK, &saved)
	if saved.Created || saved.Material.ID != list[0].ID || saved.Material.Price != 1800 {
		t.Fatalf("saved = %+v", saved)
	}
	tc.do(http.MethodPost, "/api/selections/999999/material", nil, http.StatusNotFound, nil)
}

func TestSearchFindsLibraryMaterials(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	material := tc.newMaterial(grayTile())
	for _, query := range []string{"霧面灰", "大同建材", "0223456789", "地磚 交期"} {
		groups := tc.search(query).Groups
		if len(groups) != 1 || groups[0].Kind != store.SearchMaterial || groups[0].Hits[0].ID != material.ID || groups[0].Hits[0].CaseID != 0 {
			t.Errorf("search %q = %+v", query, groups)
		}
	}
}
