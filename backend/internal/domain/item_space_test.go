package domain

import "testing"

func TestItemSpaceFoldsBlanksAndTreatsTheWholeHomeAsUnassigned(t *testing.T) {
	cases := map[string]string{"": "", "  ": "", "全室": "", " 全屋 ": "", "全室／未分": "", "主臥": "主臥", " 主臥  更衣室 ": "主臥 更衣室", "全室地坪": "全室地坪"}
	for given, want := range cases {
		if got := ItemSpace(given); got != want {
			t.Errorf("ItemSpace(%q) = %q, want %q", given, got, want)
		}
	}
}
