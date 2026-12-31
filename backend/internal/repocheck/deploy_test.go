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
