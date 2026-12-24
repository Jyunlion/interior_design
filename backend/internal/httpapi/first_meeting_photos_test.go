package httpapi

import (
	"fmt"
	"net/http"
	"slices"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) saveFirstMeetingPhotos(caseID int64, input store.FirstMeetingPhotosInput) store.FirstMeeting {
	tc.t.Helper()
	var meeting store.FirstMeeting
	tc.do(http.MethodPost, firstMeetingURL(caseID)+"/photos", input, http.StatusOK, &meeting)
	return meeting
}

func styleNeed(question, text string) store.NeedInput {
	return store.NeedInput{Space: "全室", Text: text, Priority: store.NeedWant, SourceKey: "meeting:" + question + "=" + text}
}

func liked(id int64) store.FirstMeetingPhoto {
	return store.FirstMeetingPhoto{InspirationID: id, Reaction: store.ProposalLiked}
}

func disliked(id int64) store.FirstMeetingPhoto {
	return store.FirstMeetingPhoto{InspirationID: id, Reaction: store.ProposalDisliked}
}

func needTexts(needs []store.Need) []string {
	texts := []string{}
	for _, need := range needs {
		texts = append(texts, need.Text)
	}
	return texts
}

func answerTo(meeting store.FirstMeeting, key string) store.FirstMeetingAnswer {
	index := slices.IndexFunc(meeting.Answers, func(answer store.FirstMeetingAnswer) bool { return answer.Key == key })
	if index < 0 {
		return store.FirstMeetingAnswer{}
	}
	return meeting.Answers[index]
}

func TestPhotosSeenTogetherBecomeStyleAnswersAndNeedsWithoutDuplicates(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	first, second, third := tc.newInspiration("a", store.InspirationBatchInput{}).ID, tc.newInspiration("b", store.InspirationBatchInput{}).ID, tc.newInspiration("c", store.InspirationBatchInput{}).ID
	tc.answerFirstMeeting(caseID, store.FirstMeetingAnswer{Key: "stylesLiked", Picked: []string{"nordic"}, Note: "木頭色"})
	tc.applyFirstMeeting(caseID, store.FirstMeetingApplyInput{Needs: []store.NeedInput{
		{Space: "全室", Text: "喜歡的風格：北歐", Priority: store.NeedWant, SourceKey: "intake:stylesLiked"},
		{Space: "主臥", Text: "更衣室", Priority: store.NeedWant},
	}})

	saved := tc.saveFirstMeetingPhotos(caseID, store.FirstMeetingPhotosInput{
		Photos: []store.FirstMeetingPhoto{liked(first), disliked(second)}, StylesLiked: []string{"cream"}, StylesDisliked: []string{"industrial"},
		Needs: []store.NeedInput{styleNeed("stylesLiked", "喜歡的風格：奶油風"), styleNeed("stylesDisliked", "不要的風格：工業風")},
	})
	if texts := needTexts(saved.Needs); !slices.Equal(texts, []string{"喜歡的風格：奶油風", "更衣室", "不要的風格：工業風"}) {
		t.Fatalf("needs = %q", texts)
	}
	if answer := answerTo(saved, "stylesLiked"); !slices.Equal(answer.Picked, []string{"cream"}) || answer.Note != "木頭色" {
		t.Fatalf("liked styles = %+v", answer)
	}
	if !slices.Equal(saved.Photos, []store.FirstMeetingPhoto{liked(first), disliked(second)}) {
		t.Fatalf("photos = %+v", saved.Photos)
	}

	added := tc.saveFirstMeetingPhotos(caseID, store.FirstMeetingPhotosInput{Photos: []store.FirstMeetingPhoto{liked(second), liked(third)}, StylesLiked: []string{"cream"}, Needs: []store.NeedInput{styleNeed("stylesLiked", "喜歡的風格：奶油風")}})
	if texts := needTexts(added.Needs); !slices.Equal(texts, []string{"喜歡的風格：奶油風", "更衣室"}) {
		t.Fatalf("needs after seeing more = %q", texts)
	}
	if answer := answerTo(added, "stylesDisliked"); answer.Key != "" || len(added.Photos) != 3 || slices.Contains(added.Photos, disliked(second)) {
		t.Fatalf("after seeing more: %+v, %+v", answer, added.Photos)
	}

	again := tc.saveFirstMeetingPhotos(caseID, store.FirstMeetingPhotosInput{Photos: []store.FirstMeetingPhoto{disliked(third)}, Replace: true})
	if len(again.Photos) != 1 || again.Photos[0] != disliked(third) || !slices.Equal(needTexts(again.Needs), []string{"更衣室"}) {
		t.Fatalf("after starting over: %+v, %q", again.Photos, needTexts(again.Needs))
	}
	tc.do(http.MethodDelete, fmt.Sprintf("/api/inspirations/%d", third), nil, http.StatusNoContent, nil)
	if left := tc.firstMeeting(caseID).Photos; len(left) != 0 {
		t.Fatalf("a deleted photo keeps no reaction: %+v", left)
	}
	if gone := tc.saveFirstMeetingPhotos(caseID, store.FirstMeetingPhotosInput{Photos: []store.FirstMeetingPhoto{liked(third), liked(first)}}); !slices.Equal(gone.Photos, []store.FirstMeetingPhoto{liked(first)}) {
		t.Fatalf("a photo deleted in between is left out: %+v", gone.Photos)
	}
}

