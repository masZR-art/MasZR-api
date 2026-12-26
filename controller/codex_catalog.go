package controller

import (
	"slices"

	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/gin-gonic/gin"
)

// Use the same public names, group and token policy as /v1/models. Only
// advertise stateless Responses routes and conservative text capabilities.
func codexCatalog(available []dto.OpenAIModels) []gin.H {
	catalog := make([]gin.H, 0, len(available))
	for _, entry := range available {
		if !slices.Contains(entry.SupportedEndpointTypes, constant.EndpointTypeOpenAIResponse) {
			continue
		}
		catalog = append(catalog, gin.H{
			"slug":                         entry.Id,
			"display_name":                 entry.Id,
			"base_instructions":            "Help the user develop software. Inspect relevant files, use the provided tools for changes, and verify the result. Respect the user's instructions and protect credentials.",
			"visibility":                   "list",
			"supported_in_api":             true,
			"priority":                     len(catalog),
			"shell_type":                   "shell_command",
			"apply_patch_tool_type":        "freeform",
			"supported_reasoning_levels":   []string{},
			"support_verbosity":            false,
			"supports_parallel_tool_calls": false,
			"input_modalities":             []string{"text"},
			"truncation_policy":            gin.H{"mode": "tokens", "limit": 10000},
			"context_window":               65536,
			"experimental_supported_tools": []string{},
		})
	}
	return catalog
}
