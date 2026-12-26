package controller

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/relay/helper"
	"github.com/QuantumNous/new-api/service"
	"github.com/gin-gonic/gin"
)

const probeWeek = 7 * 24 * 60 * 60

type probeTarget struct {
	Channel int    `json:"channel"`
	Model   string `json:"model"`
}

type probeConfig struct {
	Enabled   bool           `json:"enabled"`
	Minutes   int            `json:"minutes"`
	Targets   []probeTarget  `json:"targets"`
	Intervals map[string]int `json:"intervals,omitempty"`
}

func (t probeTarget) key() string {
	return fmt.Sprintf("%d/%s", t.Channel, t.Model)
}

func validProbeMinutes(minutes int) bool {
	return minutes == 30 || minutes == 60 || minutes == 120 || minutes == 360
}

func (c probeConfig) minutesFor(t probeTarget) int {
	if minutes, ok := c.Intervals[t.key()]; ok {
		return minutes
	}
	return c.Minutes
}

func (c probeConfig) validSchedule() bool {
	if !validProbeMinutes(c.Minutes) || len(c.Targets) > 100 || (c.Enabled && len(c.Targets) == 0) {
		return false
	}
	selected := make(map[string]bool, len(c.Targets))
	for _, t := range c.Targets {
		if selected[t.key()] {
			return false
		}
		selected[t.key()] = true
	}
	for key, minutes := range c.Intervals {
		if !selected[key] || !validProbeMinutes(minutes) {
			return false
		}
	}
	return true
}

type probePoint struct {
	Time    int64   `json:"ts"`
	OK      bool    `json:"ok"`
	Latency int64   `json:"latency_ms,omitempty"`
	First   int64   `json:"ttft_ms,omitempty"`
	Speed   float64 `json:"tps,omitempty"`
}

type probeSample struct {
	probePoint
	probeTarget
	Tokens int `json:"tokens"`
	Limit  int `json:"limit,omitempty"`
	Quota  int `json:"quota"`
	Code   int `json:"code,omitempty"`
}

type probeState struct {
	Config  probeConfig   `json:"config"`
	Samples []probeSample `json:"samples"`
}

const defaultProbeLimit = 128

func probeTokenLimit(name string) int {
	// HY4 Flash can spend the entire short response budget on reasoning.
	switch strings.TrimPrefix(strings.TrimPrefix(name, "global:"), "cn:") {
	case "hy4.1-flash", "hy4flash-free":
		return 512
	}
	return defaultProbeLimit
}

// Recheck a clipped response once when a larger budget becomes available.
// Samples recorded before limits were persisted used the default budget.
func (s probeSample) budgetIncreased() bool {
	limit := s.Limit
	if limit == 0 {
		limit = defaultProbeLimit
	}
	return !s.OK && s.Code == 0 && s.Tokens == limit && limit < probeTokenLimit(s.Model)
}

// Each channel has its own clock for the same model, including after restart.
func (s probeState) due(now int64) []probeTarget {
	if !s.Config.Enabled {
		return nil
	}
	last := make(map[probeTarget]*probeSample, len(s.Config.Targets))
	for i := range s.Samples {
		sample := &s.Samples[i]
		if prev := last[sample.probeTarget]; prev == nil || sample.Time >= prev.Time {
			last[sample.probeTarget] = sample
		}
	}
	var due []probeTarget
	for _, target := range s.Config.Targets {
		sample := last[target]
		if sample == nil || now-sample.Time >= int64(s.Config.minutesFor(target))*60 || sample.budgetIncreased() {
			due = append(due, target)
		}
	}
	return due
}

// The gateway's persistent working directory holds only configuration and
// measurements. The system task lease serializes runs across restarts.
type probeStore struct {
	mu     sync.Mutex
	path   string
	loaded bool
	state  probeState
}

var probes = probeStore{path: "model-probes.json"}

func (s *probeStore) snapshot() (probeState, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if !s.loaded {
		state := probeState{Config: probeConfig{Minutes: 60, Targets: []probeTarget{}}}
		data, err := os.ReadFile(s.path)
		if err == nil {
			err = common.Unmarshal(data, &state)
		}
		if err != nil && !errors.Is(err, os.ErrNotExist) {
			return probeState{}, err
		}
		s.state = state
		s.loaded = true
	}
	// Published slices and maps are immutable.
	return s.state, nil
}

func (s *probeStore) save(config *probeConfig, sample *probeSample) (bool, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	next := s.state
	if config != nil {
		next.Config = *config
	}
	alert := false
	if sample != nil {
		if !next.Config.Enabled || !slices.Contains(next.Config.Targets, sample.probeTarget) {
			return false, nil
		}
		next.Samples = make([]probeSample, 0, len(s.state.Samples)+1)
		failures := 0
		for _, old := range s.state.Samples {
			if old.Time <= sample.Time-probeWeek {
				continue
			}
			next.Samples = append(next.Samples, old)
			if old.probeTarget == sample.probeTarget {
				if old.OK {
					failures = 0
				} else {
					failures++
				}
			}
		}
		alert = !sample.OK && failures == 2
		next.Samples = append(next.Samples, *sample)
	}
	data, err := common.Marshal(next)
	if err != nil {
		return false, err
	}
	tmp, err := os.CreateTemp(filepath.Dir(s.path), ".model-probes-*")
	if err != nil {
		return false, err
	}
	defer os.Remove(tmp.Name())
	_, err = tmp.Write(data)
	if err == nil {
		err = tmp.Sync()
	}
	closeErr := tmp.Close()
	if err != nil {
		return false, err
	}
	if closeErr != nil {
		return false, closeErr
	}
	if err = os.Rename(tmp.Name(), s.path); err != nil {
		return false, err
	}
	s.state = next
	s.loaded = true
	return alert, nil
}

