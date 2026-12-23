package httpapi

import (
	"net/http"
	"slices"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type shareClientItemSize struct {
	store.ClientItemSpec
	PhotoIDs []int64                   `json:"photoIds"`
	Gaps     []store.ClientItemSizeGap `json:"gaps"`
	Revision int                       `json:"revision"`
	Used     bool                      `json:"used"`
}

func sharedItemSize(item store.ClientItem) *shareClientItemSize {
	if !item.NeedsSize {
		return nil
	}
	return &shareClientItemSize{ClientItemSpec: item.Size.ClientItemSpec, PhotoIDs: item.Size.PhotoIDs, Gaps: item.Size.Gaps, Revision: item.Size.Revision, Used: item.Size.Used != nil}
}

func (a *api) replyShareClientItemSize(w http.ResponseWriter, r *http.Request) {
	link, ok := a.progressLinkFor(w, r, func(c store.Case) bool { return c.AcceptedAt == nil }, "已經驗收，尺寸要改請直接跟設計師說")
	if !ok {
		return
	}
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	var input store.ClientItemSizeReplyInput
	if !decodeJSON(w, r, &input) {
		return
	}
	if _, err := a.store.ReplyClientItemSize(r.Context(), link.CaseID, id, input); err != nil {
		writeStoreError(w, err)
		return
	}
	view, err := a.buildShareView(r.Context(), link)
	respond(w, http.StatusOK, view, err)
}

func itemSizesTodo(sources clientTodoSources) []clientTodo {
	missing := slices.DeleteFunc(slices.Clone(sources.ClientItems), func(item store.ClientItem) bool { return !item.AwaitsClientSize() })
	if len(missing) == 0 {
		return nil
	}
	share := sources.SizesShare
	todo := clientTodo{Kind: todoItemSizes, Title: "家電家具尺寸", Count: len(missing), targetID: sources.Case.ID,
		unsent: store.SizesUnsent(missing, share.SentAt), remindedAt: share.LastRemindedAt, remindCount: share.RemindCount}
	if !todo.unsent {
		todo.since = share.SentAt
	}
	return []clientTodo{todo}
}
