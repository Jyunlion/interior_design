package httpapi

import (
	"bytes"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"html"
	"net/http"
	"os"
	"path"
	"regexp"
	"slices"
	"strings"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

const (
	viteManifestPath = ".vite/manifest.json"
	sharePageSource  = "src/pages/SharePage.tsx"

	loginPageSource     = "src/pages/LoginPage.tsx"
	homePageSource      = "src/pages/CaseListPage.tsx"
	casePageSource      = "src/pages/CaseDetailPage.tsx"
	designerPagesSource = "src/DesignerApp.tsx"

	homeChunk       = "home"
	caseChunk       = "case"
	designerChunk   = "designer"
	routesChunk     = "routes"
	firstReadsChunk = "first-reads"
)

var casePagePath = regexp.MustCompile(`^/cases/\d+/?$`)

var caseTabSources = map[string]string{
	"design":           "src/components/case/DesignOverview.tsx",
	"meetings":         "src/components/case/MeetingsTab.tsx",
	"design-agreement": "src/components/case/DesignAgreementsTab.tsx",
	"design-steps":     "src/components/case/DesignScheduleTab.tsx",
	"proposals":        "src/components/case/ProposalsTab.tsx",
	"documents":        "src/components/case/DocumentsTab.tsx",
	"selections":       "src/components/case/SelectionsPanel.tsx",
	"changes":          "src/components/case/ChangeOrdersTab.tsx",
	"payments":         "src/components/case/PaymentsTab.tsx",
	"expenses":         "src/components/case/ExpensesTab.tsx",
	"deposits":         "src/components/case/DepositsTab.tsx",
	"site":             "src/components/case/SiteLogsTab.tsx",
	"logs":             "src/components/case/SiteLogsTab.tsx",
	"schedule":         "src/components/case/ScheduleTab.tsx",
	"punch":            "src/components/case/PunchPanel.tsx",
}

var shareViewNames = map[store.ShareKind]string{
	store.ShareQuote:           "QuoteView",
	store.ShareChangeOrder:     "ChangeOrderView",
	store.SharePayment:         "PaymentView",
	store.ShareProgress:        "ProgressView",
	store.ShareAcceptance:      "AcceptanceView",
	store.ShareHandover:        "HandoverView",
	store.ShareMeeting:         "MeetingView",
	store.ShareProposal:        "ProposalView",
	store.ShareDesignAgreement: "DesignAgreementView",
	store.ShareEstimate:        "EstimateView",
	store.ShareNeeds:           "NeedsView",
	store.ShareOutlets:         "OutletsView",
	store.ShareCabinets:        "CabinetsView",
	store.ShareLights:          "LightsView",
	store.ShareDoors:           "DoorsView",
	store.ShareAircons:         "AirconsView",
	store.ShareDocument:        "DocumentView",
	store.ShareDrawingApproval: "DrawingApprovalView",
	store.ShareCrew:            "CrewView",
	store.ShareCrewPrice:       "CrewPriceView",
	store.ShareCrewAsk:         "CrewAskView",
	store.ShareSiteWall:        "SiteWallView",
	store.SharePunch:           "PunchView",
	store.SharePeer:            "PeerView",
	store.ShareSelections:      "SelectionsView",
	store.ShareSettlement:      "SettlementView",
	store.ShareCrewSchedule:    "CrewScheduleView",
	store.ShareCrewStatement:   "CrewStatementPage",
	store.ShareClientIntake:    "ClientIntakeView",
	store.SharePortfolio:       "PortfolioView",

	store.ShareConstructionContract: "ConstructionContractView",
}

type viteChunk struct {
	File           string   `json:"file"`
	Name           string   `json:"name"`
	IsEntry        bool     `json:"isEntry"`
	Imports        []string `json:"imports"`
	DynamicImports []string `json:"dynamicImports"`
	CSS            []string `json:"css"`
}

type preloadIndexEntry struct {
	modTime  time.Time
	size     int64
	raw      []byte
	manifest map[string]viteChunk
	byTarget map[string][]byte
}

func (s *staticSite) serveShareIndex(w http.ResponseWriter, r *http.Request, info os.FileInfo) {
	meta := s.shareMetas(r, strings.TrimPrefix(r.URL.Path, sharePathPrefix))
	view := shareViewNames[meta.kind]
	index, ok := s.loadPreloadIndex(info, sharePathPrefix+view, func(raw []byte, manifest map[string]viteChunk) []byte {
		return withPreloadLinks(raw, sharePageAssets(manifest, view))
	})
	if !ok {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("X-Robots-Tag", "noindex")
	serveIndexBody(w, r, withThemeColor(withShareMeta(index, meta.tags(requestOrigin(r)+previewImagePath(meta.color))), meta.color))
}

func designerPageTarget(r *http.Request) (string, string) {
	switch r.URL.Path {
	case "/":
		return homeChunk, ""
	case "/login":
		return homeChunk, loginPageSource
	}
	if casePagePath.MatchString(r.URL.Path) {
		return caseChunk, caseTabSources[r.URL.Query().Get("tab")]
	}
	return designerChunk, designerPageSource(r)
}

func (s *staticSite) serveDesignerIndex(w http.ResponseWriter, r *http.Request, info os.FileInfo) {
	chunk, source := designerPageTarget(r)
	index, ok := s.loadPreloadIndex(info, chunk+":"+source, func(raw []byte, manifest map[string]viteChunk) []byte {
		return withPreloadLinks(withFirstReads(raw, manifest), designerPageAssets(manifest, chunk, source))
	})
	if !ok {
		http.NotFound(w, r)
		return
	}
	serveIndexBody(w, r, withHomeScreenLinks(index))
}

func designerPageAssets(manifest map[string]viteChunk, chunk, source string) []string {
	keys := []string{chunkKey(manifest, routesChunk), chunkKey(manifest, chunk)}
	if chunk == designerChunk {
		keys = append(keys, designerPagesSource)
	}
	return chunkAssets(manifest, append(keys, source)...)
}

func withFirstReads(index []byte, manifest map[string]viteChunk) []byte {
	chunk, ok := manifest[chunkKey(manifest, firstReadsChunk)]
	if !ok {
		return index
	}
	script := `<script type="module" async crossorigin src="/` + html.EscapeString(chunk.File) + `"></script>` + "\n"
	return bytes.Replace(index, []byte("<script "), []byte(script+"<script "), 1)
}

func chunkKey(manifest map[string]viteChunk, name string) string {
	for key, chunk := range manifest {
		ownChunk := strings.HasPrefix(key, "_") || key == homePageSource || key == casePageSource
		if chunk.Name == name && ownChunk {
			return key
		}
	}
	return ""
}

func serveIndexBody(w http.ResponseWriter, r *http.Request, body []byte) {
	serveByContent(w, r, spaIndex, body)
}

func serveByContent(w http.ResponseWriter, r *http.Request, name string, body []byte) {
	etag := fmt.Sprintf("%x", sha256.Sum256(body))[:32]
	header := w.Header()
	header.Add("Vary", "Accept-Encoding")
	if acceptsGzip(r.Header.Get("Accept-Encoding")) {
		if gzipped := compressGzip(body); gzipped != nil {
			header.Set("Content-Encoding", "gzip")
			body, etag = gzipped, etag+"-gzip"
		}
	}
	header.Set("ETag", `"`+etag+`"`)
	http.ServeContent(w, r, name, time.Time{}, bytes.NewReader(body))
}

func (s *staticSite) loadPreloadIndex(info os.FileInfo, target string, render func([]byte, map[string]viteChunk) []byte) ([]byte, bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.preloadIndex.raw == nil || !s.preloadIndex.modTime.Equal(info.ModTime()) || s.preloadIndex.size != info.Size() {
		raw, err := s.root.ReadFile(spaIndex)
		if err != nil {
			return nil, false
		}
		s.preloadIndex = preloadIndexEntry{modTime: info.ModTime(), size: info.Size(), raw: raw, manifest: s.readManifest(), byTarget: map[string][]byte{}}
	}
	body, ok := s.preloadIndex.byTarget[target]
	if !ok {
		body = render(s.preloadIndex.raw, s.preloadIndex.manifest)
		s.preloadIndex.byTarget[target] = body
	}
	return body, true
}

func (s *staticSite) readManifest() map[string]viteChunk {
	raw, err := s.root.ReadFile(viteManifestPath)
	if err != nil {
		return nil
	}
	var manifest map[string]viteChunk
	if err := json.Unmarshal(raw, &manifest); err != nil {
		return nil
	}
	return manifest
}

func sharePageAssets(manifest map[string]viteChunk, view string) []string {
	keys := []string{sharePageSource}
	for _, key := range manifest[sharePageSource].DynamicImports {
		if view != "" && manifest[key].Name == view {
			keys = append(keys, key)
		}
	}
	return chunkAssets(manifest, keys...)
}

func chunkAssets(manifest map[string]viteChunk, keys ...string) []string {
	var assets []string
	seen := map[string]bool{}
	var visit func(string)
	visit = func(key string) {
		chunk, ok := manifest[key]
		if !ok || chunk.IsEntry || seen[key] {
			return
		}
		seen[key] = true
		assets = append(assets, chunk.File)
		for _, css := range chunk.CSS {
			if !slices.Contains(assets, css) {
				assets = append(assets, css)
			}
		}
		for _, imported := range chunk.Imports {
			visit(imported)
		}
	}
	for _, key := range keys {
		visit(key)
	}
	return assets
}

func withPreloadLinks(index []byte, assets []string) []byte {
	headEnd := bytes.Index(index, []byte("</head>"))
	if headEnd < 0 || len(assets) == 0 {
		return index
	}
	var links bytes.Buffer
	for _, asset := range assets {
		href := html.EscapeString("/" + asset)
		if bytes.Contains(index, []byte(`"`+href+`"`)) {
			continue
		}
		if path.Ext(asset) == ".css" {
			links.WriteString(`<link rel="stylesheet" crossorigin href="` + href + `">` + "\n")
			continue
		}
		links.WriteString(`<link rel="modulepreload" crossorigin href="` + href + `">` + "\n")
	}
	out := make([]byte, 0, len(index)+links.Len())
	out = append(out, index[:headEnd]...)
	out = append(out, links.Bytes()...)
	return append(out, index[headEnd:]...)
}
