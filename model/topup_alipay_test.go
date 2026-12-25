package model

import (
	"os"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/glebarez/sqlite"
	"github.com/stretchr/testify/require"
	"gorm.io/driver/mysql"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"
	"gorm.io/gorm/schema"
)

func TestAlipaySettlement(t *testing.T) {
	for _, dialect := range []string{"sqlite", "mysql", "postgres"} {
		t.Run(dialect, func(t *testing.T) {
			var driver gorm.Dialector
			switch dialect {
			case "sqlite":
				driver = sqlite.Open(":memory:")
			case "mysql":
				dsn := os.Getenv("TEST_MYSQL_DSN")
				if dsn == "" {
					t.Skip("TEST_MYSQL_DSN not configured")
				}
				driver = mysql.Open(dsn)
			case "postgres":
				dsn := os.Getenv("TEST_POSTGRES_DSN")
				if dsn == "" {
					t.Skip("TEST_POSTGRES_DSN not configured")
				}
				driver = postgres.Open(dsn)
			}
			db, err := gorm.Open(driver, &gorm.Config{NamingStrategy: schema.NamingStrategy{TablePrefix: "alipay_test_"}})
			require.NoError(t, err)
			sqlDB, err := db.DB()
			require.NoError(t, err)
			sqlDB.SetMaxOpenConns(1)
			previousDB, previousType := DB, common.MainDatabaseType()
			DB = db
			common.SetMainDatabaseType(common.DatabaseType(dialect))
			initCol()
			t.Cleanup(func() {
				require.NoError(t, db.Migrator().DropTable(&TopUp{}, &User{}))
				DB = previousDB
				common.SetMainDatabaseType(previousType)
				initCol()
				require.NoError(t, sqlDB.Close())
			})
			require.NoError(t, db.AutoMigrate(&User{}, &TopUp{}))
			insertUserForPaymentGuardTest(t, 401, 100)
			for _, order := range []string{"ali1", "ali2"} {
				top := TopUp{TradeNo: order, UserId: 401, PaymentProvider: PaymentProviderAlipay, PaymentMethod: "alipay", Amount: 1, Money: 7.3, CreditQuota: 500000, Status: common.TopUpStatusPending}
				require.NoError(t, top.Insert())
			}
			require.Error(t, ManualCompleteTopUp("ali1", ""))
			require.Error(t, RechargeAlipay("ali1", "123", "7.29", ""))
			require.Equal(t, 100, getUserQuotaForPaymentGuardTest(t, 401))
			require.Equal(t, common.TopUpStatusPending, getTopUpStatusForPaymentGuardTest(t, "ali1"))
			if dialect != "sqlite" {
				sqlDB.SetMaxOpenConns(4)
			}
			results := make(chan error, 4)
			for i := 0; i < 4; i++ {
				go func() { results <- RechargeAlipay("ali1", "123", "7.30", "") }()
			}
			for i := 0; i < 4; i++ {
				require.NoError(t, <-results)
			}
			require.Equal(t, 500100, getUserQuotaForPaymentGuardTest(t, 401))
			require.Error(t, RechargeAlipay("ali1", "456", "7.30", ""))
			require.Error(t, RechargeAlipay("ali2", "123", "7.30", ""))
			require.Equal(t, common.TopUpStatusPending, getTopUpStatusForPaymentGuardTest(t, "ali2"))
			require.NoError(t, db.Model(&User{}).Where("id = ?", 401).Update("quota", common.MaxWalletQuota).Error)
			require.Error(t, RechargeAlipay("ali2", "789", "7.30", ""))
			require.Equal(t, common.TopUpStatusPending, getTopUpStatusForPaymentGuardTest(t, "ali2"))
			require.Nil(t, GetTopUpByTradeNo("ali2").AlipayTransaction)
		})
	}
}
