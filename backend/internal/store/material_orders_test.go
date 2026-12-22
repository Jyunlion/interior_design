package store

import (
	"errors"
	"reflect"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

func TestMaterialOrderInputNormalizes(t *testing.T) {
	got, err := MaterialOrderInput{Item: "  霧面灰   地磚 ", Vendor: " 大同建材 ", Trade: " 泥作 ", ExpectedOn: "2026-12-25"}.normalized("2026-12-19")
	if err != nil {
		t.Fatal(err)
	}
	want := MaterialOrderInput{Item: "霧面灰 地磚", Vendor: "大同建材", Trade: "泥作", OrderedOn: "2026-12-19", ExpectedOn: "2026-12-25"}
	if got != want {
		t.Fatalf("got %+v, want %+v", got, want)
	}
}

func TestMaterialOrderInputRejects(t *testing.T) {
	cases := map[string]MaterialOrderInput{
		"missing item":            {Item: " "},
		"item too long":           {Item: strings.Repeat("磚", maxMaterialOrderItemRunes+1)},
		"vendor too long":         {Item: "磚", Vendor: strings.Repeat("行", maxMaterialOrderVendorRunes+1)},
		"note too long":           {Item: "磚", Note: strings.Repeat("註", maxMaterialOrderNoteRunes+1)},
		"bad order date":          {Item: "磚", OrderedOn: "12/19"},
		"bad expected date":       {Item: "磚", ExpectedOn: "2026-13-01"},
		"expected before ordered": {Item: "磚", OrderedOn: "2026-12-19", ExpectedOn: "2026-12-18"},
	}
	for name, input := range cases {
		t.Run(name, func(t *testing.T) {
			if _, err := input.normalized("2026-12-19"); !errors.Is(err, ErrInvalid) {
				t.Fatalf("err = %v", err)
			}
		})
	}
}

func TestCountMaterialOrderWarningsCountsEachOrderOnceWithOverdueFirst(t *testing.T) {
	orders := []MaterialOrder{
		{CaseID: 1, Warnings: []domain.MaterialOrderWarning{domain.MaterialOrderLateForCrew, domain.MaterialOrderOverdue}},
		{CaseID: 1, Warnings: []domain.MaterialOrderWarning{domain.MaterialOrderLateForCrew}},
		{CaseID: 1, Warnings: []domain.MaterialOrderWarning{}},
		{CaseID: 2, Warnings: []domain.MaterialOrderWarning{domain.MaterialOrderOverdue}},
		{CaseID: 3, Warnings: []domain.MaterialOrderWarning{}},
	}
	want := map[int64]materialOrderCounts{1: {overdue: 1, late: 1}, 2: {overdue: 1}}
	if got := countMaterialOrderWarnings(orders); !reflect.DeepEqual(got, want) {
		t.Fatalf("got %+v, want %+v", got, want)
	}
}
