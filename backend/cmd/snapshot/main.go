package main

import (
	"context"
	"flag"
	"fmt"
	"io"
	"os"
	"strings"
	"time"

	_ "github.com/jackc/pgx/v5/stdlib"
)

const usage = `usage:
  snapshot fetch -base-url http://localhost:8080 -password <designer password> -out <dir> [-database-url <url>] [-today YYYY-MM-DD]
  snapshot compare [-limit N] <before dir> <after dir>`

func main() {
	os.Exit(run(context.Background(), os.Args[1:], os.Stdout, os.Stderr))
}

func run(ctx context.Context, args []string, stdout, stderr io.Writer) int {
	if len(args) == 0 {
		_, _ = fmt.Fprintln(stderr, usage)
		return 2
	}
	var err error
	switch args[0] {
	case "fetch":
		err = fetchCommand(ctx, args[1:], stdout)
	case "compare":
		var same bool
		same, err = compareCommand(args[1:], stdout)
		if err == nil && !same {
			return 1
		}
	default:
		err = fmt.Errorf("unknown command %q\n%s", args[0], usage)
	}
	if err != nil {
		_, _ = fmt.Fprintln(stderr, err)
		return 2
	}
	return 0
}

func fetchCommand(ctx context.Context, args []string, stdout io.Writer) error {
	flags := flag.NewFlagSet("fetch", flag.ContinueOnError)
	opts := fetchOptions{}
	var today, drop string
	flags.StringVar(&opts.baseURL, "base-url", "", "server to snapshot, e.g. http://localhost:8080")
	flags.StringVar(&opts.password, "password", os.Getenv("DESIGNER_PASSWORD"), "designer password (default $DESIGNER_PASSWORD)")
	flags.StringVar(&opts.outDir, "out", "", "empty directory for the normalized responses")
	flags.StringVar(&opts.databaseURL, "database-url", "", "optional: the server's database, to also fetch every share token stored there")
	flags.StringVar(&today, "today", time.Now().Format(time.DateOnly), "date used for date-ranged endpoints; give both snapshots the same value")
	flags.StringVar(&drop, "drop", strings.Join(defaultVolatileKeys, ","), "comma-separated JSON keys removed from every response")
	if err := flags.Parse(args); err != nil {
		return err
	}
	if opts.baseURL == "" || opts.outDir == "" {
		return fmt.Errorf("fetch needs -base-url and -out\n%s", usage)
	}
	if entries, err := os.ReadDir(opts.outDir); err == nil && len(entries) > 0 {
		return fmt.Errorf("%s is not empty", opts.outDir)
	}
	parsed, err := time.Parse(time.DateOnly, today)
	if err != nil {
		return fmt.Errorf("parse -today: %w", err)
	}
	opts.today = parsed
	opts.dropKeys = strings.Split(drop, ",")
	return runFetch(ctx, opts, stdout)
}

func compareCommand(args []string, stdout io.Writer) (bool, error) {
	flags := flag.NewFlagSet("compare", flag.ContinueOnError)
	limit := flags.Int("limit", 20, "differences listed per file (0 lists all)")
	if err := flags.Parse(args); err != nil {
		return false, err
	}
	if flags.NArg() != 2 {
		return false, fmt.Errorf("compare needs two snapshot directories\n%s", usage)
	}
	for _, dir := range flags.Args() {
		if info, err := os.Stat(dir); err != nil || !info.IsDir() {
			return false, fmt.Errorf("%s is not a snapshot directory", dir)
		}
	}
	differences, err := compareDirs(flags.Arg(0), flags.Arg(1), *limit)
	if err != nil {
		return false, err
	}
	writeDifferences(stdout, differences)
	if len(differences) > 0 {
		_, _ = fmt.Fprintf(stdout, "%d differences\n", len(differences))
		return false, nil
	}
	_, _ = fmt.Fprintln(stdout, "no differences")
	return true, nil
}
