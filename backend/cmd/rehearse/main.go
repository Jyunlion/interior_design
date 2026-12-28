package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"io"
	"maps"
	"os"
	"os/signal"
	"path/filepath"
	"slices"
	"strings"
	"syscall"
	"time"
)

type options struct {
	oldSource   string
	newSource   string
	databaseURL string
}

var errRehearsalFailed = errors.New("升級演練沒有通過")

func main() {
	opts := options{}
	flag.StringVar(&opts.oldSource, "old", "origin/main", "production version: a git ref of this repository or a checked-out source directory")
	flag.StringVar(&opts.newSource, "new", "", "version to release: a git ref or a source directory; default the working tree")
	flag.StringVar(&opts.databaseURL, "database-url", os.Getenv("TEST_DATABASE_URL"), "local PostgreSQL URL whose user may create databases; the rehearsal uses its own temporary ones")
	flag.Parse()
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	err := run(ctx, opts, os.Stdout)
	stop()
	if err != nil {
		_, _ = fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}

func run(ctx context.Context, opts options, out io.Writer) (err error) {
	started := time.Now()
	workDir, err := os.MkdirTemp("", "rehearse-")
	if err != nil {
		return err
	}
	defer func() { err = errors.Join(err, os.RemoveAll(workDir)) }()

	versions, err := prepareVersions(ctx, opts, workDir)
	if err != nil {
		return err
	}
	defer func() { err = errors.Join(err, versions.close()) }()
	say(out, "正式版 %s → 要上線的版本 %s（編譯 %s）", versions.old.revision, versions.new.revision, time.Since(started).Round(time.Second))

	databases, err := openDatabases(ctx, opts.databaseURL)
	if err != nil {
		return err
	}
	defer func() { err = errors.Join(err, databases.close()) }()

	address, err := freeAddress()
	if err != nil {
		return err
	}
	r := rehearsal{address: address, versions: versions, databases: databases, workDir: workDir, out: out, allowed: allowedFor(versions.old.revision)}
	if err := r.play(ctx); err != nil {
		return err
	}
	if len(r.allowed) < len(expectedChanges) {
		say(out, "注意：expected.go 有 %d 條是寫給其他正式版的，這次沒有套用；已經上線的請刪掉。", len(expectedChanges)-len(r.allowed))
	}
	if taipeiDay(started) != taipeiDay(time.Now()) {
		say(out, "注意：演練途中跨過了一天，和日期有關的差異請重跑一次確認。")
	}
	say(out, "共 %s", time.Since(started).Round(time.Second))
	if r.failed {
		return errRehearsalFailed
	}
	say(out, "通過：升級後回應一致，退回正式版也能照常使用。")
	return nil
}

func say(out io.Writer, format string, args ...any) {
	_, _ = fmt.Fprintf(out, format+"\n", args...)
}

func taipeiDay(at time.Time) string {
	return at.In(time.FixedZone("Asia/Taipei", 8*60*60)).Format(time.DateOnly)
}

type rehearsal struct {
	versions  versions
	databases databases
	workDir   string
	address   string
	out       io.Writer
	allowed   []allowedChange
	failed    bool
}

func (r *rehearsal) play(ctx context.Context) error {
	url, err := r.databases.create(ctx, "upgrade")
	if err != nil {
		return err
	}
	if err := r.versions.old.seed(ctx, url); err != nil {
		return err
	}
	data := &siteData{databaseURL: url, routes: r.versions.old.routes}
	production, afterRollback := answers{}, answers{}

	if err := r.serve(ctx, r.versions.old, url, func(c *client) error {
		if _, err := c.writeEveryArea(ctx); err != nil {
			return err
		}
		if err := c.createSampleCase(ctx); err != nil {
			return err
		}
		production, err = data.readSettled(ctx, c)
		return err
	}); err != nil {
		return fmt.Errorf("正式版：%w", err)
	}
	r.reportCoverage(data, production)

	if err := r.serve(ctx, r.versions.new, url, func(c *client) error {
		upgraded, err := data.read(ctx, c)
		if err != nil {
			return err
		}
		r.compare("升級後，新版和正式版的回應", production, upgraded)
		return nil
	}); err != nil {
		return fmt.Errorf("升級到新版：%w", err)
	}

	if err := r.serve(ctx, r.versions.old, url, func(c *client) error {
		rolledBack, err := data.read(ctx, c)
		if err != nil {
			return err
		}
		r.compare("退回正式版，和升級前的回應", production, rolledBack)
		r.write(ctx, c, "退回後用正式版")
		data.cases = nil
		afterRollback, err = data.readSettled(ctx, c)
		return err
	}); err != nil {
		return fmt.Errorf("退回正式版：%w", err)
	}

	if err := r.serve(ctx, r.versions.new, url, func(c *client) error {
		upgradedAgain, err := data.read(ctx, c)
		if err != nil {
			return err
		}
		r.compare("再次升級，和退回期間正式版的回應", afterRollback, upgradedAgain)
		r.write(ctx, c, "新版收到正式版畫面")
		return c.recreateSampleCase(ctx)
	}); err != nil {
		return fmt.Errorf("再次升級到新版：%w", err)
	}

	if err := r.serve(ctx, r.versions.old, url, func(c *client) error {
		data.cases = nil
		afterNewWrites, err := data.read(ctx, c)
		if err != nil {
			return err
		}
		r.requireNoServerErrors("新版寫過資料後再退回，正式版", afterNewWrites)
		return nil
	}); err != nil {
		return fmt.Errorf("新版寫過資料後退回正式版：%w", err)
	}
	return r.restoreBackup(ctx, production[backupPath])
}

func (r *rehearsal) serve(ctx context.Context, version version, databaseURL string, use func(*client) error) (err error) {
	server, err := startServer(ctx, version, r.address, databaseURL, filepath.Join(r.workDir, "data"))
	if err != nil {
		return err
	}
	defer func() { err = errors.Join(err, server.stop()) }()
	c, err := newClient(ctx, server.url)
	if err != nil {
		return err
	}
	c.serverLog = server.errorLog
	if err := use(c); err != nil {
		return fmt.Errorf("%w\n%s", err, server.errorLog())
	}
	return nil
}

func (r *rehearsal) restoreBackup(ctx context.Context, backup answer) error {
	url, err := r.databases.create(ctx, "restore")
	if err != nil {
		return err
	}
	path := filepath.Join(r.workDir, "backup.json")
	if err := os.WriteFile(path, backup.body, 0o600); err != nil {
		return err
	}
	if err := r.versions.new.run(ctx, "restore", []string{"DATABASE_URL=" + url}, path); err != nil {
		return fmt.Errorf("用新版還原正式版的備份：%w", err)
	}
	return r.serve(ctx, r.versions.new, url, func(c *client) error {
		restored, err := c.get(ctx, backup.page)
		if err != nil {
			return err
		}
		r.compare("新版還原正式版的備份", answers{backupPath: backup}, answers{backupPath: restored})
		return nil
	})
}

func (r *rehearsal) compare(title string, before, after answers) {
	findings, allowed := split(differences(before, after), r.allowed)
	r.conclude(title, fmt.Sprintf("%d 個回應沒有意外的改變", len(before)), findings)
	for _, reason := range slices.Sorted(maps.Keys(allowed)) {
		say(r.out, "    預期中的改變 %d 種：%s", allowed[reason], reason)
	}
}

func (r *rehearsal) requireNoServerErrors(title string, got answers) {
	known, added := withoutLinksNewTo(r.versions.old.linkKinds, got)
	r.conclude(title, fmt.Sprintf("%d 個頁面都能回應", len(known)), serverErrors(known))
	if len(added) > 0 {
		say(r.out, "    正式版沒有這幾種分享連結，退回後已傳出的會打不開，資料還在：%s", strings.Join(added, "、"))
	}
}

func (r *rehearsal) write(ctx context.Context, c *client, title string) {
	done, err := c.writeEveryArea(ctx)
	findings := []finding{}
	if err != nil {
		findings = append(findings, finding{kind: "寫入失敗", example: err.Error() + "\n" + c.serverLog(), count: 1})
	}
	r.conclude(title+"寫入", fmt.Sprintf("%d 個步驟都成功", done), findings)
}

func (r *rehearsal) conclude(title, passed string, findings []finding) {
	if len(findings) == 0 {
		say(r.out, "✓ %s：%s", title, passed)
		return
	}
	r.failed = true
	say(r.out, "✗ %s：%d 種問題", title, len(findings))
	for _, finding := range findings {
		say(r.out, "    %s", finding)
	}
}

func (r *rehearsal) reportCoverage(data *siteData, production answers) {
	good := 0
	unseenLinks := slices.Clone(r.versions.old.linkKinds)
	for _, answer := range production {
		if answer.status == 200 {
			good++
			unseenLinks = slices.DeleteFunc(unseenLinks, func(kind string) bool { return answer.page.route == "/api/share/{"+kind+"}" })
		}
	}
	say(r.out, "讀取 %d 個頁面資料（%d 個有內容，其餘是查無資料之類的回應）", len(production), good)
	for _, route := range data.uncovered {
		say(r.out, "    沒有演練到：%s", route)
	}
	for _, kind := range unseenLinks {
		say(r.out, "    沒有演練到的分享連結：%s", kind)
	}
}
