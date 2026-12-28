package domain

import "testing"

func TestWithdrawalsMatchThePayeeByCrewAlias(t *testing.T) {
	const amount = 35000
	owner := CrewNames{ID: 1, Name: "陳大明", Names: []string{"陳大明", "阿明水電", "師傅阿明"}}
	sharer := CrewNames{ID: 2, Name: "林志明", Names: []string{"林志明", "師傅阿明", "志明工程行"}}
	stranger := CrewNames{ID: 3, Name: "王阿明", Names: []string{"王阿明"}}
	paid := func(payee, on string) ExpenseCandidate {
		return ExpenseCandidate{Payee: payee, Amount: amount, Paid: true, SpentOn: on, PaidOn: on}
	}
	unpaid := func(payee string) ExpenseCandidate {
		return ExpenseCandidate{Payee: payee, Amount: amount, SpentOn: "2026-12-10"}
	}
	tests := []struct {
		name       string
		crews      []CrewNames
		memo       string
		candidates []ExpenseCandidate
		recorded   int
		first      int
		contested  bool
	}{
		{"the contact name finds an expense written under an alias", []CrewNames{owner}, "轉帳 陳大明", []ExpenseCandidate{paid("大華木作", "2026-12-15"), paid("阿明水電", "2026-12-13")}, 1, -1, false},
		{"an alias finds an expense written under another alias", []CrewNames{owner}, "轉帳 師傅阿明", []ExpenseCandidate{paid("大華木作", "2026-12-15"), paid("阿明水電", "2026-12-13")}, 1, -1, false},
		{"a masked contact name works too", []CrewNames{owner}, "陳*明", []ExpenseCandidate{paid("大華木作", "2026-12-15"), paid("阿明水電", "2026-12-13")}, 1, -1, false},
		{"an unpaid alias match is listed first", []CrewNames{owner}, "陳大明", []ExpenseCandidate{unpaid("大華木作"), unpaid("阿明水電")}, -1, 1, false},
		{"a shared alias never picks one of its owners", []CrewNames{owner, sharer}, "師傅阿明", []ExpenseCandidate{paid("陳大明", "2026-12-15"), paid("林志明", "2026-12-14")}, -1, 0, true},
		{"a shared alias picks nobody even when only one owner fits", []CrewNames{owner, sharer}, "師傅阿明", []ExpenseCandidate{paid("大華木作", "2026-12-15"), paid("林志明", "2026-12-14")}, -1, 1, true},
		{"an expense written under the shared alias itself is not picked", []CrewNames{owner, sharer}, "師傅阿明", []ExpenseCandidate{paid("師傅阿明", "2026-12-15")}, -1, 0, true},
		{"an own name decides although a shared alias is also there", []CrewNames{owner, sharer}, "志明工程行 師傅阿明", []ExpenseCandidate{paid("陳大明", "2026-12-15"), paid("林志明", "2026-12-14")}, 1, -1, false},
		{"a partial name of someone else does not beat a shared alias", []CrewNames{owner, sharer, stranger}, "師傅阿明", []ExpenseCandidate{paid("王阿明", "2026-12-15"), paid("林志明", "2026-12-14")}, -1, 1, true},
		{"names of two different crews pick nobody", []CrewNames{owner, sharer}, "陳大明 林志明", []ExpenseCandidate{paid("陳大明", "2026-12-15"), paid("林志明", "2026-12-14")}, -1, 0, true},
		{"a shared alias without its owners' expenses changes nothing", []CrewNames{owner, sharer}, "師傅阿明", []ExpenseCandidate{paid("大華木作", "2026-12-15")}, 0, -1, false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			book := NewPayeeBook(tt.crews)
			for i := range tt.candidates {
				tt.candidates[i].Identity = book.Identify(tt.candidates[i].Payee)
			}
			match := MatchWithdrawals([]BankWithdrawal{{Date: "2026-12-15", Amount: amount, Memo: tt.memo}}, tt.candidates)[0]
			recorded, first := -1, -1
			if match.Recorded != nil {
				recorded = match.Recorded.Candidate
			}
			if len(match.Possible) > 0 {
				first = match.Possible[0].Candidate
			}
			if recorded != tt.recorded || first != tt.first || match.Contested != tt.contested {
				t.Errorf("recorded %d, first possible %d, contested %v; want %d, %d, %v", recorded, first, match.Contested, tt.recorded, tt.first, tt.contested)
			}
		})
	}
}

