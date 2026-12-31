package repocheck

import (
	"strings"
	"testing"
)

const productionDeploy = ".github/workflows/deploy.yml"

func TestAManualProductionDeployRefusesOtherBranches(t *testing.T) {
	workflow := readRepoFile(t, productionDeploy)
	guard := strings.Index(workflow, "if: github.event_name == 'workflow_dispatch' && github.ref != 'refs/heads/main'")
	fails := strings.Index(workflow, "exit 1")
	secrets := strings.Index(workflow, "- name: Check deploy secrets")
	if guard < 0 || fails < guard || secrets < fails {
		t.Errorf("%s must fail a manual run on any branch but main before anything else", productionDeploy)
	}
}

func TestTheProductionImageIsTaggedWithTheDeployedCommit(t *testing.T) {
	workflow := readRepoFile(t, productionDeploy)
	if strings.Contains(workflow, "GITHUB_SHA") {
		t.Errorf("%s: after a workflow_run, GITHUB_SHA is the default branch's commit; use DEPLOY_SHA", productionDeploy)
	}
	for _, line := range []string{
		"DEPLOY_SHA: ${{ github.event.workflow_run.head_sha || github.sha }}",
		"ref: ${{ env.DEPLOY_SHA }}",
		"/server:${DEPLOY_SHA::12}",
	} {
		if !strings.Contains(workflow, line) {
			t.Errorf("%s: missing %q", productionDeploy, line)
		}
	}
}
