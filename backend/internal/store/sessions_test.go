package store_test

import (
	"database/sql"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
	"github.com/Jyunlion/interior_design/backend/internal/storetest"
)

func TestChangingThePasswordEndsEveryLoginMadeWithTheOldOne(t *testing.T) {
	t.Parallel()
	url := storetest.SchemaURL(t)
	s, err := store.Open(t.Context(), url, nil)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = s.Close() })
	db, err := sql.Open("pgx", url)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = db.Close() })
	token, err := s.CreateSession(t.Context(), "old password")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := db.ExecContext(t.Context(), `INSERT INTO sessions (token, created_at, expires_at) VALUES ('from-older-server', '2020-01-01T00:00:00Z', '2999-01-01T00:00:00Z')`); err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct {
		token, password string
		want            bool
	}{
		{token, "old password", true},
		{token, "new password", false},
		{"from-older-server", "new password", true},
		{"unknown", "old password", false},
	} {
		if got, err := s.SessionValid(t.Context(), tc.token, tc.password); err != nil || got != tc.want {
			t.Errorf("%s with %q: valid %v, want %v (%v)", tc.token, tc.password, got, tc.want, err)
		}
	}
}
