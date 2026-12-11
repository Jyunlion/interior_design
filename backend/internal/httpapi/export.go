package httpapi

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type caseExport struct {
	ExportedAt time.Time             `json:"exportedAt"`
	Case       store.CaseWithSummary `json:"case"`
	store.CaseRecords
}

type fullExport struct {
	ExportedAt   time.Time                  `json:"exportedAt"`
	Studio       store.Studio               `json:"studio"`
	Catalog      []store.CatalogItem        `json:"catalog"`
	QuoteBundles []store.QuoteBundle        `json:"quoteBundles"`
	CareGuides   []store.CareGuide          `json:"careGuides"`
	Cases        []caseExport               `json:"cases"`
	Tables       map[string]json.RawMessage `json:"tables"`
}

func (a *api) exportAll(w http.ResponseWriter, r *http.Request) {
	export, err := a.buildFullExport(r.Context())
	if err != nil {
		writeStoreError(w, err)
		return
	}
	if err := a.store.RecordBackup(r.Context()); err != nil {
		writeStoreError(w, err)
		return
	}
	fileName := "interior-design-backup-" + export.ExportedAt.In(taipei).Format("20060102") + ".json"
	w.Header().Set("Content-Disposition", `attachment; filename="`+fileName+`"`)
	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, http.StatusOK, export)
}

func (a *api) buildFullExport(ctx context.Context) (fullExport, error) {
	export := fullExport{ExportedAt: a.store.Now(), Cases: []caseExport{}}
	var err error
	if export.Studio, err = a.store.GetStudio(ctx); err != nil {
		return export, err
	}
	if export.Catalog, err = a.store.ListCatalog(ctx, ""); err != nil {
		return export, err
	}
	if export.QuoteBundles, err = a.store.ListQuoteBundles(ctx); err != nil {
		return export, err
	}
	if export.CareGuides, err = a.store.ListCareGuides(ctx); err != nil {
		return export, err
	}
	if export.Cases, err = a.buildAllCaseExports(ctx); err != nil {
		return export, err
	}
	export.Tables, err = a.store.DumpTables(ctx)
	return export, err
}

func (a *api) exportCase(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	export, err := a.buildCaseExport(r.Context(), id)
	if err != nil {
		writeStoreError(w, err)
		return
	}
	fileName := fmt.Sprintf("case-%d-%s.json", id, export.ExportedAt.In(taipei).Format("20060102"))
	w.Header().Set("Content-Disposition", `attachment; filename="`+fileName+`"`)
	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, http.StatusOK, export)
}

func (a *api) buildCaseExport(ctx context.Context, id int64) (caseExport, error) {
	summary, err := a.store.GetCaseWithSummary(ctx, id)
	if err != nil {
		return caseExport{}, err
	}
	records, err := a.store.CaseRecords(ctx, summary.Case)
	if err != nil {
		return caseExport{}, err
	}
	return caseExport{ExportedAt: a.store.Now(), Case: summary, CaseRecords: records}, nil
}

func (a *api) backupStatus(w http.ResponseWriter, r *http.Request) {
	status, err := a.store.BackupStatus(r.Context())
	if err != nil {
		writeStoreError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, status)
}

func (a *api) buildAllCaseExports(ctx context.Context) ([]caseExport, error) {
	var cases []store.CaseWithSummary
	for _, archived := range []bool{false, true} {
		listed, err := a.store.ListCases(ctx, archived)
		if err != nil {
			return nil, err
		}
		cases = append(cases, listed...)
	}
	plain := make([]store.Case, len(cases))
	for i, c := range cases {
		plain[i] = c.Case
	}
	records, err := a.store.AllCaseRecords(ctx, plain)
	if err != nil {
		return nil, err
	}
	exports := make([]caseExport, len(cases))
	for i, c := range cases {
		exports[i] = caseExport{ExportedAt: a.store.Now(), Case: c, CaseRecords: records[c.ID]}
	}
	return exports, nil
}
