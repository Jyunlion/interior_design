package blob

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path"
)

type Dir struct {
	path string
}

func NewDir(path string) (*Dir, error) {
	if err := os.MkdirAll(path, 0o750); err != nil {
		return nil, fmt.Errorf("create blob dir: %w", err)
	}
	return &Dir{path: path}, nil
}

func (d *Dir) Put(ctx context.Context, name, contentType string, data []byte) error {
	return d.PutStream(ctx, name, contentType, bytes.NewReader(data))
}

func (d *Dir) PutStream(_ context.Context, name, _ string, source io.Reader) error {
	root, err := os.OpenRoot(d.path)
	if err != nil {
		return fmt.Errorf("open blob dir: %w", err)
	}
	defer func() { _ = root.Close() }()
	if parent := path.Dir(name); parent != "." {
		if err := root.MkdirAll(parent, 0o750); err != nil {
			return fmt.Errorf("create blob folder: %w", err)
		}
	}
	file, err := root.OpenFile(name, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0o600)
	if err != nil {
		return fmt.Errorf("create blob: %w", err)
	}
	_, writeErr := io.Copy(file, source)
	closeErr := file.Close()
	if writeErr != nil || closeErr != nil {
		_ = root.Remove(name)
		return fmt.Errorf("write blob: %w", errors.Join(writeErr, closeErr))
	}
	return nil
}

func (d *Dir) Open(_ context.Context, name string) (io.ReadCloser, int64, error) {
	root, err := os.OpenRoot(d.path)
	if err != nil {
		return nil, 0, fmt.Errorf("open blob dir: %w", err)
	}
	defer func() { _ = root.Close() }()
	file, err := root.Open(name)
	if errors.Is(err, fs.ErrNotExist) {
		return nil, 0, ErrNotFound
	}
	if err != nil {
		return nil, 0, fmt.Errorf("open blob: %w", err)
	}
	info, err := file.Stat()
	if err != nil {
		_ = file.Close()
		return nil, 0, fmt.Errorf("stat blob: %w", err)
	}
	return file, info.Size(), nil
}

func (d *Dir) Delete(_ context.Context, name string) error {
	root, err := os.OpenRoot(d.path)
	if err != nil {
		return fmt.Errorf("open blob dir: %w", err)
	}
	defer func() { _ = root.Close() }()
	if err := root.Remove(name); err != nil && !errors.Is(err, fs.ErrNotExist) {
		return fmt.Errorf("delete blob: %w", err)
	}
	return nil
}