// Empty role, usage and finish events alone do not prove that the model replied.
func probeHasOutput(body []byte) bool {
	for line := range bytes.SplitSeq(body, []byte{'\n'}) {
		payload, ok := bytes.CutPrefix(bytes.TrimSpace(line), []byte("data:"))
		if !ok {
			continue
		}
		var event struct {
			Choices []struct {
				Delta struct {
					Content string `json:"content"`
				} `json:"delta"`
			} `json:"choices"`
		}
		if common.Unmarshal(bytes.TrimSpace(payload), &event) != nil {
			continue
		}
		for _, choice := range event.Choices {
			if strings.TrimSpace(choice.Delta.Content) != "" {
				return true
			}
		}
	}
	return false
}

func probeTextModel(name string) bool {
	lower := strings.ToLower(name)
	for _, part := range []string{"video", "kling", "sora", "veo", "image", "dall-e", "midjourney", "audio", "music", "tts", "whisper", "embed", "rerank", "realtime", "suno", "seedance", "flux", "codex"} {
		if strings.Contains(lower, part) {
			return false
		}
	}
	return strings.TrimSpace(name) != ""
}

func probeCandidates() ([]probeTarget, error) {
	abilities, err := model.GetAllEnableAbilityWithChannels()
	if err != nil {
		return nil, err
	}
	seen := map[probeTarget]bool{}
	targets := []probeTarget{}
	for _, ability := range abilities {
		target := probeTarget{ability.ChannelId, ability.Model}
		if seen[target] || !probeTextModel(target.Model) || !helper.HasPriceOrRatioEntry(target.Model) {
			continue
		}
		if ability.ChannelType == constant.ChannelTypeAdvancedCustom {
			channel, err := model.CacheGetChannel(target.Channel)
			if err != nil || !supportsProbeChat(channel, target.Model) {
				continue
			}
		} else if ability.ChannelType != constant.ChannelTypeOpenAI {
			continue
		}
		seen[target] = true
		targets = append(targets, target)
	}
	return targets, nil
}

func AdminModelProbes(c *gin.Context) {
	state, err := probes.snapshot()
	if err != nil {
		common.ApiError(c, err)
		return
	}
	targets, err := probeCandidates()
	if err != nil {
		common.ApiError(c, err)
		return
	}
	cutoff := time.Now().Unix() - probeWeek
	totals := map[probeTarget]int64{}
	last := map[probeTarget]probeSample{}
	for _, s := range state.Samples {
		if s.Time > cutoff {
			totals[s.probeTarget] += int64(s.Quota)
			last[s.probeTarget] = s
		}
	}
	rows := []gin.H{}
	for _, t := range targets {
		rows = append(rows, gin.H{"channel": t.Channel, "model": t.Model, "last": last[t], "quota": totals[t]})
	}
	common.ApiSuccess(c, gin.H{"config": state.Config, "rows": rows})
}

func SaveModelProbes(c *gin.Context) {
	var config probeConfig
	if err := c.ShouldBindJSON(&config); err != nil || !config.validSchedule() {
		common.ApiErrorMsg(c, "Invalid parameters")
		return
	}
	if _, err := probes.snapshot(); err != nil {
		common.ApiError(c, err)
		return
	}
	candidates, err := probeCandidates()
	if err != nil {
		common.ApiError(c, err)
		return
	}
	for _, t := range config.Targets {
		if !slices.Contains(candidates, t) {
			common.ApiErrorMsg(c, "Invalid parameters")
			return
		}
	}
	if _, err = probes.save(&config, nil); err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, config)
}

