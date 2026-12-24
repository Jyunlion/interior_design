package httpapi

import (
	"archive/zip"
	"bytes"
	"fmt"
	"io"
	"net/http"
	"sort"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/photometa/photometatest"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func TestCasePhotosZipLeavesOutReceiptsAndStrays(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "王宅"}, http.StatusCreated, &c)
	casePath := fmt.Sprintf("/api/cases/%d", c.ID)
	tc.anonymous().do(http.MethodGet, casePath+"/photos.zip", nil, http.StatusUnauthorized, nil)
	tc.do(http.MethodGet, "/api/cases/999999/photos.zip", nil, http.StatusNotFound, nil)

	first, second, selection, receipt := tc.uploadPhoto(c.ID), tc.uploadPhoto(c.ID), tc.uploadPhoto(c.ID), tc.uploadPhoto(c.ID)
	tc.uploadPhoto(c.ID)
	tc.setCover(c.ID, tc.uploadPhoto(c.ID).ID, http.StatusOK)
	tc.do(http.MethodPost, casePath+"/site-logs", store.SiteLogInput{LogDate: "2026-12-09", Summary: "配管", PhotoIDs: []int64{first.ID, second.ID}}, http.StatusCreated, nil)
	tc.do(http.MethodPost, casePath+"/selections", store.SelectionInput{Item: "磁磚", Spec: "霧面 60x60", PhotoIDs: []int64{selection.ID}}, http.StatusCreated, nil)
	tc.do(http.MethodPost, casePath+"/expenses", store.ExpenseInput{SpentOn: "2026-12-09", Payee: "建材行", Amount: 100, PhotoIDs: []int64{receipt.ID}}, http.StatusCreated, nil)

	response, err := tc.client.Get(tc.server.URL + casePath + "/photos.zip")
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = response.Body.Close() }()
	if response.StatusCode != http.StatusOK || response.Header.Get("Content-Type") != "application/zip" {
		t.Fatalf("status %d type %q", response.StatusCode, response.Header.Get("Content-Type"))
	}
	body, err := io.ReadAll(response.Body)
	if err != nil {
		t.Fatal(err)
	}
	archive, err := zip.NewReader(bytes.NewReader(body), int64(len(body)))
	if err != nil {
		t.Fatal(err)
	}
	names := []string{}
	for _, file := range archive.File {
		names = append(names, file.Name)
		opened, err := file.Open()
		if err != nil {
			t.Fatal(err)
		}
		photo, err := io.ReadAll(opened)
		if err != nil || !bytes.HasPrefix(photo, []byte("\xff\xd8\xff")) || bytes.Contains(photo, []byte(photometatest.Place)) {
			t.Fatalf("%s is empty or tells where it was taken: %v", file.Name, err)
		}
	}
	sort.Strings(names)
	if got := fmt.Sprint(names); got != "[封面/封面_01.jpg 施工日誌/2026-12-09_01.jpg 施工日誌/2026-12-09_02.jpg 選材/選材_01.jpg]" {
		t.Fatalf("entries = %s", got)
	}
}

func TestCasePhotosZipListsPhotosItCannotClean(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("壞掉的照片")
	broken := []byte("\xff\xd8\xff " + photometatest.Place)
	photo := tc.uploadFileTo(fmt.Sprintf("/api/cases/%d/photos", caseID), "image/jpeg", broken, http.StatusCreated)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/site-logs", caseID), store.SiteLogInput{LogDate: "2026-12-02", Summary: "現場", PhotoIDs: []int64{photo}}, http.StatusCreated, nil)
	_, body := tc.fetch(fmt.Sprintf("/api/cases/%d/photos.zip", caseID))
	archive, err := zip.NewReader(bytes.NewReader(body), int64(len(body)))
	if err != nil {
		t.Fatal(err)
	}
	if len(archive.File) != 1 || archive.File[0].Name != missingPhotosName {
		t.Fatalf("archive holds %d files, want only the list of missing photos", len(archive.File))
	}
	opened, err := archive.File[0].Open()
	if err != nil {
		t.Fatal(err)
	}
	list, err := io.ReadAll(opened)
	if err != nil || !bytes.Contains(list, []byte("施工日誌/2026-12-02_01.jpg")) || bytes.Contains(list, []byte(photometatest.Place)) {
		t.Errorf("missing list = %q, %v", list, err)
	}
}
