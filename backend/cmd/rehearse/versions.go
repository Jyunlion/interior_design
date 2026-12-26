package main

import (
	"context"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

const (
	seedCases    = "12"
	seedSiteLogs = "4"
)

type version struct {
	revision  string
	binaries  string
	routes    []string
	linkKinds []string
}

type versions struct {
	old, new version
	cleanups []func() error
}

func (v versions) close() error {
	errs := make([]error, 0, len(v.cleanups))
	for _, cleanup := range v.cleanups {
		errs = append(errs, cleanup())
	}
	return errors.Join(errs...)
}

func prepareVersions(ctx context.Context, opts options, workDir string) (_ versions, err error) {
	prepared := versions{}
	defer func() {
		if err != nil {
			err = errors.Join(err, prepared.close())
		}
	}()
	repo, err := output(ctx, "git", "rev-parse", "--show-toplevel")
	if err != nil {
		return prepared, err
	}
	if opts.newSource == "" {
		opts.newSource = repo
	}
	sources := make([]string, 2)
	for i, source := range []string{opts.oldSource, opts.newSource} {
		dir, cleanup, err := checkOut(ctx, repo, source, filepath.Join(workDir, fmt.Sprintf("source-%d", i)))
		if err != nil {
			return prepared, err
		}
		prepared.cleanups = append(prepared.cleanups, cleanup)
		sources[i] = dir
	}

	var oldErr, newErr error
	var wg sync.WaitGroup
	wg.Go(func() {
		prepared.old, oldErr = build(ctx, sources[0], filepath.Join(workDir, "old"), "server", "seedbig")
	})
	wg.Go(func() {
		prepared.new, newErr = build(ctx, sources[1], filepath.Join(workDir, "new"), "server", "restore")
	})
	wg.Wait()
	return prepared, errors.Join(oldErr, newErr)
}

func checkOut(ctx context.Context, repo, source, target string) (string, func() error, error) {
	if info, err := os.Stat(source); err == nil && info.IsDir() {
		dir, err := filepath.Abs(source)
		return dir, func() error { return nil }, err
	}
	if _, err := output(ctx, "git", "-C", repo, "worktree", "add", "--detach", target, source); err != nil {
		return "", nil, err
	}
	remove := func() error {
		_, err := output(context.WithoutCancel(ctx), "git", "-C", repo, "worktree", "remove", "--force", target)
		return err
	}
	return target, remove, nil
}

func build(ctx context.Context, source, target string, commands ...string) (version, error) {
	revision, err := output(ctx, "git", "-C", source, "rev-parse", "HEAD")
	if err != nil {
		return version{}, err
	}
	backend := filepath.Join(source, "backend")
	routes, err := readSource(filepath.Join(backend, "internal", "httpapi"), routePattern)
	if err != nil {
		return version{}, err
	}
	linkKinds, err := readSource(filepath.Join(backend, "internal", "store"), linkKindPattern)
	if err != nil {
		return version{}, err
	}
	args := []string{"build", "-C", backend, "-o", target + string(filepath.Separator)}
	for _, command := range commands {
		args = append(args, "./cmd/"+command)
	}
	if _, err := output(ctx, "go", args...); err != nil {
		return version{}, err
	}
	return version{revision: revision[:8], binaries: target, routes: routes, linkKinds: linkKinds}, nil
}

func (v version) seed(ctx context.Context, databaseURL string) error {
	today := time.Now().UTC().Format(time.DateOnly)
	return v.run(ctx, "seedbig", nil, "-database-url", databaseURL, "-seed", "-cases", seedCases, "-site-logs", seedSiteLogs, "-today", today)
}

func (v version) run(ctx context.Context, binary string, env []string, args ...string) error {
	command := exec.CommandContext(ctx, filepath.Join(v.binaries, binary), args...) //nolint:gosec
	command.Env = append(plainEnvironment(), env...)
	printed, err := command.CombinedOutput()
	if err != nil {
		return fmt.Errorf("%s: %w\n%s", binary, err, printed)
	}
	return nil
}

func plainEnvironment() []string {
	return []string{"PATH=" + os.Getenv("PATH"), "HOME=" + os.Getenv("HOME"), "TMPDIR=" + os.TempDir()}
}

func output(ctx context.Context, name string, args ...string) (string, error) {
	printed, err := exec.CommandContext(ctx, name, args...).CombinedOutput() //nolint:gosec
	if err != nil {
		return "", fmt.Errorf("%s %s: %w\n%s", name, strings.Join(args, " "), err, printed)
	}
	return strings.TrimSpace(string(printed)), nil
}
