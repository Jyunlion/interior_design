package blob

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"sync"
	"time"
)

const (
	gcsAPI           = "https://storage.googleapis.com"
	metadataTokenURL = "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token" //nolint:gosec
	gcsLimit         = 60 * time.Second
)

type TokenSource func(ctx context.Context) (string, error)

type GCS struct {
	bucket  string
	baseURL string
	client  *http.Client
	token   TokenSource
	limit   time.Duration
}

func NewGCS(bucket string) *GCS {
	client := gcsClient()
	return &GCS{bucket: bucket, baseURL: gcsAPI, client: client, token: MetadataToken(client), limit: gcsLimit}
}

func NewGCSWith(bucket, baseURL string, client *http.Client, token TokenSource) *GCS {
	return &GCS{bucket: bucket, baseURL: baseURL, client: client, token: token, limit: gcsLimit}
}

func gcsClient() *http.Client {
	transport, ok := http.DefaultTransport.(*http.Transport)
	if !ok {
		return &http.Client{}
	}
	transport = transport.Clone()
	transport.ResponseHeaderTimeout = gcsLimit
	return &http.Client{Transport: transport}
}

func (g *GCS) Put(ctx context.Context, name, contentType string, data []byte) error {
	return g.upload(ctx, name, contentType, bytes.NewReader(data), func(req *http.Request, watched func(io.Reader) io.ReadCloser) {
		req.ContentLength = int64(len(data))
		req.GetBody = func() (io.ReadCloser, error) { return watched(bytes.NewReader(data)), nil }
	})
}

func (g *GCS) PutStream(ctx context.Context, name, contentType string, source io.Reader) error {
	return g.upload(ctx, name, contentType, source, func(*http.Request, func(io.Reader) io.ReadCloser) {})
}

func (g *GCS) upload(ctx context.Context, name, contentType string, source io.Reader, prepare func(*http.Request, func(io.Reader) io.ReadCloser)) error {
	endpoint := fmt.Sprintf("%s/upload/storage/v1/b/%s/o?uploadType=media&ifGenerationMatch=0&name=%s",
		g.baseURL, url.PathEscape(g.bucket), url.QueryEscape(name))
	watch, ctx := newStallWatch(ctx, g.limit)
	defer watch.end()
	watched := func(source io.Reader) io.ReadCloser {
		return io.NopCloser(&watchedUpload{source: source, watch: watch})
	}
	req, err := g.request(ctx, http.MethodPost, endpoint, watched(source))
	if err != nil {
		return err
	}
	prepare(req, watched)
	req.Header.Set("Content-Type", contentType)
	resp, err := g.client.Do(req)
	if err != nil {
		return fmt.Errorf("upload blob: %w", err)
	}
	defer drain(resp)
	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("upload blob: status %d", resp.StatusCode)
	}
	return nil
}

func (g *GCS) Open(ctx context.Context, name string) (io.ReadCloser, int64, error) {
	watch, ctx := newStallWatch(ctx, g.limit)
	req, err := g.request(ctx, http.MethodGet, g.objectURL(name)+"?alt=media", nil)
	if err != nil {
		watch.end()
		return nil, 0, err
	}
	resp, err := g.client.Do(req)
	if err != nil {
		watch.end()
		return nil, 0, fmt.Errorf("download blob: %w", err)
	}
	resp.Body = &watchedDownload{body: resp.Body, watch: watch}
	switch resp.StatusCode {
	case http.StatusOK:
		return resp.Body, resp.ContentLength, nil
	case http.StatusNotFound:
		drain(resp)
		return nil, 0, ErrNotFound
	default:
		drain(resp)
		return nil, 0, fmt.Errorf("download blob: status %d", resp.StatusCode)
	}
}

func (g *GCS) Delete(ctx context.Context, name string) error {
	ctx, cancel := context.WithTimeout(ctx, g.limit)
	defer cancel()
	req, err := g.request(ctx, http.MethodDelete, g.objectURL(name), nil)
	if err != nil {
		return err
	}
	resp, err := g.client.Do(req)
	if err != nil {
		return fmt.Errorf("delete blob: %w", err)
	}
	defer drain(resp)
	if resp.StatusCode != http.StatusNoContent && resp.StatusCode != http.StatusNotFound {
		return fmt.Errorf("delete blob: status %d", resp.StatusCode)
	}
	return nil
}

func (g *GCS) objectURL(name string) string {
	return fmt.Sprintf("%s/storage/v1/b/%s/o/%s", g.baseURL, url.PathEscape(g.bucket), url.PathEscape(name))
}

func (g *GCS) request(ctx context.Context, method, endpoint string, body io.Reader) (*http.Request, error) {
	token, err := g.accessToken(ctx)
	if err != nil {
		return nil, err
	}
	req, err := http.NewRequestWithContext(ctx, method, endpoint, body)
	if err != nil {
		return nil, fmt.Errorf("build blob request: %w", err)
	}
	req.Header.Set("Authorization", "Bearer "+token)
	return req, nil
}

func (g *GCS) accessToken(ctx context.Context) (string, error) {
	ctx, cancel := context.WithTimeout(ctx, g.limit)
	defer cancel()
	return g.token(ctx)
}

func drain(resp *http.Response) {
	_, _ = io.Copy(io.Discard, resp.Body)
	_ = resp.Body.Close()
}

type cachedToken struct {
	mu      sync.Mutex
	value   string
	expires time.Time
}

func MetadataToken(client *http.Client) TokenSource {
	cache := &cachedToken{}
	return func(ctx context.Context) (string, error) {
		cache.mu.Lock()
		defer cache.mu.Unlock()
		if cache.value != "" && time.Now().Before(cache.expires) {
			return cache.value, nil
		}
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, metadataTokenURL, nil)
		if err != nil {
			return "", fmt.Errorf("build token request: %w", err)
		}
		req.Header.Set("Metadata-Flavor", "Google")
		resp, err := client.Do(req)
		if err != nil {
			return "", fmt.Errorf("fetch access token: %w", err)
		}
		defer drain(resp)
		if resp.StatusCode != http.StatusOK {
			return "", fmt.Errorf("fetch access token: status %d", resp.StatusCode)
		}
		var body struct {
			AccessToken string `json:"access_token"`
			ExpiresIn   int    `json:"expires_in"`
		}
		if err := json.NewDecoder(resp.Body).Decode(&body); err != nil {
			return "", fmt.Errorf("decode access token: %w", err)
		}
		cache.value = body.AccessToken
		cache.expires = time.Now().Add(time.Duration(body.ExpiresIn)*time.Second - time.Minute)
		return cache.value, nil
	}
}
