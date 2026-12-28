package domain

import "testing"

func TestAskOfKnowsWhatIsAskedAbout(t *testing.T) {
	t.Parallel()
	for term, want := range map[string]AskKind{"主臥": AskSpace, "主浴": AskSpace, "臥室": AskSpace, "全室": AskSpace, "水電": AskTrade, "水電師傅": AskTrade, "土水": AskTrade, "報價": AskQuote, "請款": AskPayment, "進度": AskProgress, "冰箱": AskMoveIn, "細清": AskMoveIn, "清潔": AskTrade, "林小姐": "", "漏水": "", "12": "", "吧台": ""} {
		if ask, _ := AskOf(term); ask.Kind != want {
			t.Errorf("AskOf(%q) = %q, want %q", term, ask.Kind, want)
		}
	}
}

func TestSplitAskTakesTheCaseOffTheThing(t *testing.T) {
	t.Parallel()
	for term, want := range map[string]string{"王12主臥": "王12/主臥", "主臥林": "林/主臥", "林主臥浴室": "林/主臥浴室", "板橋水電": "板橋/水電", "林報價單": "林/報價單", "林宅冰箱": "林宅/冰箱", "王12": "/", "主臥": "/"} {
		rest, ask, _ := SplitAsk(term)
		if got := rest + "/" + ask.Word; got != want {
			t.Errorf("SplitAsk(%q) = %q, want %q", term, got, want)
		}
	}
}

func TestMatchNameKeepsNumbersWhole(t *testing.T) {
	t.Parallel()
	const text = "中山區住宅翻修 12\n王小明\n台北市中山北路 3 號"
	for term, want := range map[string]NameMatch{"中山": NameWritten, "12": NameWritten, "1": NameMissing, "2": NameMissing, "王12": NameInPieces, "中山12": NameInPieces, "王1": NameMissing, "林12": NameMissing} {
		if got := MatchName(text, term); got != want {
			t.Errorf("MatchName(%q) = %d, want %d", term, got, want)
		}
	}
	if MatchName("王12先生", "王12") != NameWritten || MatchName("王120先生", "王12") != NameMissing {
		t.Error("a number written in a name has to match as a whole")
	}
}

func TestPhoneOfReadsHowPeopleWriteNumbers(t *testing.T) {
	t.Parallel()
	for term, want := range map[string]string{"0912-345-678": "0912345678", "0912 345 678": "0912345678", "+886 912 345 678": "0912345678", "５６７８": "5678", "王12": "", "100%": ""} {
		if got := PhoneOf(term); got != want {
			t.Errorf("PhoneOf(%q) = %q, want %q", term, got, want)
		}
	}
}
