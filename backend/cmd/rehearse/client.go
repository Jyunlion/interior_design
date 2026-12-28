package main

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/cookiejar"
	"strings"
	"time"
)

type page struct {
	route string
	path  string
}

type answer struct {
	page        page
	status      int
	contentType string
	body        []byte
}

type answers map[string]answer

type client struct {
	base      string
	serverLog func() string
	designer  *http.Client
	visitor   *http.Client
	requests  int
}

func newClient(ctx context.Context, base string) (*client, error) {
	jar, err := cookiejar.New(nil)
	if err != nil {
		return nil, err
	}
	c := &client{base: base, designer: &http.Client{Jar: jar, Timeout: time.Minute}, visitor: &http.Client{Timeout: time.Minute}}
	return c, c.send(ctx, http.MethodPost, "/api/auth/login", map[string]string{"password": password}, nil)
}

func (c *client) get(ctx context.Context, page page) (answer, error) {
	return c.do(ctx, http.MethodGet, page, "", nil)
}

func (c *client) read(ctx context.Context, path string, into any) error {
	return c.send(ctx, http.MethodGet, path, nil, into)
}

func (c *client) post(ctx context.Context, path string, input, into any) error {
	return c.send(ctx, http.MethodPost, path, input, into)
}

func (c *client) put(ctx context.Context, path string, input any) error {
	return c.send(ctx, http.MethodPut, path, input, nil)
}

func (c *client) send(ctx context.Context, method, path string, input, into any) error {
	var body []byte
	if input != nil {
		encoded, err := json.Marshal(input)
		if err != nil {
			return err
		}
		body = encoded
	}
	return c.sendBody(ctx, method, path, "application/json", body, into)
}

func (c *client) sendBody(ctx context.Context, method, path, contentType string, body []byte, into any) error {
	got, err := c.do(ctx, method, page{path: path}, contentType, body)
	if err != nil {
		return err
	}
	if got.status >= http.StatusBadRequest {
		return fmt.Errorf("%s %s: %d %s", method, path, got.status, shorten(string(got.body)))
	}
	if into == nil {
		return nil
	}
	if err := json.Unmarshal(got.body, into); err != nil {
		return fmt.Errorf("%s %s: %w", method, path, err)
	}
	return nil
}

func (c *client) do(ctx context.Context, method string, page page, contentType string, body []byte) (answer, error) {
	request, err := http.NewRequestWithContext(ctx, method, c.base+page.path, bytes.NewReader(body))
	if err != nil {
		return answer{}, err
	}
	if contentType != "" {
		request.Header.Set("Content-Type", contentType)
	}
	c.requests++
	request.Header.Set("X-Forwarded-For", fmt.Sprintf("10.0.%d.%d", c.requests/250, c.requests%250+1))
	person := c.designer
	if strings.HasPrefix(page.path, "/api/share/") || strings.HasPrefix(page.path, "/api/calendar/") {
		person = c.visitor
	}
	response, err := person.Do(request)
	if err != nil {
		return answer{}, err
	}
	defer func() { _ = response.Body.Close() }()
	content, err := io.ReadAll(response.Body)
	if err != nil {
		return answer{}, fmt.Errorf("%s %s: %w", method, page.path, err)
	}
	return answer{page: page, status: response.StatusCode, contentType: response.Header.Get("Content-Type"), body: content}, nil
}