func TestTheLatestStyleAnswerSaysWhereItCameFrom(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	photo := tc.newInspiration("a", store.InspirationBatchInput{}).ID
	tc.answerFirstMeeting(caseID, store.FirstMeetingAnswer{Key: "stylesLiked", Picked: []string{"nordic"}})
	expect := func(want bool, when string) {
		t.Helper()
		if got := tc.firstMeeting(caseID).StylesFromPhotos; got != want {
			t.Errorf("%s: styles from photos = %v, want %v", when, got, want)
		}
		*tc.clock = tc.clock.Add(time.Minute)
	}
	expect(false, "before looking at photos")
	tc.saveFirstMeetingPhotos(caseID, store.FirstMeetingPhotosInput{Photos: []store.FirstMeetingPhoto{disliked(photo)}, StylesDisliked: []string{"nordic"}})
	expect(true, "after looking at photos")
	tc.answerFirstMeeting(caseID, store.FirstMeetingAnswer{Key: "budget", Value: "120-150"})
	expect(true, "after another question")
	tc.answerFirstMeeting(caseID, store.FirstMeetingAnswer{Key: "stylesLiked", Picked: []string{"cream"}})
	expect(false, "after she corrected the styles by hand")
}

func TestAStyleNeedTheListAlreadyHasIsNotWrittenTwice(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	photo := tc.newInspiration("a", store.InspirationBatchInput{}).ID
	tc.applyFirstMeeting(caseID, store.FirstMeetingApplyInput{Needs: []store.NeedInput{
		{Space: "全室", Text: "喜歡的風格：奶油風", Priority: store.NeedWant},
		{Space: "全室", Text: "喜歡的風格：北歐", Priority: store.NeedWant, SourceKey: "meeting:stylesLiked=喜歡的風格：北歐"},
	}})
	saved := tc.saveFirstMeetingPhotos(caseID, store.FirstMeetingPhotosInput{Photos: []store.FirstMeetingPhoto{liked(photo)}, StylesLiked: []string{"cream"}, Needs: []store.NeedInput{styleNeed("stylesLiked", "喜歡的風格：奶油風")}})
	if texts := needTexts(saved.Needs); !slices.Equal(texts, []string{"喜歡的風格：奶油風"}) {
		t.Fatalf("needs = %q", texts)
	}
}

func TestPhotosSeenTogetherAreChecked(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	photo := tc.newInspiration("a", store.InspirationBatchInput{}).ID
	marked := []store.FirstMeetingPhoto{liked(photo)}
	for name, bad := range map[string]store.FirstMeetingPhotosInput{
		"nothing marked":      {},
		"unknown reaction":    {Photos: []store.FirstMeetingPhoto{{InspirationID: photo, Reaction: "skip"}}},
		"marked twice":        {Photos: []store.FirstMeetingPhoto{liked(photo), disliked(photo)}},
		"unknown style":       {Photos: marked, StylesLiked: []string{"baroque"}},
		"liked and disliked":  {Photos: marked, StylesLiked: []string{"cream"}, StylesDisliked: []string{"cream"}},
		"some other need":     {Photos: marked, Needs: []store.NeedInput{{Space: "全室", Text: "中島", Priority: store.NeedWant, SourceKey: "meeting:spaces:kitchen"}}},
		"two liked summaries": {Photos: marked, Needs: []store.NeedInput{styleNeed("stylesLiked", "喜歡的風格：北歐"), styleNeed("stylesLiked", "喜歡的風格：奶油風")}},
	} {
		t.Run(name, func(t *testing.T) {
			tc.do(http.MethodPost, firstMeetingURL(caseID)+"/photos", bad, http.StatusBadRequest, nil)
		})
	}
	tc.do(http.MethodPost, firstMeetingURL(999)+"/photos", store.FirstMeetingPhotosInput{Photos: marked}, http.StatusNotFound, nil)
	tc.anonymous().do(http.MethodPost, firstMeetingURL(caseID)+"/photos", store.FirstMeetingPhotosInput{Photos: marked}, http.StatusUnauthorized, nil)
}
