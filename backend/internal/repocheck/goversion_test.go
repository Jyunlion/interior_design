package repocheck

import (
	"io/fs"
	"os"
	"regexp"
	"testing"
)

const repoRoot = "../../.."

func readRepoFile(t *testing.T, rel string) string {
	t.Helper()
	data, err := fs.ReadFile(os.DirFS(repoRoot), rel)
	if err != nil {
		t.Fatalf("read %s: %v", rel, err)
	}
	return string(data)
}

func capture(t *testing.T, file, text, pattern string) string {
	t.Helper()
	m := regexp.MustCompile(pattern).FindStringSubmatch(text)
	if m == nil {
		t.Fatalf("%s: no match for %q", file, pattern)
	}
	return m[1]
}

func TestGoMinorVersionAgreesAcrossRepo(t *testing.T) {
	goMod := readRepoFile(t, "backend/go.mod")
	dockerfile := readRepoFile(t, "Dockerfile")
	ci := readRepoFile(t, ".github/workflows/ci.yml")
	agents := readRepoFile(t, "AGENTS.md")

	want := capture(t, "backend/go.mod", goMod, `(?m)^go (\d+\.\d+)(?:\.\d+)?\s*$`)
	found := map[string]string{
		"backend/go.mod toolchain":           capture(t, "backend/go.mod", goMod, `(?m)^toolchain go(\d+\.\d+)\.\d+\s*$`),
		"Dockerfile golang image":            capture(t, "Dockerfile", dockerfile, `(?m)^FROM golang:(\d+\.\d+)(?:\.\d+)?-alpine\b`),
		"ci.yml security go-version":         capture(t, "ci.yml", ci, `go-version: '(\d+\.\d+)\.x'`),
		"AGENTS.md Go version":               capture(t, "AGENTS.md", agents, `Go is (\d+\.\d+)\b`),
		"AGENTS.md Dockerfile golang image":  capture(t, "AGENTS.md", agents, "Dockerfile `golang:(\\d+\\.\\d+)-alpine`"),
		"AGENTS.md golangci-lint built with": capture(t, "AGENTS.md", agents, `golangci-lint is v[\d.]+ \(built with Go (\d+\.\d+)\)`),
	}
	for where, got := range found {
		if got != want {
			t.Errorf("%s uses Go %s, but backend/go.mod says %s", where, got, want)
		}
	}
}

func TestCIBackendJobReadsGoVersionFromGoMod(t *testing.T) {
	ci := readRepoFile(t, ".github/workflows/ci.yml")
	if !regexp.MustCompile(`go-version-file: backend/go.mod`).MatchString(ci) {
		t.Error("ci.yml backend job must set up Go with go-version-file: backend/go.mod")
	}
}

func TestGolangciLintVersionMatchesAgentsMD(t *testing.T) {
	ci := readRepoFile(t, ".github/workflows/ci.yml")
	agents := readRepoFile(t, "AGENTS.md")
	inCI := capture(t, "ci.yml", ci, `(?s)golangci/golangci-lint-action@\S+\s+with:\s+version: (v[\d.]+)`)
	inAgents := capture(t, "AGENTS.md", agents, `golangci-lint is (v[\d.]+) `)
	if inCI != inAgents {
		t.Errorf("ci.yml pins golangci-lint %s, but AGENTS.md says %s", inCI, inAgents)
	}
}
