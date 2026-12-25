package alipay

import (
	"crypto"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"encoding/base64"
	"net/url"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/stretchr/testify/require"
)

func TestAlipayRSA2(t *testing.T) {
	app, err := rsa.GenerateKey(rand.Reader, 2048)
	require.NoError(t, err)
	platform, err := rsa.GenerateKey(rand.Reader, 2048)
	require.NoError(t, err)
	c := Client{appID: "2021999999999999", key: app, platform: &platform.PublicKey}
	const order = "MZAaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
	for _, mobile := range []bool{false, true} {
		form, err := c.Checkout(order, "7.30", "https://example.org", mobile)
		require.NoError(t, err)
		method, product := "alipay.trade.page.pay", "FAST_INSTANT_TRADE_PAY"
		if mobile {
			method, product = "alipay.trade.wap.pay", "QUICK_WAP_WAY"
		}
		require.Equal(t, method, form["method"])
		var biz map[string]string
		require.NoError(t, common.Unmarshal([]byte(form["biz_content"]), &biz))
		require.Equal(t, product, biz["product_code"])
		require.Equal(t, order, biz["out_trade_no"])
		require.Equal(t, "7.30", biz["total_amount"])
		require.Equal(t, "https://example.org/api/user/alipay/notify", form["notify_url"])
		signed := "app_id=" + c.appID + "&biz_content=" + form["biz_content"] + "&charset=utf-8&format=JSON&method=" + method + "&notify_url=" + form["notify_url"] + "&return_url=" + form["return_url"] + "&sign_type=RSA2&timestamp=" + form["timestamp"] + "&version=1.0"
		sum := sha256.Sum256([]byte(signed))
		sig, err := base64.StdEncoding.DecodeString(form["sign"])
		require.NoError(t, err)
		require.NoError(t, rsa.VerifyPKCS1v15(&app.PublicKey, crypto.SHA256, sum[:], sig))
	}
	sign := func(s string) string {
		hash := sha256.Sum256([]byte(s))
		sig, err := rsa.SignPKCS1v15(rand.Reader, platform, crypto.SHA256, hash[:])
		require.NoError(t, err)
		return base64.StdEncoding.EncodeToString(sig)
	}
	values := url.Values{"app_id": {c.appID}, "seller_id": {"2088123456789000"}, "trade_no": {"2026122512345678"}, "out_trade_no": {order}, "trade_status": {"TRADE_SUCCESS"}, "total_amount": {"7.30"}}
	values.Set("sign", sign(canonical(values)))
	values.Set("sign_type", "RSA2")
	notice, err := c.Notification(values)
	require.NoError(t, err)
	require.True(t, notice.Paid())
	c.seller = "2088123456789001"
	_, err = c.Notification(values)
	require.Error(t, err)
	c.seller = values.Get("seller_id")
	_, err = c.Notification(values)
	require.NoError(t, err)
	values.Add("total_amount", "7.30")
	_, err = c.Notification(values)
	require.Error(t, err)
	values.Set("total_amount", "0.01")
	_, err = c.Notification(values)
	require.Error(t, err)
	raw := `{"code":"10000","out_trade_no":"` + order + `","trade_no":"2026122512345678","total_amount":"7.30","trade_status":"TRADE_SUCCESS"}`
	body := []byte(`{"alipay_trade_query_response":` + raw + `,"sign":"` + sign(raw) + `"}`)
	trade, err := c.parseQuery(order, body)
	require.NoError(t, err)
	require.True(t, trade.Paid())
	_, err = c.parseQuery("wrong-order", body)
	require.Error(t, err)
	_, err = c.parseQuery(order, []byte(`{"alipay_trade_query_response":`+raw+`,"sign":"invalid"}`))
	require.Error(t, err)
}
