package model

import (
	"bytes"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"sync/atomic"

	"github.com/MoeForge/moego/ojson"
)

// The gateway keeps routing, pricing and permissions keyed by the original ID.
// Publish both directions together so a client ID never grants a second route.
type modelNames struct {
	public map[string]string
	routes map[string]string
}

var currentModelNames atomic.Pointer[modelNames]

func unqualifiedModel(name string) string {
	prefix, base, found := strings.Cut(name, ":")
	if found && (strings.EqualFold(prefix, "global") || strings.EqualFold(prefix, "cn")) && base != "" {
		return base
	}
	return name
}

func publishModelNames(names []string) {
	aliases := &modelNames{public: map[string]string{}, routes: map[string]string{}}
	used := make(map[string]bool, len(names))
	var qualified []string
	for _, name := range names {
		if used[name] {
			continue
		}
		used[name] = true
		if unqualifiedModel(name) != name {
			qualified = append(qualified, name)
		}
	}
	// Existing bare IDs take precedence. Reserve the unsuffixed spelling for
	// the existing international route when both regions offer the same model.
	slices.Sort(qualified)
	for _, realm := range []string{"global", "cn"} {
		for _, name := range qualified {
			prefix, base, _ := strings.Cut(name, ":")
			if !strings.EqualFold(prefix, realm) {
				continue
			}
			candidate := base
			for n := 2; used[candidate]; n++ {
				candidate = base + "-" + strconv.Itoa(n)
			}
			used[candidate] = true
			aliases.public[name] = candidate
			aliases.routes[candidate] = name
		}
	}
	currentModelNames.Store(aliases)
}

func PublicModelName(name string) string {
	if aliases := currentModelNames.Load(); aliases != nil {
		if public, ok := aliases.public[name]; ok {
			return public
		}
	}
	// A historical log can refer to a model no longer offered.
	return unqualifiedModel(name)
}

func RouteModelName(name string) string {
	if aliases := currentModelNames.Load(); aliases != nil {
		if route, ok := aliases.routes[name]; ok {
			return route
		}
	}
	return name
}

var qualifiedModelID = regexp.MustCompile(`(?i)\b(?:global|cn):[a-z0-9_][a-z0-9_./-]*`)

// PublicModelText is for gateway diagnostics only, never generated content.
func PublicModelText(text string) string {
	if !strings.Contains(text, ":") {
		return text
	}
	return qualifiedModelID.ReplaceAllStringFunc(text, PublicModelName)
}

// PublicRelayJSON projects only protocol metadata, preserving free text,
// tool arguments, arbitrary user metadata and the exact bytes of numeric fields.
func PublicRelayJSON(data []byte) []byte {
	if !bytes.HasPrefix(bytes.TrimSpace(data), []byte("{")) {
		return data
	}
	if !bytes.Contains(data, []byte("model")) && !bytes.Contains(data, []byte("error")) && !bytes.Contains(data, []byte("\\u")) {
		return data
	}
	for _, key := range []string{"model", "message.model", "response.model", "modelVersion", "session.model", "error.message", "response.error.message"} {
		value := ojson.GetBytesNoCopy(data, key)
		if value.Type != ojson.String {
			continue
		}
		name := value.String()
		public := PublicModelName(name)
		if strings.HasSuffix(key, ".message") {
			public = PublicModelText(name)
		}
		if name != public {
			if updated, err := ojson.SetBytes(data, key, public); err == nil {
				data = updated
			}
		}
	}
	return data
}
