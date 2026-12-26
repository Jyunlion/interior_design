package httpapi

import (
	"container/list"
	"sync"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

const (
	shareCacheTTL     = 10 * time.Minute
	shareCacheEntries = 200
)

type unseenDays struct {
	decide []store.ShownDecideDay
	moveIn *store.MoveInDays
}

type shareViewEntry struct {
	token          string
	body           []byte
	version        uint64
	day            string
	expires        time.Time
	openRecordedAt time.Time

	unseen unseenDays
}

type shareViewCache struct {
	mu      sync.Mutex
	version *dataVersion
	now     func() time.Time
	limit   int
	order   *list.List
	entries map[string]*list.Element
}

type shareViewStamp struct {
	version uint64
	day     string
}

type shareViewHit struct {
	body       []byte
	recordOpen bool

	unseen unseenDays
}

func newShareViewCache(version *dataVersion, now func() time.Time, limit int) *shareViewCache {
	return &shareViewCache{version: version, now: now, limit: limit, order: list.New(), entries: map[string]*list.Element{}}
}

func taipeiDay(t time.Time) string {
	return t.In(taipei).Format(time.DateOnly)
}

func (c *shareViewCache) stamp() shareViewStamp {
	return shareViewStamp{version: c.version.current(), day: taipeiDay(c.now())}
}

func (c *shareViewCache) lookup(token string) (shareViewHit, bool) {
	c.mu.Lock()
	defer c.mu.Unlock()
	element, ok := c.entries[token]
	if !ok {
		return shareViewHit{}, false
	}
	entry := element.Value.(*shareViewEntry)
	now := c.now()
	if entry.version != c.version.current() || entry.day != taipeiDay(now) || !now.Before(entry.expires) {
		c.remove(element)
		return shareViewHit{}, false
	}
	c.order.MoveToFront(element)
	recordOpen := entry.openRecordedAt.IsZero() || !now.Before(entry.openRecordedAt.Add(store.LinkVisitWindow))
	return shareViewHit{body: entry.body, recordOpen: recordOpen, unseen: entry.unseen}, true
}

func (c *shareViewCache) store(token string, body []byte, stamp shareViewStamp, openRecordedAt time.Time, unseen ...unseenDays) {
	c.mu.Lock()
	defer c.mu.Unlock()
	now := c.now()
	if stamp.version != c.version.current() || stamp.day != taipeiDay(now) {
		return
	}
	if element, ok := c.entries[token]; ok {
		c.remove(element)
	}
	entry := &shareViewEntry{token: token, body: body, version: stamp.version, day: stamp.day, expires: now.Add(shareCacheTTL), openRecordedAt: openRecordedAt}
	if len(unseen) > 0 {
		entry.unseen = unseen[0]
	}
	c.entries[token] = c.order.PushFront(entry)
	for c.order.Len() > c.limit {
		c.remove(c.order.Back())
	}
}

func (c *shareViewCache) openRecorded(token string, at time.Time) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if element, ok := c.entries[token]; ok {
		element.Value.(*shareViewEntry).openRecordedAt = at
	}
}

func (c *shareViewCache) remove(element *list.Element) {
	c.order.Remove(element)
	delete(c.entries, element.Value.(*shareViewEntry).token)
}

func (c *shareViewCache) size() int {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.order.Len()
}
