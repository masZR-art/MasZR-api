package controller

import (
	"net/http"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting/billing_setting"
	"github.com/QuantumNous/new-api/setting/ratio_setting"

	"github.com/gin-gonic/gin"
)

// Expose only a configured route's own prices when an older, inactive
// qualified entry and the active model share a public spelling.
func publicRatioKeys[T any](values map[string]T) map[string]T {
	result := make(map[string]T, len(values))
	for name, value := range values {
		public := model.PublicModelName(name)
		if model.RouteModelName(public) == name {
			result[public] = value
		}
	}
	return result
}

func GetRatioConfig(c *gin.Context) {
	if !ratio_setting.IsExposeRatioEnabled() {
		common.ApiErrorStatus(c, http.StatusForbidden, common.NewMessage("The ratio config API is not enabled"))
		return
	}

	data := billing_setting.GetPricingSyncData(map[string]any(ratio_setting.GetExposedData()))
	for key, values := range data {
		switch values := values.(type) {
		case map[string]float64:
			data[key] = publicRatioKeys(values)
		case map[string]string:
			data[key] = publicRatioKeys(values)
		}
	}
	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"message": "",
		"data":    data,
	})
}
