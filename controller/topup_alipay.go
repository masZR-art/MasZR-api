package controller

import (
	"context"
	"net/http"
	"os"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/pkg/alipay"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/gin-gonic/gin"
	"github.com/shopspring/decimal"
)

var directAlipay *alipay.Client
var alipayOrder = regexp.MustCompile("^MZA[0-9a-f]{32}$")

func StartAlipay() {
	dir := os.Getenv("ALIPAY_KEY_DIR")
	if dir == "" {
		return
	}
	client, err := alipay.Load(dir)
	if err != nil {
		common.SysError(common.LogText("Alipay key files are invalid or missing"))
		return
	}
	directAlipay = client
	if common.IsMasterNode {
		go reconcileAlipay()
	}
}

func alipayEnabled() bool {
	return directAlipay != nil && os.Getenv("ALIPAY_ENABLED") == "true" && operation_setting.IsPaymentComplianceConfirmed() && strings.HasPrefix(paymentReturnPath(""), "https://")
}

// Prices use the same site rate, user group and discounts as other CNY checkouts.
func alipayQuote(amount int64, group string) (string, int, error) {
	if amount < getMinTopup() || amount <= 0 {
		return "", 0, common.NewMessage("Invalid top-up amount")
	}
	quota, err := validateTopUpQuota(amount)
	if err != nil {
		return "", 0, err
	}
	if operation_setting.GetQuotaDisplayType() == operation_setting.QuotaDisplayTypeTokens && int64(quota) != amount {
		return "", 0, model.ErrInvalidTopUpQuota
	}
	price := topUpPrice(amount, group).Round(2)
	if price.LessThan(decimal.NewFromFloat(0.01)) || price.GreaterThan(decimal.NewFromInt(99999999)) {
		return "", 0, common.NewMessage("Invalid top-up amount")
	}
	return price.StringFixed(2), quota, nil
}

func alipayOptions(id int) gin.H {
	if !alipayEnabled() {
		return nil
	}
	group, err := model.GetUserGroup(id, true)
	if err != nil {
		return nil
	}
	options := []gin.H{}
	minAmount := getMinTopup()
	amounts := operation_setting.GetPaymentSetting().AmountOptions
	if len(amounts) > 0 && int64(amounts[0]) > minAmount {
		amounts = append([]int{int(minAmount)}, amounts...)
	}
	for _, n := range amounts {
		price, quota, err := alipayQuote(int64(n), group)
		if err == nil {
			options = append(options, gin.H{"amount": n, "price": price, "quota": quota})
		}
	}
	return gin.H{"minimum": minAmount, "options": options}
}

