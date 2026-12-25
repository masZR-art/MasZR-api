package model

import (
	"fmt"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/logger"
	"github.com/shopspring/decimal"
	"gorm.io/gorm"
)

// RechargeAlipay serializes the webhook, the returning browser and reconciliation
// on the same local order. The provider transaction ID is also unique across orders.
func RechargeAlipay(order, transaction, paid, ip string) error {
	amount, err := decimal.NewFromString(paid)
	if err != nil || !amount.IsPositive() || transaction == "" {
		return ErrPaymentMethodMismatch
	}
	var top TopUp
	credited := false
	err = DB.Transaction(func(tx *gorm.DB) error {
		if err := lockForUpdate(tx).Where("trade_no = ?", order).First(&top).Error; err != nil {
			return ErrTopUpNotFound
		}
		if top.PaymentProvider != PaymentProviderAlipay || !amount.Equal(decimal.NewFromFloat(top.Money)) {
			return ErrPaymentMethodMismatch
		}
		if top.Status == common.TopUpStatusSuccess {
			if top.AlipayTransaction == nil || *top.AlipayTransaction != transaction {
				return ErrPaymentMethodMismatch
			}
			return nil
		}
		if top.Status != common.TopUpStatusPending && top.Status != common.TopUpStatusExpired {
			return ErrTopUpStatusInvalid
		}
		if top.CreditQuota <= 0 {
			return ErrInvalidTopUpQuota
		}
		result := tx.Model(&TopUp{}).Where("id = ? AND status = ?", top.Id, top.Status).Updates(map[string]any{
			"alipay_transaction": transaction, "status": common.TopUpStatusSuccess, "complete_time": common.GetTimestamp(),
		})
		if result.Error != nil {
			return result.Error
		}
		if result.RowsAffected != 1 {
			return ErrTopUpStatusInvalid
		}
		credited = true
		return creditTopUpQuota(tx, top.UserId, top.CreditQuota, nil)
	})
	if err != nil || !credited {
		return err
	}
	syncCreditUserQuotaCache(top.UserId, top.CreditQuota, common.LogText("Alipay top-up"))
	message := common.NewMessage("Online top-up succeeded, amount added: {{quota}}, payment amount: {{amount}}", map[string]any{
		"quota":  logger.FormatQuota(top.CreditQuota),
		"amount": fmt.Sprintf("%.2f", top.Money),
	})
	RecordTopupLog(top.UserId, message, ip, top.PaymentMethod, PaymentProviderAlipay)
	return nil
}

func AlipayOrdersToCheck(after int) ([]TopUp, error) {
	var orders []TopUp
	err := DB.Where("payment_provider = ? AND status = ? AND create_time < ? AND id > ?", PaymentProviderAlipay, common.TopUpStatusPending, common.GetTimestamp()-90, after).Order("id ASC").Limit(25).Find(&orders).Error
	return orders, err
}
