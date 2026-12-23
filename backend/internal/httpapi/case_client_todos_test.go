package httpapi

import (
	"context"
	"fmt"
	"io"
	"net/http"
	"slices"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/blob"
	"github.com/Jyunlion/interior_design/backend/internal/store"
	"github.com/Jyunlion/interior_design/backend/internal/storetest"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/stdlib"
)

func (tc *testClient) newCase(name string) int64 {
	tc.t.Helper()
	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": name}, http.StatusCreated, &c)
	return c.ID
}

func (tc *testClient) sentChangeOrder(caseID int64, title string, replyDays int) {
	tc.t.Helper()
	var order store.ChangeOrder
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/change-orders", caseID), map[string]any{
		"title": title, "replyDays": replyDays, "items": []map[string]any{item("水電", "插座", "個", 1000, 1500)},
	}, http.StatusCreated, &order)
	tc.do(http.MethodPost, fmt.Sprintf("/api/change-orders/%d/send", order.ID), nil, http.StatusOK, nil)
}

func (tc *testClient) listedCases() map[int64]store.CaseSummary {
	tc.t.Helper()
	var cases []store.CaseWithSummary
	tc.do(http.MethodGet, "/api/cases", nil, http.StatusOK, &cases)
	summaries := map[int64]store.CaseSummary{}
	for _, c := range cases {
		summaries[c.ID] = c.Summary
	}
	return summaries
}

func (tc *testClient) seedClientTodoCases() []int64 {
	tc.t.Helper()
	empty := tc.newCase("空白案")

	busy := tc.caseWithConfirmedQuote(100000)
	tc.sentChangeOrder(busy, "追加插座", 1)
	tc.sentChangeOrder(busy, "不限期限", 0)
	milestones := tc.setMilestones(busy, 60000, 40000)
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/request", milestones[0].ID), nil, http.StatusOK, nil)
	var fee store.PaymentMilestone
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/design-fees", busy), map[string]any{"name": "設計費", "amount": 30000}, http.StatusCreated, &fee)
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/request", fee.ID), nil, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/selections", busy), store.SelectionInput{Location: "客浴", Item: "地磚", Spec: "霧面灰"}, http.StatusCreated, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/selections", busy), store.SelectionInput{Location: "客浴", Item: "地磚", Spec: "亮面白"}, http.StatusCreated, nil)
	tc.sentShareLink("/api/cases/%d/selections-link", busy)
	var note store.MeetingNote
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/meetings", busy), map[string]any{"heldOn": "2026-12-01", "title": "廚房討論", "body": "改 L 型"}, http.StatusCreated, &note)
	tc.do(http.MethodPost, fmt.Sprintf("/api/meetings/%d/send", note.ID), nil, http.StatusOK, nil)

	quoteOnly := tc.newCase("只等報價")
	var quote store.Quote
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/quotes", quoteOnly), nil, http.StatusCreated, &quote)
	tc.do(http.MethodPut, fmt.Sprintf("/api/quotes/%d", quote.ID), map[string]any{"items": []map[string]any{item("水電", "配線", "式", 1000, 80000)}}, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/send", quote.ID), nil, http.StatusOK, nil)

	selectionsWithoutLink := tc.newCase("選材未送")
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/selections", selectionsWithoutLink), store.SelectionInput{Item: "壁紙", Spec: "米白"}, http.StatusCreated, nil)

	awaitingAcceptance := tc.newCase("等驗收")
	tc.sentShareLink("/api/cases/%d/acceptance-link", awaitingAcceptance)

	openPunch := tc.newCase("缺失未修")
	tc.sentShareLink("/api/cases/%d/acceptance-link", openPunch)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/punch-items", openPunch), store.PunchItemInput{Description: "門關不緊"}, http.StatusCreated, nil)

	accepted := tc.newCase("已驗收")
	link := tc.sentShareLink("/api/cases/%d/acceptance-link", accepted)
	tc.anonymous().do(http.MethodPost, "/api/share/"+link.Token+"/confirm", map[string]string{"name": "業主"}, http.StatusOK, nil)

	settling, _ := tc.pendingSettlementCase()
	staleSettlement, _ := tc.pendingSettlementCase()
	tc.approvedChangeOrder(staleSettlement, "追加層板", 1000, 5000)

	return []int64{empty, busy, quoteOnly, selectionsWithoutLink, awaitingAcceptance, openPunch, accepted, settling, staleSettlement}
}