func TestPayeeBookKeepsOneCrewsRepeatedNameUnshared(t *testing.T) {
	book := NewPayeeBook([]CrewNames{{ID: 1, Name: "Amy", Names: []string{"Amy", " amy ", ""}}})
	if got := book.Identify("AMY"); got.CrewID != 1 || len(got.SharedNames) != 0 {
		t.Fatalf("identity = %+v", got)
	}
	if got := book.Identify("Bob"); got.CrewID != 0 || got.CrewName != "" {
		t.Fatalf("unknown payee = %+v", got)
	}
}

func TestNamesakesOutsideTheBookAreToldApartByPhone(t *testing.T) {
	visit := func(caseID int64, trade, name, phone string) VisitPhone {
		return VisitPhone{WorkPlace: WorkPlace{CaseID: caseID, Trade: trade}, Name: name, Phone: phone}
	}
	book := NewPayeeBook([]CrewNames{{ID: 1, Name: "Amy", Names: []string{"Amy"}}},
		visit(1, "水電", "陳師傅", "0911"), visit(2, "水電", "陳師傅", "0922"), visit(3, "木作", " 陳師傅", "0911"), visit(3, "油漆", "陳師傅", "0922"),
		visit(1, "水電", "冠軍建材", "02111"), visit(2, "水電", "冠軍建材", "02222"),
		visit(1, "水電", "Amy", "0911"), visit(2, "水電", "Amy", "0922"))
	at := func(payee string, caseID int64, trade string) string {
		return book.PersonKeyAt(payee, WorkPlace{CaseID: caseID, Trade: trade})
	}
	first, second := at("陳師傅", 1, "水電"), at("陳師傅", 2, "")
	if first == second || at("陳師傅", 3, "木作") != first || at("陳師傅", 3, "油漆") != second {
		t.Fatalf("by phone: %s, %s, %s, %s", first, second, at("陳師傅", 3, "木作"), at("陳師傅", 3, "油漆"))
	}
	unknown := at("陳師傅", 3, "泥作")
	if unknown == first || unknown == second || at("陳師傅", 4, "水電") == first {
		t.Fatalf("work without a phone was given to %s", unknown)
	}
	for _, payee := range []string{"冠軍建材", "Amy", "沒有電話的"} {
		if at(payee, 1, "水電") != at(payee, 2, "水電") || book.HasNamesakes(payee) {
			t.Errorf("%s was split", payee)
		}
	}
}

func TestOnlyTheNameIsKnownWhenPayingAcrossCases(t *testing.T) {
	place := func(caseID int64, trade string) WorkPlace { return WorkPlace{CaseID: caseID, Trade: trade} }
	book := NewPayeeBook([]CrewNames{{ID: 1, Name: "Amy", Names: []string{"Amy"}}}, VisitPhone{WorkPlace: place(1, "水電"), Name: "林師傅", Phone: "0911"}, VisitPhone{WorkPlace: place(2, "水電"), Name: "林師傅", Phone: "0911"})
	for _, tt := range []struct {
		name   string
		payee  string
		places []WorkPlace
		want   bool
	}{
		{"two cases", "陳師傅", []WorkPlace{place(1, "水電"), place(2, "水電")}, true},
		{"two trades in one case", "陳師傅", []WorkPlace{place(1, "水電"), place(1, "木作")}, true},
		{"one job, one entry without a trade", "陳師傅", []WorkPlace{place(1, "水電"), place(1, "")}, false},
		{"the same phone on both sites", "林師傅", []WorkPlace{place(1, "水電"), place(2, "水電")}, false},
		{"a site without that phone", "林師傅", []WorkPlace{place(1, "水電"), place(3, "水電")}, true},
		{"in the contact book", "Amy", []WorkPlace{place(1, "水電"), place(2, "水電")}, false},
		{"a shop", "冠軍建材", []WorkPlace{place(1, "磁磚"), place(2, "衛浴")}, false},
	} {
		if got := book.SameByNameOnly(tt.payee, tt.places); got != tt.want {
			t.Errorf("%s: %v", tt.name, got)
		}
	}
}
