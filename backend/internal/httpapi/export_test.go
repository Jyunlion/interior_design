package httpapi

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type fullExport struct {
	ExportedAt   time.Time                  `json:"exportedAt"`
	Studio       store.Studio               `json:"studio"`
	Catalog      []store.CatalogItem        `json:"catalog"`
	QuoteBundles []store.QuoteBundle        `json:"quoteBundles"`
	CareGuides   []store.CareGuide          `json:"careGuides"`
	Cases        []caseExport               `json:"cases"`
	Tables       map[string]json.RawMessage `json:"tables"`
}

func TestExportCaseAsJSONDownload(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.caseWithConfirmedQuote(100000)
	tc.approvedChangeOrder(caseID, "加做書櫃", 1000, 12000)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/punch-items", caseID), store.PunchItemInput{Description: "門關不緊"}, http.StatusCreated, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", caseID), store.CrewAssignmentInput{Trade: "木作", StartsOn: "2026-12-11"}, http.StatusCreated, nil)
	var appointment store.Appointment
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/appointments", caseID), store.AppointmentInput{StartsOn: "2026-12-20", Title: "驗收"}, http.StatusCreated, &appointment)
	var progress shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &progress)
	tc.anonymous().do(http.MethodPost, fmt.Sprintf("/api/share/%s/appointments/%d/reply", progress.Token, appointment.ID),
		store.AppointmentReplyInput{Name: "王先生", Status: store.AppointmentReplyOK}, http.StatusOK, nil)

	response, err := tc.client.Get(fmt.Sprintf("%s/api/cases/%d/export", tc.server.URL, caseID))
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = response.Body.Close() }()
	if response.StatusCode != http.StatusOK {
		t.Fatalf("status = %d", response.StatusCode)
	}
	if disposition := response.Header.Get("Content-Disposition"); !strings.HasPrefix(disposition, "attachment; filename=\"case-") {
		t.Fatalf("disposition = %q", disposition)
	}
	var export caseExport
	if err := json.NewDecoder(response.Body).Decode(&export); err != nil {
		t.Fatal(err)
	}
	if export.Case.ID != caseID || len(export.Quotes) != 1 || len(export.Quotes[0].Items) != 1 || len(export.ChangeOrders) != 1 ||
		len(export.PunchItems) != 1 || len(export.Schedule) != 1 || len(export.Appointments) != 1 || export.Appointments[0].Reply == nil || export.Case.Summary.ContractTotal != 112000 {
		t.Fatalf("export = %+v", export)
	}
	tc.anonymous().do(http.MethodGet, fmt.Sprintf("/api/cases/%d/export", caseID), nil, http.StatusUnauthorized, nil)
	tc.do(http.MethodGet, "/api/cases/9999/export", nil, http.StatusNotFound, nil)
}

func TestExportAllIncludesArchivedCasesStudioAndCatalog(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	active := tc.caseWithConfirmedQuote(100000)
	archived := tc.caseWithConfirmedQuote(50000)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", archived), nil, http.StatusOK, nil)
	tc.do(http.MethodPut, "/api/studio", store.Studio{Name: "木與光設計"}, http.StatusOK, nil)

	response, err := tc.client.Get(tc.server.URL + "/api/export")
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = response.Body.Close() }()
	if disposition := response.Header.Get("Content-Disposition"); !strings.HasPrefix(disposition, `attachment; filename="interior-design-backup-`) {
		t.Fatalf("disposition = %q", disposition)
	}
	var export fullExport
	if err := json.NewDecoder(response.Body).Decode(&export); err != nil {
		t.Fatal(err)
	}
	if len(export.Cases) != 2 || export.Cases[0].Case.ID != active || export.Cases[1].Case.ID != archived {
		t.Fatalf("cases = %+v", export.Cases)
	}
	if export.Studio.Name != "木與光設計" || len(export.Catalog) == 0 || len(export.Cases[1].Quotes) != 1 {
		t.Fatalf("export = %+v", export)
	}
	tc.anonymous().do(http.MethodGet, "/api/export", nil, http.StatusUnauthorized, nil)
}