func PublicModelProbes(c *gin.Context) {
	state, err := probes.snapshot()
	if err != nil {
		common.ApiErrorMsg(c, "Internal server error")
		return
	}
	result := map[string][]probePoint{}
	intervals := map[string]int{}
	if state.Config.Enabled {
		groups := usablePerfMetricGroups(c)
		visible := map[string]bool{}
		for _, p := range model.GetPricing() {
			for _, group := range p.EnableGroup {
				if slices.Contains(groups, group) {
					visible[p.ModelName] = true
					break
				}
			}
		}
		allowed := map[probeTarget]bool{}
		channels := map[int]*model.Channel{}
		for _, t := range state.Config.Targets {
			if !visible[t.Model] {
				continue
			}
			channel, found := channels[t.Channel]
			if !found {
				channel, _ = model.CacheGetChannel(t.Channel)
				channels[t.Channel] = channel
			}
			if channel == nil || channel.Status != common.ChannelStatusEnabled || !slices.Contains(channel.GetModels(), t.Model) {
				continue
			}
			for _, group := range channel.GetGroups() {
				if slices.Contains(groups, group) {
					allowed[t] = true
					minutes := state.Config.minutesFor(t)
					name := model.PublicModelName(t.Model)
					if old, ok := intervals[name]; !ok || minutes < old {
						intervals[name] = minutes
					}
					result[name] = []probePoint{}
					break
				}
			}
		}
		cutoff := time.Now().Unix() - probeWeek
		for _, s := range state.Samples {
			if s.Time > cutoff && allowed[s.probeTarget] {
				name := model.PublicModelName(s.Model)
				result[name] = append(result[name], s.probePoint)
			}
		}
	}
	common.ApiSuccess(c, gin.H{"minutes": state.Config.Minutes, "models": result, "intervals": intervals, "now": time.Now().Unix()})
}

type modelProbeHandler struct{}

func (modelProbeHandler) Type() string { return "model_probe" }
func (modelProbeHandler) Enabled() bool {
	state, err := probes.snapshot()
	if err != nil {
		return false
	}
	for _, t := range state.due(time.Now().Unix()) {
		channel, err := model.CacheGetChannel(t.Channel)
		if err == nil && canProbe(channel, t.Model) {
			return true
		}
	}
	return false
}

func supportsProbeChat(channel *model.Channel, name string) bool {
	if channel == nil {
		return false
	}
	if channel.Type == constant.ChannelTypeAdvancedCustom {
		_, matched := channel.GetOtherSettings().AdvancedCustom.MatchPathForModel("/v1/chat/completions", name)
		return matched
	}
	return channel.Type == constant.ChannelTypeOpenAI
}

func canProbe(channel *model.Channel, name string) bool {
	return channel != nil && channel.Status == common.ChannelStatusEnabled &&
		supportsProbeChat(channel, name) && slices.Contains(channel.GetModels(), name) &&
		probeTextModel(name) && helper.HasPriceOrRatioEntry(name)
}

func (modelProbeHandler) Interval() time.Duration {
	// Back off on task errors. Per-target intervals are enforced in due.
	return time.Minute
}
func (modelProbeHandler) NewPayload() any { return nil }

func (modelProbeHandler) Run(ctx context.Context, task *model.SystemTask, runnerID string) {
	report := service.NewSystemTaskProgressReporter(task, runnerID)
	checked, failed, err := runModelProbes(ctx, report)
	status := model.SystemTaskStatusSucceeded
	if err != nil {
		status = model.SystemTaskStatusFailed
	}
	finishSystemTaskHandler(task, runnerID, status, map[string]int{"checked": checked, "failed": failed}, err)
}

func runModelProbes(ctx context.Context, report func(int, int)) (int, int, error) {
	state, err := probes.snapshot()
	if err != nil || !state.Config.Enabled {
		return 0, 0, err
	}
	user, err := resolveChannelTestUserID(nil)
	if err != nil {
		return 0, 0, err
	}
	checked, failed := 0, 0
	due := state.due(time.Now().Unix())
	for i, target := range due {
		if ctx.Err() != nil {
			return checked, failed, ctx.Err()
		}
		current, _ := probes.snapshot()
		if !current.Config.Enabled {
			break
		}
		if !slices.Contains(current.due(time.Now().Unix()), target) {
			continue
		}
		channel, err := model.GetChannelById(target.Channel, true)
		if err != nil || !canProbe(channel, target.Model) {
			continue
		}
		sample := probeSample{probeTarget: target}
		timeout, cancel := context.WithTimeout(ctx, 45*time.Second)
		result := runChannelTest(timeout, channel, user, target.Model, string(constant.EndpointTypeOpenAI), true, &sample)
		sample.OK = result.localErr == nil && result.newAPIError == nil && timeout.Err() == nil
		cancel()
		if ctx.Err() != nil {
			return checked, failed, ctx.Err()
		}
		sample.Time = time.Now().Unix()
		if result.newAPIError != nil {
			sample.Code = result.newAPIError.StatusCode
		}
		alert, err := probes.save(nil, &sample)
		if err != nil {
			return checked, failed, err
		}
		checked++
		if !sample.OK {
			failed++
		}
		if alert {
			service.NotifyChannelWatchers(fmt.Sprintf("model_probe_%d_%s", target.Channel, target.Model), func(lang string) (string, string) {
				if strings.HasPrefix(lang, "zh") || lang == "" {
					return "模型健康检测告警", fmt.Sprintf("渠道 #%d 的 %s 已连续三次检测失败。", target.Channel, target.Model)
				}
				return "Model health alert", fmt.Sprintf("Channel #%d failed three consecutive checks for %s.", target.Channel, target.Model)
			})
		}
		report(i+1, len(due))
		if i+1 < len(due) {
			select {
			case <-ctx.Done():
				return checked, failed, ctx.Err()
			case <-time.After(2 * time.Second):
			}
		}
	}
	return checked, failed, nil
}
