package repocheck

import (
	"io/fs"
	"os"
	"regexp"
	"slices"
	"strconv"
	"strings"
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

func TestRequiredChecksCoverEveryPartialJob(t *testing.T) {
	ci := readRepoFile(t, ".github/workflows/ci.yml")
	for _, check := range []string{"backend", "e2e"} {
		needs := capture(t, "ci.yml", ci, `(?m)^  `+check+`:\n    if: \$\{\{ !cancelled\(\).*\}\}\n    needs: \[([^\]]+)\]$`)
		covered := strings.Split(needs, ", ")
		parts := regexp.MustCompile(`(?m)^  (`+check+`-[a-z0-9-]+):$`).FindAllStringSubmatch(ci, -1)
		if len(parts) == 0 {
			t.Fatalf("ci.yml has no %s-* jobs", check)
		}
		for _, part := range parts {
			if !slices.Contains(covered, part[1]) {
				t.Errorf("ci.yml job %s is missing from the needs of the required check %s", part[1], check)
			}
		}
	}
}

func TestDependabotMergeSurvivesSkippedPartialJobs(t *testing.T) {
	ci := readRepoFile(t, ".github/workflows/ci.yml")
	condition := capture(t, "ci.yml", ci, `(?s)\n  dependabot-merge:\n    needs: [^\n]+\n    if: >-\n(.*?)\n    runs-on:`)
	for _, required := range []string{
		"!cancelled()",
		"!contains(needs.*.result, 'failure')",
		"!contains(needs.*.result, 'cancelled')",
		"!contains(needs.*.result, 'skipped')",
	} {
		if !strings.Contains(condition, required) {
			t.Errorf("dependabot-merge condition lacks %s, so a skipped backend-upgrade skips the merge or a red check does not block it", required)
		}
	}
}

func TestCIRunsEveryPlaywrightProject(t *testing.T) {
	ci := readRepoFile(t, ".github/workflows/ci.yml")
	config := readRepoFile(t, "frontend/playwright.config.ts")
	projects := regexp.MustCompile(`\{ name: '([a-z-]+)'`).FindAllStringSubmatch(config, -1)
	if len(projects) == 0 {
		t.Fatal("no Playwright projects found in playwright.config.ts")
	}
	for _, project := range projects {
		if !regexp.MustCompile(`(?m)^\s*args: --project=` + project[1] + `( |$)`).MatchString(ci) {
			t.Errorf("no e2e-test part in ci.yml runs the Playwright project %s", project[1])
		}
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

func TestNodeMajorVersionAgreesAcrossRepo(t *testing.T) {
	dockerfile := readRepoFile(t, "Dockerfile")
	want := capture(t, "Dockerfile", dockerfile, `(?m)^FROM node:(\d+)(?:\.[\d.]+)?-alpine\b`)

	workflows, err := fs.Glob(os.DirFS(repoRoot), ".github/workflows/*.yml")
	if err != nil {
		t.Fatalf("glob workflows: %v", err)
	}
	nodeVersion := regexp.MustCompile(`(?m)^\s*node-version:\s*['"]?([^'"\s]+)['"]?\s*$`)
	seen := 0
	for _, wf := range workflows {
		for _, m := range nodeVersion.FindAllStringSubmatch(readRepoFile(t, wf), -1) {
			seen++
			major, _, _ := strings.Cut(m[1], ".")
			if major != want {
				t.Errorf("%s sets node-version %s, but Dockerfile uses node:%s-alpine", wf, m[1], want)
			}
		}
	}
	if seen == 0 {
		t.Error("no node-version found in .github/workflows/*.yml")
	}
}

func TestGoMemoryLimitFitsTheDeployedMemory(t *testing.T) {
	limit := megabytes(t, capture(t, "Dockerfile", readRepoFile(t, "Dockerfile"), `(?m)^\s+GOMEMLIMIT=(\d+)MiB\b`))
	for _, workflow := range []string{".github/workflows/deploy.yml", ".github/workflows/deploy-dev.yml"} {
		memory := megabytes(t, capture(t, workflow, readRepoFile(t, workflow), `(?m)^\s+--memory (\d+)Mi\b`))
		if share := limit * 100 / memory; share < 75 || share > 85 {
			t.Errorf("Dockerfile GOMEMLIMIT is %d MiB, %d%% of the %d MiB in %s; keep it at 75-85%%", limit, share, memory, workflow)
		}
	}
}

func megabytes(t *testing.T, digits string) int {
	t.Helper()
	size, err := strconv.Atoi(digits)
	if err != nil {
		t.Fatal(err)
	}
	return size
}