func TestExportOfManyCasesKeepsOrderAndEachCasesOwnRecords(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	const total = 60
	for i := range total {
		id := tc.newCase(fmt.Sprintf("第 %d 案", i))
		tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/punch-items", id), store.PunchItemInput{Description: fmt.Sprintf("缺失 %d", id)}, http.StatusCreated, nil)
		if i%2 == 0 {
			tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", id), nil, http.StatusOK, nil)
		}
	}
	want := []int64{}
	for _, list := range []string{"/api/cases", "/api/cases?archived=true"} {
		var cases []store.CaseWithSummary
		tc.do(http.MethodGet, list, nil, http.StatusOK, &cases)
		for _, c := range cases {
			want = append(want, c.ID)
		}
	}

	ctx, queries := store.WithQueryCount(t.Context())
	var buffer bytes.Buffer
	if err := (&api{store: tc.store}).writeFullExport(ctx, &buffer, tc.store.Now()); err != nil {
		t.Fatal(err)
	}
	var export fullExport
	if err := json.Unmarshal(buffer.Bytes(), &export); err != nil {
		t.Fatal(err)
	}
	got := []int64{}
	for _, c := range export.Cases {
		got = append(got, c.Case.ID)
		if len(c.PunchItems) != 1 || c.PunchItems[0].Description != fmt.Sprintf("缺失 %d", c.Case.ID) {
			t.Fatalf("case %d carries %+v", c.Case.ID, c.PunchItems)
		}
	}
	if len(got) != total || !slices.Equal(got, want) {
		t.Fatalf("cases exported: %v, want %v", got, want)
	}
	if queries() > manyQueriesFullBackup {
		t.Fatalf("a full export counts %d queries, more than %d", queries(), manyQueriesFullBackup)
	}
}

type writeHook struct {
	io.Writer
	onFirstWrite func()
}

func (h *writeHook) Write(p []byte) (int, error) {
	if h.onFirstWrite != nil {
		h.onFirstWrite()
		h.onFirstWrite = nil
	}
	return h.Writer.Write(p)
}

func TestFullExportReadsOneSnapshot(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	tc.busyCase()
	var buffer bytes.Buffer
	hook := &writeHook{Writer: &buffer, onFirstWrite: func() { tc.newCase("匯出中新增的案件") }}

	if err := (&api{store: tc.store}).writeFullExport(context.Background(), hook, tc.store.Now()); err != nil {
		t.Fatal(err)
	}

	var export fullExport
	if err := json.Unmarshal(buffer.Bytes(), &export); err != nil {
		t.Fatal(err)
	}
	var caseRows []map[string]any
	if err := json.Unmarshal(export.Tables["cases"], &caseRows); err != nil {
		t.Fatal(err)
	}
	if len(export.Cases) != 1 || len(caseRows) != 1 {
		t.Fatalf("export must come from one snapshot: %d cases, %d case rows", len(export.Cases), len(caseRows))
	}
	var cases []store.CaseWithSummary
	tc.do(http.MethodGet, "/api/cases", nil, http.StatusOK, &cases)
	if len(cases) != 2 {
		t.Fatalf("case created during export is saved: %d", len(cases))
	}
}

func TestReadSnapshotRejectsWrites(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	err := tc.store.ReadSnapshot(context.Background(), func(snapshot *store.Store) error {
		if err := snapshot.RecordBackup(context.Background()); err == nil || !strings.Contains(err.Error(), "read-only") {
			t.Fatalf("write in snapshot: %v", err)
		}
		return nil
	})
	if err == nil || !strings.Contains(err.Error(), "end read snapshot") {
		t.Fatalf("aborted snapshot must report its failed commit: %v", err)
	}
}
