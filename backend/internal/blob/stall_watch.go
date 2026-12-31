package blob

import (
	"context"
	"errors"
	"io"
	"time"
)

var errStalled = errors.New("storage stopped responding")

type stallWatch struct {
	timer  *time.Timer
	limit  time.Duration
	cancel context.CancelCauseFunc
}

func newStallWatch(ctx context.Context, limit time.Duration) (*stallWatch, context.Context) {
	ctx, cancel := context.WithCancelCause(ctx)
	watch := &stallWatch{limit: limit, cancel: cancel, timer: time.AfterFunc(limit, func() { cancel(errStalled) })}
	watch.pause()
	return watch, ctx
}

func (w *stallWatch) resume() { w.timer.Reset(w.limit) }

func (w *stallWatch) pause() { w.timer.Stop() }

func (w *stallWatch) end() {
	w.pause()
	w.cancel(context.Canceled)
}

type watchedDownload struct {
	body  io.ReadCloser
	watch *stallWatch
}

func (d *watchedDownload) Read(p []byte) (int, error) {
	d.watch.resume()
	defer d.watch.pause()
	return d.body.Read(p)
}

func (d *watchedDownload) Close() error {
	defer d.watch.end()
	return d.body.Close()
}

type watchedUpload struct {
	source io.Reader
	watch  *stallWatch
}

func (u *watchedUpload) Read(p []byte) (int, error) {
	u.watch.pause()
	defer u.watch.resume()
	return u.source.Read(p)
}
