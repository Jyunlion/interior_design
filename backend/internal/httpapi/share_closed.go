package httpapi

import (
	"log/slog"
	"net/http"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

const unknownLinkMessage = "連結已失效，請向設計師索取新連結"

const reissuedPaymentMessage = "這是舊的請款連結，設計師已重新傳送請款，請打開 LINE 對話裡最新的請款連結。找不到的話，請先問設計師再付款。"

var closedDocumentNames = map[store.ShareKind]string{
	store.ShareQuote:       "報價",
	store.ShareChangeOrder: "變更單",
	store.ShareMeeting:     "會議紀錄",
	store.SharePortfolio:   "作品集",

	store.ShareConstructionContract: "工程合約書",
}

const (
	cancelledAcceptanceMessage = "先前的驗收簽名已由設計師取消，確認都完成後會再傳連結請您簽一次。"
	resentAcceptanceMessage    = "這是舊的驗收連結，先前的簽名已取消，請打開 LINE 對話裡最新的驗收連結再簽一次。"
)

func closedLinkMessage(link store.ClosedShareLink) string {
	if link.Kind == store.ShareAcceptance && link.Withdrawn {
		if link.Resent {
			return resentAcceptanceMessage
		}
		return cancelledAcceptanceMessage
	}
	if link.Kind == store.ShareCrewAsk {
		return "這次已經不用麻煩您了，謝謝。"
	}
	if link.Kind == store.ShareSiteWall {
		return "這張施工單的 QR code 停用了。現場如果有貼新的一張請掃新的，沒有的話請直接問設計師。"
	}
	name, ok := closedDocumentNames[link.Kind]
	switch {
	case !ok:
		return unknownLinkMessage
	case link.Resent && !link.Changed:
		return "這是舊的" + name + "連結，設計師已重新傳送，請打開 LINE 對話裡最新的" + name + "連結。"
	case link.Resent:
		return "這是舊的" + name + "連結，設計師已更新並重新傳送，請打開 LINE 對話裡最新的" + name + "連結。"
	default:
		return "這份" + name + "的連結已停用，設計師更新後會再傳新的連結給您。"
	}
}

func (a *api) writeClosedLink(w http.ResponseWriter, r *http.Request) {
	link, err := a.store.ClosedShareLink(r.Context(), r.PathValue("token"))
	if err != nil {
		writeError(w, http.StatusNotFound, "link_not_found", unknownLinkMessage)
		return
	}
	studio, err := a.crewStudio(r.Context())
	if err != nil {
		slog.Error("load studio for closed link", "error", err)
	}
	if link.Kind == store.SharePayment && link.Withdrawn && link.Requested {
		writeJSON(w, http.StatusGone, errorResponse{Error: "payment_reissued", Message: reissuedPaymentMessage, Studio: studio})
		return
	}
	if link.Kind == store.SharePayment && link.Withdrawn {
		writeJSON(w, http.StatusGone, errorResponse{Error: "payment_withdrawn", Message: "此請款已撤回，目前不需要付款。如有疑問請聯絡設計師。", Studio: studio})
		return
	}
	writeJSON(w, http.StatusNotFound, errorResponse{Error: "link_not_found", Message: closedLinkMessage(link), Studio: studio})
}
