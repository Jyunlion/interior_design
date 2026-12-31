package blob

import (
	"context"
	"io"
)

type Prefixed struct {
	store  Store
	prefix string
}

func WithPrefix(store Store, prefix string) Store {
	if prefix == "" {
		return store
	}
	return &Prefixed{store: store, prefix: prefix}
}

func (p *Prefixed) Put(ctx context.Context, name, contentType string, data []byte) error {
	return p.store.Put(ctx, p.prefix+name, contentType, data)
}

func (p *Prefixed) PutStream(ctx context.Context, name, contentType string, source io.Reader) error {
	return p.store.PutStream(ctx, p.prefix+name, contentType, source)
}

func (p *Prefixed) Open(ctx context.Context, name string) (io.ReadCloser, int64, error) {
	return p.store.Open(ctx, p.prefix+name)
}

func (p *Prefixed) Delete(ctx context.Context, name string) error {
	return p.store.Delete(ctx, p.prefix+name)
}
