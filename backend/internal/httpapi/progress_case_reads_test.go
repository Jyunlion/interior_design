package httpapi

import (
	"context"
	"encoding/json"
	"reflect"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func marshalForCompare(t *testing.T, value any) string {
	t.Helper()
	encoded, err := json.Marshal(value)
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}
	return string(encoded)
}

func TestCaseReadsKeepProgressAndClientTodosUnchanged(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	seed := tc.seedLeakSweepCase()
	link, err := tc.store.ResolveShareLink(context.Background(), seed.links[store.ShareProgress])
	if err != nil {
		t.Fatalf("resolve progress link: %v", err)
	}
	c, err := tc.store.GetCase(context.Background(), link.CaseID)
	if err != nil {
		t.Fatalf("get case: %v", err)
	}
	a := &api{store: tc.store}
	plain := store.WithLoadedCase(context.Background(), c)
	shared := store.WithCaseReads(plain, c.ID)

	before, err := a.buildProgress(plain, c)
	if err != nil {
		t.Fatalf("progress without case reads: %v", err)
	}
	after, err := a.buildProgress(shared, c)
	if err != nil {
		t.Fatalf("progress with case reads: %v", err)
	}
	if got, want := marshalForCompare(t, after), marshalForCompare(t, before); got != want {
		t.Errorf("progress changed with case reads:\n got %s\nwant %s", got, want)
	}
	if len(before.SiteLogs) == 0 || len(before.SiteLogs[0].PhotoIDs) == 0 || len(before.ChangeOrders) == 0 || before.Quote == nil || len(before.Todos) == 0 {
		t.Fatalf("fixture is not rich enough: %+v", before)
	}

	full, err := tc.store.GetCaseWithSummary(context.Background(), c.ID)
	if err != nil {
		t.Fatalf("case summary: %v", err)
	}
	if got, want := marshalForCompare(t, before.Summary), marshalForCompare(t, clientProgressSummary(full.Summary)); got != want {
		t.Errorf("client summary differs from the designer summary:\n got %s\nwant %s", got, want)
	}

	todosBefore, err := a.caseClientTodos(plain, c.ID)
	if err != nil {
		t.Fatalf("client todos without case reads: %v", err)
	}
	todosAfter, err := a.caseClientTodos(shared, c.ID)
	if err != nil {
		t.Fatalf("client todos with case reads: %v", err)
	}
	if len(todosBefore) == 0 {
		t.Fatal("fixture has no client todos")
	}
	if !reflect.DeepEqual(todosAfter, todosBefore) {
		t.Errorf("client todos changed with case reads:\n got %+v\nwant %+v", todosAfter, todosBefore)
	}
}
