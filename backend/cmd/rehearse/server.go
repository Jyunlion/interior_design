package main

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"syscall"
	"time"
)

const (
	password     = "rehearsal"
	startTimeout = time.Minute
)

type runningServer struct {
	url     string
	command *exec.Cmd
	exited  chan error
	logPath string
}

func startServer(ctx context.Context, version version, address, databaseURL, dataDir string) (*runningServer, error) {
	log, err := os.CreateTemp(filepath.Dir(dataDir), "server-*.log")
	if err != nil {
		return nil, err
	}
	defer func() { _ = log.Close() }()
	command := exec.CommandContext(ctx, filepath.Join(version.binaries, "server")) //nolint:gosec
	command.Env = append(plainEnvironment(), "DATABASE_URL="+databaseURL, "DATA_DIR="+dataDir, "ADDR="+address, "DESIGNER_PASSWORD="+password)
	command.Stdout, command.Stderr = log, log
	if err := command.Start(); err != nil {
		return nil, err
	}
	server := &runningServer{url: "http://" + address, command: command, exited: make(chan error, 1), logPath: log.Name()}
	go func() { server.exited <- command.Wait() }()
	if err := server.waitUntilReady(ctx); err != nil {
		return nil, errors.Join(fmt.Errorf("伺服器起不來：%w\n%s", err, server.errorLog()), server.stop())
	}
	return server, nil
}

func freeAddress() (string, error) {
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		return "", err
	}
	return listener.Addr().String(), listener.Close()
}

func (s *runningServer) waitUntilReady(ctx context.Context) error {
	ctx, cancel := context.WithTimeout(ctx, startTimeout)
	defer cancel()
	for {
		request, err := http.NewRequestWithContext(ctx, http.MethodGet, s.url+"/api/health", nil)
		if err != nil {
			return err
		}
		if response, err := http.DefaultClient.Do(request); err == nil {
			return response.Body.Close()
		}
		select {
		case err := <-s.exited:
			s.exited <- nil
			return fmt.Errorf("exited: %w", errors.Join(err, errors.New("no answer on /api/health")))
		case <-ctx.Done():
			return ctx.Err()
		case <-time.After(50 * time.Millisecond):
		}
	}
}

func (s *runningServer) stop() error {
	if err := s.command.Process.Signal(syscall.SIGTERM); err != nil && !errors.Is(err, os.ErrProcessDone) {
		return err
	}
	select {
	case err := <-s.exited:
		return err
	case <-time.After(15 * time.Second):
		return errors.Join(errors.New("server did not stop in time"), s.command.Process.Kill())
	}
}

func (s *runningServer) errorLog() string {
	content, err := os.ReadFile(s.logPath)
	if err != nil {
		return err.Error()
	}
	lines := []string{}
	for line := range bytes.Lines(content) {
		if bytes.Contains(line, []byte(`"ERROR"`)) {
			lines = append(lines, strings.TrimSpace(string(line)))
		}
	}
	return strings.Join(lines[max(0, len(lines)-10):], "\n")
}
