package store_test

import (
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
	"github.com/Jyunlion/interior_design/backend/internal/storetest"
)

func newCase(name string) store.WrittenLater {
	return store.WrittenLater{Query: `INSERT INTO cases (name, created_at, updated_at) VALUES (?, '2026-12-25T00:00:00Z', '2026-12-25T00:00:00Z')`, Args: []any{name}}
}

func TestLaterWritesTravelTogetherAndAreSeenByTheNextRead(t *testing.T) {
	s := storetest.Open(t)
	ctx, statements := store.WithQueryCount(t.Context())
	if err := s.WriteLater(ctx, `SELECT 1 / COUNT(*)::int FROM cases`, newCase("王公館"), newCase(`林's \ 宅?`)); err != nil {
		t.Fatal(err)
	}
	if sent := statements(); sent > 4 {
		t.Errorf("two later writes and a read sent %d statements", sent)
	}
	cases, err := s.ListCases(t.Context(), false)
	if err != nil {
		t.Fatal(err)
	}
	names := map[string]bool{}
	for _, c := range cases {
		names[c.Name] = true
	}
	if len(cases) != 2 || !names["王公館"] || !names[`林's \ 宅?`] {
		t.Errorf("saved %v", names)
	}
}

func TestAFailedLaterWriteKeepsNothing(t *testing.T) {
	s := storetest.Open(t)
	for name, broken := range map[string]store.WrittenLater{
		"null character":  newCase("王\x00公館"),
		"invalid text":    newCase("王\xff公館"),
		"unknown case id": {Query: `INSERT INTO todos (case_id) VALUES (?)`, Args: []any{987}},
	} {
		for _, then := range []string{"", `SELECT 1`} {
			err := s.WriteLater(t.Context(), then, newCase("王公館"), broken)
			if err == nil {
				t.Errorf("%s, then %q: reported as saved", name, then)
			}
			if name != "unknown case id" && !store.IsUnstorableText(err) {
				t.Errorf("%s, then %q: %v, want it blamed on the text", name, then, err)
			}
		}
	}
	if cases, err := s.ListCases(t.Context(), false); err != nil || len(cases) != 0 {
		t.Errorf("%d cases stayed, %v", len(cases), err)
	}
}
