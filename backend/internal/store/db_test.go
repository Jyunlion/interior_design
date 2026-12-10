package store

import "testing"

func TestRebind(t *testing.T) {
	cases := map[string]string{
		"SELECT 1":                              "SELECT 1",
		"SELECT * FROM t WHERE a = ? AND b = ?": "SELECT * FROM t WHERE a = $1 AND b = $2",
		"INSERT INTO t (a, b) VALUES (?, ?)":    "INSERT INTO t (a, b) VALUES ($1, $2)",
	}
	for input, want := range cases {
		if got := rebind(input); got != want {
			t.Errorf("rebind(%q) = %q, want %q", input, got, want)
		}
	}
}