func RequestAlipay(c *gin.Context) {
	if !alipayEnabled() || c.GetBool("use_access_token") {
		common.ApiErrorT(c, "Payment information has not been configured by administrator")
		return
	}
	var req struct {
		Amount int64  `json:"amount"`
		Price  string `json:"price"`
		Mobile bool   `json:"mobile"`
	}
	if c.ShouldBindJSON(&req) != nil {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	id := c.GetInt("id")
	group, err := model.GetUserGroup(id, true)
	if err != nil {
		common.ApiErrorT(c, "Failed to get the user group")
		return
	}
	price, quota, err := alipayQuote(req.Amount, group)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	if c.FullPath() == "/api/user/alipay/quote" {
		common.ApiSuccess(c, gin.H{"amount": req.Amount, "price": price, "quota": quota})
		return
	}
	if price != req.Price {
		common.ApiErrorT(c, "Price changed. Refresh the page and try again.")
		return
	}
	if err := model.ValidateTopUpQuotaCapacity(id, quota); err != nil {
		common.ApiError(c, err)
		return
	}
	order := "MZA" + common.GetUUID()
	form, err := directAlipay.Checkout(order, price, paymentReturnPath(""), req.Mobile)
	if err != nil {
		common.ApiErrorT(c, "Failed to start payment")
		return
	}
	money, _ := strconv.ParseFloat(price, 64)
	amount := req.Amount
	if operation_setting.GetQuotaDisplayType() == operation_setting.QuotaDisplayTypeTokens {
		amount = decimal.NewFromInt(amount).Div(decimal.NewFromFloat(common.QuotaPerUnit)).IntPart()
	}
	top := model.TopUp{
		UserId:          id,
		Amount:          amount,
		Money:           money,
		TradeNo:         order,
		PaymentMethod:   "alipay",
		PaymentProvider: model.PaymentProviderAlipay,
		CreditQuota:     quota,
		CreateTime:      common.GetTimestamp(),
		Status:          common.TopUpStatusPending,
	}
	if err := top.Insert(); err != nil {
		common.ApiErrorT(c, "Failed to create order")
		return
	}
	common.ApiSuccess(c, gin.H{"order": order, "fields": form, "gateway": alipay.Gateway})
}

func AlipayReturn(c *gin.Context) {
	// Browser returns are untrusted and never settle an order.
	target := "/wallet"
	if order := c.Query("out_trade_no"); alipayOrder.MatchString(order) {
		target += "?alipay_order=" + order
	}
	c.Header("Referrer-Policy", "no-referrer")
	c.Redirect(http.StatusSeeOther, target)
}

func AlipayNotify(c *gin.Context) {
	if directAlipay == nil || c.Request.ParseForm() != nil {
		c.String(400, "failure")
		return
	}
	notice, err := directAlipay.Notification(c.Request.PostForm)
	if err != nil || !alipayOrder.MatchString(notice.Order) {
		c.String(400, "failure")
		return
	}
	if !notice.Paid() {
		c.String(200, "success")
		return
	}
	status, err := checkAlipay(c.Request.Context(), notice.Order, 0, &notice, c.ClientIP())
	if err != nil || status != common.TopUpStatusSuccess {
		c.String(200, "failure")
		return
	}
	c.String(200, "success")
}

func AlipayStatus(c *gin.Context) {
	var req struct {
		Order string `json:"order"`
	}
	if directAlipay == nil || c.ShouldBindJSON(&req) != nil || !alipayOrder.MatchString(req.Order) || c.GetInt("id") <= 0 {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	id := c.GetInt("id")
	if c.GetInt("role") >= common.RoleAdminUser {
		id = 0
	}
	status, err := checkAlipay(c.Request.Context(), req.Order, id, nil, c.ClientIP())
	if err != nil {
		common.ApiErrorT(c, "Failed to query payment status")
		return
	}
	common.ApiSuccess(c, gin.H{"status": status})
}

func checkAlipay(ctx context.Context, order string, owner int, notice *alipay.Trade, ip string) (string, error) {
	LockOrder(order)
	defer UnlockOrder(order)
	top := model.GetTopUpByTradeNo(order)
	if top == nil || top.PaymentProvider != model.PaymentProviderAlipay || (owner != 0 && owner != top.UserId) {
		return "", model.ErrTopUpNotFound
	}
	if notice != nil {
		amount, err := decimal.NewFromString(notice.Amount)
		if err != nil || !notice.Paid() || notice.Order != order || !amount.Equal(decimal.NewFromFloat(top.Money)) {
			return "", alipay.ErrInvalid
		}
	}
	if top.Status == common.TopUpStatusSuccess {
		if notice != nil && (top.AlipayTransaction == nil || notice.ID != *top.AlipayTransaction) {
			return "", alipay.ErrInvalid
		}
		return top.Status, nil
	}
	// When the operator supplied a seller ID, Notification already matched
	// it against the signed payload. Otherwise confirm the transaction using
	// this merchant's own signed query before crediting the wallet.
	if notice != nil && directAlipay.HasSellerID() {
		if err := model.RechargeAlipay(order, notice.ID, notice.Amount, ip); err != nil {
			return "", err
		}
		return common.TopUpStatusSuccess, nil
	}
	trade, err := directAlipay.Query(ctx, order)
	if err != nil {
		return "", err
	}
	if trade.Paid() {
		if notice != nil && trade.ID != notice.ID {
			return "", alipay.ErrInvalid
		}
		if err := model.RechargeAlipay(order, trade.ID, trade.Amount, ip); err != nil {
			return "", err
		}
		return common.TopUpStatusSuccess, nil
	}
	if top.Status == common.TopUpStatusPending && (trade.Status == "TRADE_CLOSED" || (trade.SubCode == "ACQ.TRADE_NOT_EXIST" && common.GetTimestamp()-top.CreateTime > 1800)) {
		return common.TopUpStatusExpired, model.UpdatePendingTopUpStatus(order, model.PaymentProviderAlipay, common.TopUpStatusExpired)
	}
	return top.Status, nil
}

func reconcileAlipay() {
	ticker := time.NewTicker(2 * time.Minute)
	defer ticker.Stop()
	cursor := 0
	for range ticker.C {
		orders, err := model.AlipayOrdersToCheck(cursor)
		if err != nil {
			common.SysError(common.LogText("Alipay pending order lookup failed"))
			continue
		}
		for _, order := range orders {
			cursor = order.Id
			if _, err := checkAlipay(context.Background(), order.TradeNo, order.UserId, nil, ""); err != nil {
				common.SysError(common.LogText("Alipay reconciliation failed for order %d", order.Id))
			}
		}
		if len(orders) < 25 {
			cursor = 0
		}
	}
}
