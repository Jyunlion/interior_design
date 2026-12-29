package httpapi

import (
	"bytes"
	"context"
	"errors"
	"html"
	"log/slog"
	"net/http"
	"regexp"
	"strings"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

const (
	sharePreviewImage   = "share-preview.png"
	sharePreviewTimeout = 2 * time.Second
)

type shareMeta struct {
	kind        store.ShareKind
	title       string
	description string
	color       string
}

type shareMetaLookup func(r *http.Request, sharePath string) shareMeta

var unknownShareMeta = shareMeta{title: "室內設計文件", description: "打開連結查看內容。"}

var progressPageMeta = map[string]shareMeta{
	"/closing": {title: "結案資料", description: "打開查看保固、保養須知與完工資料，可以列印或存成 PDF。"},
	"/final":   {title: "定案內容", description: "打開查看每個空間確認過的選材、櫃體、插座、燈具、室內門、冷氣與尺寸，可以列印或存成 PDF。"},
}

var shareMetaByKind = map[store.ShareKind]shareMeta{
	store.ShareQuote:           {title: "報價單", description: "打開查看報價內容，有疑問可以先提問，確認後線上簽名。"},
	store.ShareChangeOrder:     {title: "變更單", description: "打開查看追加減內容，確認後線上簽名。"},
	store.SharePayment:         {title: "請款與收據", description: "打開查看這期款項與付款狀態。"},
	store.ShareProgress:        {title: "案件進度", description: "打開查看最新進度、照片與待您處理的事項。"},
	store.ShareAcceptance:      {title: "驗收與改善進度", description: "打開查看驗收項目與改善情況，確認後線上簽名。"},
	store.ShareSelections:      {title: "選材確認單", description: "打開查看選好的材料，逐項確認。"},
	store.ShareDocument:        {title: "圖面與文件", description: "打開查看最新版本的文件。"},
	store.ShareMeeting:         {title: "會議紀錄", description: "打開查看討論結論，有疑問可以先提問，確認內容是否正確。"},
	store.ShareCrew:            {title: "進場通知", description: "打開查看進場日期與工地資訊，確認能不能到。"},
	store.ShareSettlement:      {title: "完工結算單", description: "打開查看完工結算內容與付款狀態。"},
	store.SharePunch:           {title: "驗收缺失改善", description: "打開查看需要改善的項目，完成後拍照回報。"},
	store.SharePeer:            {title: "案件資料", description: "打開查看案件資料，僅供閱讀。"},
	store.ShareCrewStatement:   {title: "師傅對帳單", description: "打開核對工錢與請款紀錄。"},
	store.ShareCrewPrice:       {title: "請師傅報價", description: "打開填上你的價錢，可以先存、之後再送。"},
	store.ShareCrewAsk:         {title: "這幾天能不能來", description: "打開看工種、日期和地區，按一下就能回覆。"},
	store.ShareSiteWall:        {title: "工地施工單", description: "打開看各工種最新的進場日期和做法。"},
	store.ShareCrewSchedule:    {title: "我的行程", description: "打開查看接下來的進場行程，確認能不能到。"},
	store.ShareDrawingApproval: {title: "圖面確認", description: "打開查看圖面，有疑問可以先提問，確認後線上簽名。"},
	store.ShareHandover:        {title: "交屋點交清單", description: "打開逐項點收，完成後線上簽名。"},
	store.ShareProposal:        {title: "設計提案", description: "打開查看設計方案，選出喜歡的並留言。"},
	store.ShareDesignAgreement: {title: "設計委託單", description: "打開查看委託內容，有疑問可以先提問，確認後線上簽名。"},
	store.ShareEstimate:        {title: "裝修概算", description: "打開查看大概的費用範圍。這是概算，不是報價。"},
	store.ShareNeeds:           {title: "需求清單", description: "打開核對您說過的需求，可以補充，看完請按確認。"},
	store.ShareCabinets:        {title: "櫃體表", description: "打開看每個空間的櫃體尺寸、板材和五金，可以寫備註，看完請按確認。"},
	store.ShareDoors:           {title: "室內門表", description: "打開看每扇門的位置、尺寸、開法、材質和門鎖，可以寫備註，看完請按確認。"},
	store.ShareAircons:         {title: "冷氣配置表", description: "打開看每台冷氣裝在哪裡、多大、水往哪裡排，可以寫備註，看完請按確認。"},
	store.ShareLights:          {title: "燈具表", description: "打開看每個空間的燈具種類、數量和燈光顏色，可以寫備註，看完請按確認。"},
	store.ShareOutlets:         {title: "開關插座表", description: "打開看每個空間的開關、插座數量和高度，可以寫備註，看完請按確認。"},
	store.ShareClientIntake:    {title: "裝修需求調查", description: "打開填寫裝修需求，幾分鐘就能完成。"},
	store.SharePortfolio:       {title: "作品集", description: "打開看完工作品與改造前後的照片。"},

	store.ShareConstructionContract: {title: "工程合約書", description: "打開慢慢看合約內容，有疑問可以先提問，看完再線上簽名。"},
}

func (a *api) shareMetaFor(r *http.Request, sharePath string) shareMeta {
	if allowed, _ := a.sharePageAllowed(r); !allowed {
		return unknownShareMeta
	}
	token, page := strings.TrimSuffix(sharePath, "/"), ""
	if slash := strings.LastIndex(token, "/"); slash >= 0 {
		token, page = token[:slash], token[slash:]
	}
	ctx, cancel := context.WithTimeout(r.Context(), sharePreviewTimeout)
	defer cancel()
	preview, err := a.store.SharePreview(ctx, token)
	if err != nil {
		if !errors.Is(err, store.ErrNotFound) {
			slog.Error("load share preview", "error", err)
		}
		return unknownShareMeta
	}
	meta, ok := shareMetaByKind[preview.Kind]
	meta.kind = preview.Kind
	if page != "" {
		meta, ok = progressPageMeta[page]
		ok = ok && preview.Kind == store.ShareProgress
	}
	if !ok {
		return unknownShareMeta
	}
	if !shareKindsWithoutLogo[preview.Kind] && preview.Kind != store.ShareCrewStatement && preview.Kind != store.ShareCrewSchedule {
		meta.color = preview.Color
	}
	if studio := strings.Join(strings.Fields(preview.StudioName), " "); studio != "" {
		meta.title += "｜" + studio
	}
	return meta
}

func (m shareMeta) tags(imageURL string) []byte {
	title, description := html.EscapeString(m.title), html.EscapeString(m.description)
	var tags bytes.Buffer
	tags.WriteString("<title>" + title + "</title>\n")
	for _, tag := range [][2]string{
		{`name="description"`, description},
		{`name="robots"`, "noindex"},
		{`property="og:title"`, title},
		{`property="og:description"`, description},
		{`property="og:image"`, html.EscapeString(imageURL)},
	} {
		tags.WriteString("<meta " + tag[0] + ` content="` + tag[1] + `">` + "\n")
	}
	return tags.Bytes()
}

var indexTitle = regexp.MustCompile(`(?s)<title>.*?</title>\n?`)

func withShareMeta(index, tags []byte) []byte {
	index = indexTitle.ReplaceAllLiteral(index, nil)
	headEnd := bytes.Index(index, []byte("</head>"))
	if headEnd < 0 {
		return index
	}
	insertAt := headEnd
	if script := bytes.Index(index[:headEnd], []byte("<script")); script >= 0 {
		insertAt = script
	}
	out := make([]byte, 0, len(index)+len(tags))
	out = append(out, index[:insertAt]...)
	out = append(out, tags...)
	return append(out, index[insertAt:]...)
}

var indexThemeColor = regexp.MustCompile(`(<meta name="theme-color" content=")[^"]*"`)

func withThemeColor(index []byte, color string) []byte {
	if color == "" {
		return index
	}
	return indexThemeColor.ReplaceAll(index, []byte("${1}"+color+`"`))
}

func requestOrigin(r *http.Request) string {
	scheme := "http"
	if r.TLS != nil || r.Header.Get("X-Forwarded-Proto") == "https" {
		scheme = "https"
	}
	return scheme + "://" + r.Host
}
