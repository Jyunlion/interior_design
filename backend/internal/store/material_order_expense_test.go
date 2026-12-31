package store_test

import (
	"context"
	"errors"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/blob"
	"github.com/Jyunlion/interior_design/backend/internal/store"
	"github.com/Jyunlion/interior_design/backend/internal/storetest"
)

func TestMaterialOrderExpenseLinksAndClearsOnExpenseDelete(t *testing.T) {
	ctx := context.Background()
	photos, err := blob.NewDir(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	s, err := store.Open(ctx, storetest.SchemaURL(t), photos)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = s.Close() }()
	created, err := s.CreateCase(ctx, store.NewCaseInput{CaseInput: store.CaseInput{Name: "王宅"}})
	if err != nil {
		t.Fatal(err)
	}
	order, err := s.CreateMaterialOrder(ctx, created.ID, store.MaterialOrderInput{Item: "地磚", Vendor: "大同建材", Trade: "泥作"})
	if err != nil {
		t.Fatal(err)
	}
	expense := store.ExpenseInput{SpentOn: "2026-12-01", Payee: "大同建材", Trade: "泥作", Amount: 12000, Note: "地磚", Paid: true, PaidOn: "2026-12-01"}
	if _, err := s.CreateMaterialOrderExpense(ctx, order.ID, expense); !errors.Is(err, store.ErrWrongState) {
		t.Fatalf("open order err = %v", err)
	}
	if _, err := s.MarkMaterialOrderArrived(ctx, order.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := s.CreateMaterialOrderExpense(ctx, order.ID, store.ExpenseInput{SpentOn: "2026-12-01", Payee: "大同建材"}); !errors.Is(err, store.ErrInvalid) {
		t.Fatalf("missing amount err = %v", err)
	}
	linked, err := s.CreateMaterialOrderExpense(ctx, order.ID, expense)
	if err != nil {
		t.Fatal(err)
	}
	if linked.ExpenseID == nil || linked.ExpenseAmount != 12000 {
		t.Fatalf("linked = %+v", linked)
	}
	if _, err := s.CreateMaterialOrderExpense(ctx, order.ID, expense); !errors.Is(err, store.ErrWrongState) {
		t.Fatalf("second expense err = %v", err)
	}
	expenses, err := s.ListExpenses(ctx, created.ID)
	if err != nil || len(expenses) != 1 || expenses[0].ID != *linked.ExpenseID || expenses[0].Amount != 12000 {
		t.Fatalf("expenses = %+v, err = %v", expenses, err)
	}
	if err := s.DeleteExpense(ctx, *linked.ExpenseID); err != nil {
		t.Fatal(err)
	}
	orders, err := s.ListMaterialOrders(ctx, created.ID)
	if err != nil || len(orders) != 1 || orders[0].ExpenseID != nil || orders[0].ExpenseAmount != 0 {
		t.Fatalf("orders after delete = %+v, err = %v", orders, err)
	}
	if _, err := s.CreateMaterialOrderExpense(ctx, 999999, expense); !errors.Is(err, store.ErrNotFound) {
		t.Fatalf("missing order err = %v", err)
	}
}
