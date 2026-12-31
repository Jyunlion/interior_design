package store_test

import (
	"slices"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (f startFixture) names(query string) []string {
	f.t.Helper()
	rows, err := f.db.QueryContext(f.t.Context(), query)
	if err != nil {
		f.t.Fatal(err)
	}
	defer func() { _ = rows.Close() }()
	names := []string{}
	for rows.Next() {
		var name string
		if err := rows.Scan(&name); err != nil {
			f.t.Fatal(err)
		}
		names = append(names, name)
	}
	if err := rows.Err(); err != nil {
		f.t.Fatal(err)
	}
	return names
}

func TestPhotoCleanupKnowsEveryUseOfAPhoto(t *testing.T) {
	t.Parallel()
	f := newStartFixture(t)
	f.start()
	uses := f.names(`SELECT c.conrelid::regclass::text || '.' || a.attname FROM pg_constraint c
		JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY(c.conkey)
		WHERE c.contype = 'f' AND c.confrelid = 'photos'::regclass
		UNION SELECT table_name || '.' || column_name FROM information_schema.columns
		WHERE table_schema = current_schema() AND column_name LIKE '%photo_id' ORDER BY 1`)
	known := slices.Sorted(slices.Values(store.PhotoReferenceColumns()))
	if !slices.Equal(uses, known) {
		t.Errorf("columns that point at photos: %v\nphotoReferences: %v", uses, known)
	}

	uploadMarkers := []string{"case_id", "transfer_milestone_id", "crew_request_assignment_id", "crew_claim_assignment_id", "crew_issue_assignment_id", "inspiration_id", "source_document_id"}
	attached := strings.Fields(store.UnattachedPhotoCondition())
	for _, column := range f.names(`SELECT column_name FROM information_schema.columns
		WHERE table_schema = current_schema() AND table_name = 'photos' AND column_name LIKE '%\_id'`) {
		if !slices.Contains(attached, column) && !slices.Contains(uploadMarkers, column) {
			t.Errorf("photos.%s decides neither that a photo is attached nor that it only marks an upload", column)
		}
	}
}