func TestCaseListClientTodoCountsMatchPerCaseTodos(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	ids := tc.seedClientTodoCases()

	for _, days := range []int{0, 8} {
		*tc.clock = time.Date(2026, 12, 1, 9, 0, 0, 0, time.UTC).Add(time.Duration(days) * 24 * time.Hour)
		tc.login()
		summaries := tc.listedCases()
		for _, id := range ids {
			todos := tc.designerTodos(id)
			overdue := 0
			for _, todo := range todos {
				if todo.Overdue {
					overdue++
				}
			}
			summary := summaries[id]
			if summary.ClientTodos != len(todos) || summary.OverdueClientTodos != overdue {
				t.Fatalf("day %d case %d: list %d/%d, client-todos %d/%d %+v", days, id,
					summary.ClientTodos, summary.OverdueClientTodos, len(todos), overdue, todos)
			}
		}
	}

	busy := tc.listedCases()[ids[1]]
	if busy.ClientTodos != 6 || busy.OverdueClientTodos != 3 {
		t.Fatalf("busy case after 8 days: %d todos, %d overdue", busy.ClientTodos, busy.OverdueClientTodos)
	}
	if awaiting := tc.listedCases()[ids[4]]; awaiting.ClientTodos != 1 || awaiting.OverdueClientTodos != 0 {
		t.Fatalf("acceptance case: %+v", awaiting)
	}
	if settling := tc.listedCases()[ids[7]]; settling.ClientTodos != 1 {
		t.Fatalf("settlement case: %+v", settling)
	}
	if stale := tc.listedCases()[ids[8]]; stale.ClientTodos != 0 {
		t.Fatalf("stale settlement case: %+v", stale)
	}
}

func TestProgressLinkHidesClientTodoCounts(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("分享不外洩")
	tc.sentChangeOrder(caseID, "追加插座", 1)
	*tc.clock = tc.clock.Add(5 * 24 * time.Hour)
	tc.login()
	if summary := tc.listedCases()[caseID]; summary.ClientTodos != 1 || summary.OverdueClientTodos != 1 || summary.ClientRemindsDue != 1 {
		t.Fatalf("designer list: %+v", summary)
	}
	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &link)
	response, err := http.Get(tc.server.URL + "/api/share/" + link.Token)
	if err != nil {
		t.Fatal(err)
	}
	body, _ := io.ReadAll(response.Body)
	_ = response.Body.Close()
	if strings.Contains(string(body), "clientTodos") || strings.Contains(string(body), "overdueClientTodos") || strings.Contains(string(body), "clientRemindsDue") {
		t.Fatalf("progress link leaks client todo counts: %s", body)
	}
}

type queryCounter struct {
	count      atomic.Int64
	latency    atomic.Int64
	mu         sync.Mutex
	statements []string
	roundTrips int
	running    int
	peak       int
}

type queryDepthKey struct{}

func (c *queryCounter) TraceQueryStart(ctx context.Context, _ *pgx.Conn, data pgx.TraceQueryStartData) context.Context {
	c.count.Add(1)
	c.mu.Lock()
	depth := c.roundTrips + 1
	c.running++
	c.peak = max(c.peak, c.running)
	c.statements = append(c.statements, data.SQL)
	c.mu.Unlock()
	time.Sleep(time.Duration(c.latency.Load()))
	return context.WithValue(ctx, queryDepthKey{}, depth)
}

func (c *queryCounter) TraceQueryEnd(ctx context.Context, _ *pgx.Conn, _ pgx.TraceQueryEndData) {
	depth, _ := ctx.Value(queryDepthKey{}).(int)
	c.mu.Lock()
	c.roundTrips = max(c.roundTrips, depth)
	c.running--
	c.mu.Unlock()
}

func (c *queryCounter) takeRoundTrips() int {
	c.mu.Lock()
	defer c.mu.Unlock()
	taken := c.roundTrips
	c.roundTrips = 0
	return taken
}

func (c *queryCounter) takePeak() int {
	c.mu.Lock()
	defer c.mu.Unlock()
	taken := c.peak
	c.peak = 0
	return taken
}

func (c *queryCounter) since(mark int) []string {
	c.mu.Lock()
	defer c.mu.Unlock()
	return slices.Clone(c.statements[mark:])
}

func (c *queryCounter) mark() int {
	c.mu.Lock()
	defer c.mu.Unlock()
	return len(c.statements)
}

func newQueryCountingTestClient(t *testing.T) (*testClient, *queryCounter) {
	t.Helper()
	config, err := pgx.ParseConfig(storetest.SchemaURL(t))
	if err != nil {
		t.Fatalf("parse config: %v", err)
	}
	counter := &queryCounter{}
	config.Tracer = counter
	photos, err := blob.NewDir(t.TempDir())
	if err != nil {
		t.Fatalf("photo dir: %v", err)
	}
	dataStore, err := store.Open(context.Background(), stdlib.RegisterConnConfig(config), photos)
	if err != nil {
		t.Fatalf("open store: %v", err)
	}
	t.Cleanup(func() { _ = dataStore.Close() })
	return newTestClientWithStore(t, dataStore), counter
}

func TestCaseListQueryCountDoesNotGrowWithCases(t *testing.T) {
	t.Parallel()
	tc, counter := newQueryCountingTestClient(t)
	tc.login()

	listQueries := func() int64 {
		before := counter.count.Load()
		tc.listedCases()
		return counter.count.Load() - before
	}
	first, _ := tc.pendingSettlementCase()
	tc.sentChangeOrder(first, "追加插座", 1)
	single := listQueries()
	ids := tc.seedClientTodoCases()
	*tc.clock = tc.clock.AddDate(0, 0, 4)
	tc.login()
	tc.remindSelections(ids[1], http.StatusOK)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/acceptance-reminded", ids[4]), nil, http.StatusOK, nil)
	many := listQueries()
	if many != single {
		t.Fatalf("listing 1 case ran %d queries, listing 8 cases ran %d", single, many)
	}
	t.Logf("GET /api/cases runs %d queries regardless of case count", many)
}
