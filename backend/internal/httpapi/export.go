package httpapi

import (
	"bufio"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"iter"
	"log/slog"
	"net/http"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type caseExport struct {
	ExportedAt time.Time             `json:"exportedAt"`
	Case       store.CaseWithSummary `json:"case"`
	store.CaseRecords
}

func (a *api) exportAll(w http.ResponseWriter, r *http.Request) {
	exportedAt := a.store.Now()
	response := &lazyExportResponse{w: w, fileName: "interior-design-backup-" + exportedAt.In(taipei).Format("20060102") + ".json"}
	err := a.writeFullExport(r.Context(), response, exportedAt)
	if err == nil {
		err = response.flush()
	}
	if err != nil {
		if !response.started {
			writeStoreError(w, err)
			return
		}
		slog.Error("stream full export", "error", err)
		panic(http.ErrAbortHandler)
	}
	if err := a.store.RecordBackup(r.Context()); err != nil {
		slog.Error("record backup", "error", err)
	}
}

type lazyExportResponse struct {
	w        http.ResponseWriter
	fileName string
	buffered *bufio.Writer
	started  bool
}

func (l *lazyExportResponse) Write(p []byte) (int, error) {
	if !l.started {
		l.started = true
		l.w.Header().Set("Content-Type", "application/json; charset=utf-8")
		l.w.Header().Set("Content-Disposition", `attachment; filename="`+l.fileName+`"`)
		l.w.Header().Set("Cache-Control", "no-store")
		l.w.WriteHeader(http.StatusOK)
		l.buffered = bufio.NewWriterSize(l.w, 64<<10)
	}
	return l.buffered.Write(p)
}

func (l *lazyExportResponse) flush() error {
	if l.buffered == nil {
		return nil
	}
	return l.buffered.Flush()
}

func (a *api) writeFullExport(ctx context.Context, w io.Writer, exportedAt time.Time) error {
	return a.store.ReadSnapshot(ctx, func(snapshot *store.Store) error {
		return streamFullExport(ctx, snapshot, w, exportedAt)
	})
}

func streamFullExport(ctx context.Context, snapshot *store.Store, w io.Writer, exportedAt time.Time) error {
	studio, err := snapshot.GetStudio(ctx)
	if err != nil {
		return err
	}
	out := &jsonStream{w: w}
	out.key("{", "exportedAt", exportedAt)
	out.key(",", "studio", studio)
	if err := out.section("catalog", func() (any, error) { return snapshot.ListCatalog(ctx, "") }); err != nil {
		return err
	}
	if err := out.section("quoteBundles", func() (any, error) { return snapshot.ListQuoteBundles(ctx) }); err != nil {
		return err
	}
	if err := out.section("careGuides", func() (any, error) { return snapshot.ListCareGuides(ctx) }); err != nil {
		return err
	}
	if err := streamCaseExports(ctx, snapshot, out, exportedAt); err != nil {
		return err
	}
	if err := streamTables(ctx, snapshot, out); err != nil {
		return err
	}
	out.raw("}\n")
	return out.err
}

func streamCaseExports(ctx context.Context, snapshot *store.Store, out *jsonStream, exportedAt time.Time) error {
	out.raw(`,"cases":[`)
	first := true
	err := snapshot.EachCaseExport(ctx, func(c store.CaseWithSummary, records store.CaseRecords) error {
		if !first {
			out.raw(",")
		}
		first = false
		out.value(caseExport{ExportedAt: exportedAt, Case: c, CaseRecords: records})
		return out.err
	})
	if err != nil {
		return err
	}
	out.raw("]")
	return out.err
}

func streamTables(ctx context.Context, snapshot *store.Store, out *jsonStream) error {
	out.raw(`,"tables":{`)
	separator := ""
	err := snapshot.EachTableDump(ctx, func(name string, rows iter.Seq2[json.RawMessage, error]) error {
		out.raw(separator)
		separator = ","
		out.value(name)
		out.raw(":[")
		rowSeparator := ""
		for row, err := range rows {
			if err != nil {
				return err
			}
			out.raw(rowSeparator)
			rowSeparator = ","
			out.value(row)
			if out.err != nil {
				return out.err
			}
		}
		out.raw("]")
		return out.err
	})
	if err != nil {
		return err
	}
	out.raw("}")
	return out.err
}

type jsonStream struct {
	w   io.Writer
	err error
}

func (s *jsonStream) raw(text string) {
	if s.err == nil {
		_, s.err = io.WriteString(s.w, text)
	}
}

func (s *jsonStream) value(v any) {
	if s.err != nil {
		return
	}
	data, err := json.Marshal(v)
	if err != nil {
		s.err = fmt.Errorf("encode export: %w", err)
		return
	}
	_, s.err = s.w.Write(data)
}

func (s *jsonStream) key(separator, name string, v any) {
	s.raw(separator)
	s.value(name)
	s.raw(":")
	s.value(v)
}

func (s *jsonStream) section(name string, load func() (any, error)) error {
	v, err := load()
	if err != nil {
		return err
	}
	s.key(",", name, v)
	return s.err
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
	var export caseExport
	err := a.store.ReadSnapshot(ctx, func(snapshot *store.Store) error {
		summary, err := snapshot.GetCaseWithSummary(ctx, id)
		if err != nil {
			return err
		}
		records, err := snapshot.CaseRecords(ctx, summary.Case)
		if err != nil {
			return err
		}
		export = caseExport{ExportedAt: snapshot.Now(), Case: summary, CaseRecords: records}
		return nil
	})
	return export, err
}

func (a *api) backupStatus(w http.ResponseWriter, r *http.Request) {
	status, err := a.store.BackupStatus(r.Context())
	if err != nil {
		writeStoreError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, status)
}
