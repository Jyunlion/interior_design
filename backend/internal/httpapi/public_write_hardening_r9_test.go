package httpapi

import (
	"fmt"
	"net/http"
	"slices"
	"strings"
	"sync"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type shareWrite struct {
	method, path, body string
	header             http.Header
}

func (tc *testClient) writeStatus(write shareWrite) int {
	request, err := http.NewRequest(write.method, tc.server.URL+write.path, strings.NewReader(write.body))
	if err != nil {
		tc.t.Error(err)
		return 0
	}
	request.Header = write.header.Clone()
	if request.Header == nil {
		request.Header = http.Header{}
	}
	request.Header.Set("Content-Type", "application/json")
	response, err := tc.client.Do(request)
	if err != nil {
		tc.t.Error(err)
		return 0
	}
	_ = response.Body.Close()
	return response.StatusCode
}

func (tc *testClient) statusesAtOnce(writes ...shareWrite) []int {
	tc.useProductionPool()
	statuses := make([]int, len(writes))
	var sending sync.WaitGroup
	for i, write := range writes {
		sending.Go(func() { statuses[i] = tc.writeStatus(write) })
	}
	sending.Wait()
	slices.Sort(statuses)
	return statuses
}

func proposalReplyWrite(proposal store.Proposal, optionID int64, name string) shareWrite {
	return shareWrite{method: http.MethodPost, path: "/api/share/" + proposal.ShareToken + "/proposal-reply",
		body: fmt.Sprintf(`{"name":"%s","optionId":%d,"comment":"","reactions":[]}`, name, optionID)}
}

func TestTwoProposalRepliesAtTheSameTimeKeepOneChoice(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("沈宅")
	photo := tc.uploadPhoto(caseID).ID
	sent := tc.sentProposal(caseID, proposalInput(proposalOption("木質", photo), proposalOption("純白", photo)))
	first, second := proposalReplyWrite(sent, sent.Options[0].ID, "沈小姐"), proposalReplyWrite(sent, sent.Options[1].ID, "沈先生")
	client := tc.anonymous()
	if statuses := client.statusesAtOnce(first, second, first, second); !slices.Equal(statuses, []int{200, 409, 409, 409}) {
		t.Fatalf("statuses = %v", statuses)
	}
	answered := client.shareView(sent.ShareToken).Proposal
	if answered.Options[0].Chosen == answered.Options[1].Chosen || answered.Options[0].Chosen != (answered.ConfirmedBy == "沈小姐") {
		t.Fatalf("two replies were mixed: %+v", answered)
	}
}

func TestRevisingAProposalTwiceAtTheSameTimeMakesOneDraft(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("沈宅")
	for range 5 {
		sent := tc.sentProposal(caseID, proposalInput(proposalOption("木質", tc.uploadPhoto(caseID).ID)))
		revise := shareWrite{method: http.MethodPost, path: fmt.Sprintf("/api/proposals/%d/revise", sent.ID)}
		if statuses := tc.statusesAtOnce(revise, revise, revise, revise); !slices.Equal(statuses, []int{200, 200, 200, 200}) {
			t.Fatalf("statuses = %v", statuses)
		}
	}
}

func TestPublicFormsRefuseTextTheDatabaseCannotStore(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("沈宅")
	sent := tc.sentProposal(caseID, proposalInput(proposalOption("木質", tc.uploadPhoto(caseID).ID)))
	agreement := tc.sentAgreement(caseID, agreementInput())
	signature, _ := signaturePNG(t)
	intake := "/api/share/" + tc.newIntake("", "").Token + "/intake"
	client := tc.anonymous()
	for name, write := range map[string]shareWrite{
		"proposal name":    proposalReplyWrite(sent, sent.Options[0].ID, `沈\u0000小姐`),
		"agreement name":   {method: http.MethodPost, path: "/api/share/" + agreement.ShareToken + "/confirm", body: fmt.Sprintf(`{"name":"周\u0000小姐","signature":%q}`, signature)},
		"intake name":      {method: http.MethodPut, path: intake, body: `{"contactName":"林\u0000小姐"}`},
		"intake lifestyle": {method: http.MethodPut, path: intake, body: `{"contactName":"林小姐","lifestyle":{"keepNote":"鋼\u0000琴"}}`},
	} {
		if status := client.writeStatus(write); status != http.StatusBadRequest {
			t.Errorf("%s with a null character: status %d, want 400", name, status)
		}
	}
}

func TestSignersWithOddBrowserHeadersCanStillSign(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("沈宅")
	photo := tc.uploadPhoto(caseID).ID
	for name, header := range map[string]http.Header{
		"user agent":    {"User-Agent": {"Line/\xff\xfe"}},
		"forwarded for": {"X-Forwarded-For": {"203.0.113.9\xff"}},
	} {
		sent := tc.sentProposal(caseID, proposalInput(proposalOption("木質", photo)))
		reply := proposalReplyWrite(sent, sent.Options[0].ID, "沈小姐")
		reply.header = header
		if status := tc.anonymous().writeStatus(reply); status != http.StatusOK {
			t.Errorf("reply with a broken %s: status %d", name, status)
		}
	}
}

func (tc *testClient) roundNineWrites() (map[string]shareWrite, map[string]string) {
	tc.t.Helper()
	caseID := tc.newCase("沈宅")
	proposal := tc.sentProposal(caseID, proposalInput(proposalOption("木質", tc.uploadPhoto(caseID).ID)))
	agreement := tc.sentAgreement(caseID, agreementInput())
	intake := tc.newIntake("", "")
	signature, _ := signaturePNG(tc.t)
	tokens := map[string]string{"proposal": proposal.ShareToken, "agreement": agreement.ShareToken, "intake": intake.Token}
	return map[string]shareWrite{
		"proposal":  proposalReplyWrite(proposal, proposal.Options[0].ID, "沈小姐"),
		"agreement": {method: http.MethodPost, path: "/api/share/" + agreement.ShareToken + "/confirm", body: fmt.Sprintf(`{"name":"沈小姐","signature":%q}`, signature)},
		"intake":    {method: http.MethodPut, path: "/api/share/" + intake.Token + "/intake", body: `{"contactName":"林小姐"}`},
	}, tokens
}

func TestRoundNineShareWritesOnlyAcceptTheirOwnLinkKind(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	writes, tokens := tc.roundNineWrites()
	client := tc.anonymous()
	for owner, write := range writes {
		for other, token := range tokens {
			if other == owner {
				continue
			}
			crossed := write
			crossed.path = strings.Replace(write.path, tokens[owner], token, 1)
			if status := client.writeStatus(crossed); status != http.StatusBadRequest && status != http.StatusNotFound {
				t.Errorf("%s write on the %s link: status %d", owner, other, status)
			}
		}
	}
	for owner, write := range writes {
		if status := client.writeStatus(write); status != http.StatusOK {
			t.Errorf("%s write after the refused ones: status %d", owner, status)
		}
	}
}

func TestRoundNineShareWritesRefuseUnknownFieldsAndHugeBodies(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	writes, _ := tc.roundNineWrites()
	client := tc.anonymous()
	for owner, write := range writes {
		for name, extra := range map[string]string{
			"unknown field": `{"status":"confirmed",`,
			"huge body":     `{"comment":"` + strings.Repeat("a", maxJSONBytes) + `",`,
		} {
			broken := write
			broken.body = strings.Replace(write.body, "{", extra, 1)
			if status := client.writeStatus(broken); status != http.StatusBadRequest {
				t.Errorf("%s with a %s: status %d", owner, name, status)
			}
		}
	}
}

func TestRoundNineShareWritesRefuseClosedLinks(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	writes, tokens := tc.roundNineWrites()
	client := tc.anonymous()
	for _, owner := range []string{"proposal", "agreement"} {
		tc.do(http.MethodDelete, "/api/share-links/"+tokens[owner], nil, http.StatusNoContent, nil)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/client-intakes/%d/disable", tc.intakeID(tokens["intake"])), nil, http.StatusOK, nil)
	for owner, write := range writes {
		if status := client.writeStatus(write); status != http.StatusNotFound {
			t.Errorf("%s write on a closed link: status %d, want 404", owner, status)
		}
		client.fetchStatus("/api/share/"+tokens[owner], http.StatusNotFound)
	}
}

func (tc *testClient) intakeID(token string) int64 {
	tc.t.Helper()
	var intakes []store.ClientIntake
	tc.do(http.MethodGet, "/api/client-intakes", nil, http.StatusOK, &intakes)
	index := slices.IndexFunc(intakes, func(intake store.ClientIntake) bool { return intake.Token == token })
	if index < 0 {
		tc.t.Fatalf("no intake has token %s", token)
	}
	return intakes[index].ID
}

func TestRoundNineShareWritesAreRateLimited(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	writes, tokens := tc.roundNineWrites()
	writes["intake photo"] = shareWrite{method: http.MethodPost, path: "/api/share/" + tc.newIntake("", "").Token + "/intake-photos"}
	client := tc.anonymous()
	address := 0
	for owner, write := range writes {
		address++
		write.header = http.Header{"X-Forwarded-For": {fmt.Sprintf("203.0.113.%d", address)}}
		write.body = `{}`
		for range shareWritesPerLink.burst {
			if status := client.writeStatus(write); status != http.StatusBadRequest {
				t.Fatalf("%s write inside the burst: status %d", owner, status)
			}
		}
		if status := client.writeStatus(write); status != http.StatusTooManyRequests {
			t.Errorf("%s write over the burst: status %d, want 429", owner, status)
		}
	}
	for owner, write := range writes {
		if token := tokens[owner]; token != "" && strings.Contains(redactPath(write.path), token) {
			t.Errorf("%s token reaches the log: %s", owner, redactPath(write.path))
		}
	}
}

func TestSubmittingTheSameIntakeAtTheSameTimeKeepsOneAnswer(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	intake := tc.newIntake("", "")
	client := tc.anonymous()
	var photo, reference map[string]int64
	client.uploadPhotoTo("/api/share/"+intake.Token+"/intake-photos", http.StatusCreated, &photo)
	client.uploadPhotoTo("/api/share/"+intake.Token+"/intake-photos", http.StatusCreated, &reference)
	submit := shareWrite{method: http.MethodPut, path: "/api/share/" + intake.Token + "/intake",
		body: fmt.Sprintf(`{"contactName":"林小姐","photoIds":[%d],"referencePhotoIds":[%d]}`, photo["id"], reference["id"])}
	if statuses := client.statusesAtOnce(submit, submit, submit, submit); !slices.Equal(statuses, []int{200, 200, 200, 200}) {
		t.Fatalf("statuses = %v", statuses)
	}
	kept := tc.intake(intake.ID)
	if !slices.Equal(kept.PhotoIDs, []int64{photo["id"]}) || !slices.Equal(kept.ReferencePhotoIDs, []int64{reference["id"]}) {
		t.Fatalf("kept photos = %+v", kept.IntakePhotoGroups)
	}
}

func TestShareViewsFollowDesignerEditsAtOnce(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("沈宅")
	client := tc.anonymous()
	selection := tc.addSelection(caseID, store.SelectionInput{Item: "地磚", Spec: "霧面灰", Trade: "泥作"})
	tc.confirmSelections(caseID)
	crew := tc.assignmentLink(tc.assign(caseID, store.CrewAssignmentInput{Trade: "泥作", StartsOn: "2026-12-23", EndsOn: "2026-12-26"}))
	proposal := tc.sentProposal(caseID, proposalInput(proposalOption("木質", tc.uploadPhoto(caseID).ID)))
	agreement := tc.sentAgreement(caseID, agreementInput())
	for range 2 {
		if len(client.crewSelections(crew)) != 1 || client.shareView(proposal.ShareToken).Proposal.Superseded || client.shareView(agreement.ShareToken).DesignAgreement.Superseded {
			t.Fatal("first views are wrong")
		}
	}
	tc.do(http.MethodPut, fmt.Sprintf("/api/selections/%d/trade", selection.ID), store.SelectionTradeInput{Trade: "木作"}, http.StatusOK, nil)
	tc.proposalAction(tc.proposalAction(proposal.ID, "revise", http.StatusOK).ID, "send", http.StatusOK)
	tc.sentAgreement(caseID, agreementInput(lumpSum(90000)))
	if len(client.crewSelections(crew)) != 0 {
		t.Error("the crew link still shows a selection moved to another trade")
	}
	if !client.shareView(proposal.ShareToken).Proposal.Superseded || !client.shareView(agreement.ShareToken).DesignAgreement.Superseded {
		t.Error("an old link does not say that a newer version was sent")
	}
}

func TestLibraryPhotosStayBehindTheLogin(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	_, tokens := tc.roundNineWrites()
	var last int64
	for range 5 {
		var uploaded map[string]int64
		tc.uploadPhotoTo("/api/material-photos", http.StatusCreated, &uploaded)
		last = uploaded["id"]
	}
	client := tc.anonymous()
	client.fetchStatus(fmt.Sprintf("/api/material-photos/%d", last), http.StatusUnauthorized)
	client.fetchStatus(fmt.Sprintf("/api/material-photos/%d?size=thumb", last), http.StatusUnauthorized)
	for _, token := range tokens {
		client.fetchStatus(fmt.Sprintf("/api/share/%s/photos/%d", token, last), http.StatusNotFound)
	}
}

func TestRoundNineDesignerEndpointsRequireLogin(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	for _, route := range []shareWrite{
		{method: http.MethodPost, path: "/api/materials"},
		{method: http.MethodGet, path: "/api/materials/1"},
		{method: http.MethodPut, path: "/api/materials/1"},
		{method: http.MethodDelete, path: "/api/materials/1"},
		{method: http.MethodPost, path: "/api/material-photos"},
		{method: http.MethodPost, path: "/api/cases/1/selection-from-material/1"},
		{method: http.MethodPost, path: "/api/selections/1/material"},
		{method: http.MethodGet, path: "/api/cases/1/proposals"},
		{method: http.MethodPost, path: "/api/cases/1/proposals"},
		{method: http.MethodGet, path: "/api/proposals/1"},
		{method: http.MethodPut, path: "/api/proposals/1"},
		{method: http.MethodDelete, path: "/api/proposals/1"},
		{method: http.MethodPost, path: "/api/proposals/1/revise"},
		{method: http.MethodPost, path: "/api/proposals/1/reminded"},
		{method: http.MethodGet, path: "/api/cases/1/design-agreements"},
		{method: http.MethodGet, path: "/api/design-agreements/1"},
		{method: http.MethodPut, path: "/api/design-agreements/1"},
		{method: http.MethodDelete, path: "/api/design-agreements/1"},
		{method: http.MethodPost, path: "/api/design-agreements/1/reminded"},
		{method: http.MethodGet, path: "/api/cases/1/construction-contracts"},
		{method: http.MethodPost, path: "/api/cases/1/construction-contracts"},
		{method: http.MethodGet, path: "/api/construction-contracts/1"},
		{method: http.MethodPut, path: "/api/construction-contracts/1"},
		{method: http.MethodDelete, path: "/api/construction-contracts/1"},
		{method: http.MethodPost, path: "/api/construction-contracts/1/send"},
		{method: http.MethodPost, path: "/api/construction-contracts/1/withdraw"},
		{method: http.MethodPost, path: "/api/construction-contracts/1/stop"},
		{method: http.MethodPost, path: "/api/construction-contracts/1/reminded"},
	} {
		if status := tc.writeStatus(route); status != http.StatusUnauthorized {
			t.Errorf("%s %s without login: status %d", route.method, route.path, status)
		}
	}
}

func TestDeletingAndSavingAMaterialAtTheSameTimeNeverFails(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	for range 20 {
		var uploaded map[string]int64
		tc.uploadPhotoTo("/api/material-photos", http.StatusCreated, &uploaded)
		material := tc.newMaterial(store.MaterialInput{Name: "地磚", PhotoIDs: []int64{uploaded["id"]}})
		path := fmt.Sprintf("/api/materials/%d", material.ID)
		statuses := tc.statusesAtOnce(shareWrite{method: http.MethodPut, path: path, body: `{"name":"壁磚"}`}, shareWrite{method: http.MethodDelete, path: path})
		if statuses[0] != http.StatusNoContent && statuses[0] != http.StatusOK || statuses[1] >= http.StatusInternalServerError {
			t.Fatalf("statuses = %v", statuses)
		}
	}
}

func TestProgressLinkHidesPhotosOfSelectionsTheClientHasNotConfirmed(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("沈宅")
	var library map[string]int64
	tc.uploadPhotoTo("/api/material-photos", http.StatusCreated, &library)
	material := tc.newMaterial(store.MaterialInput{Name: "地磚", Spec: "霧面灰", PhotoIDs: []int64{library["id"]}})
	fromLibrary := tc.selectionFromMaterial(caseID, material.ID)
	tc.addSelection(caseID, fromLibrary)
	var progress shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &progress)
	photo := fmt.Sprintf("/api/share/%s/photos/%d", progress.Token, fromLibrary.PhotoIDs[0])
	client := tc.anonymous()
	client.fetchStatus(photo, http.StatusNotFound)
	tc.confirmSelections(caseID)
	client.fetchStatus(photo, http.StatusOK)
}
