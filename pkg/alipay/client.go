// Package alipay handles RSA2 page checkout and signed server queries for a
// directly contracted merchant. It does not support delegated seller tokens.
package alipay

import (
	"context"
	"crypto"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"crypto/x509"
	"encoding/base64"
	"errors"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
)

const Gateway = "https://openapi.alipay.com/gateway.do?charset=utf-8"

var china = time.FixedZone("CST", 8*3600)
var ErrInvalid = errors.New("invalid Alipay response")
var tradeID = regexp.MustCompile("^[0-9]{12,64}$")
var price = regexp.MustCompile("^[0-9]{1,12}([.][0-9]{1,2})?$")

type Client struct {
	appID      string
	key        *rsa.PrivateKey
	platform   *rsa.PublicKey
	httpClient *http.Client
	seller     string
}

func Load(dir string) (*Client, error) {
	read := func(name string) ([]byte, error) {
		raw, err := os.ReadFile(filepath.Join(dir, name))
		if err != nil {
			return nil, err
		}
		return base64.StdEncoding.DecodeString(strings.TrimSpace(string(raw)))
	}
	app, err := os.ReadFile(filepath.Join(dir, "appid"))
	if err != nil {
		return nil, err
	}
	appID := strings.TrimSpace(string(app))
	if !regexp.MustCompile("^[0-9]{16,32}$").MatchString(appID) {
		return nil, ErrInvalid
	}
	secret, err := read("private.pk8")
	if err != nil {
		return nil, err
	}
	defer clear(secret)
	k, err := x509.ParsePKCS8PrivateKey(secret)
	if err != nil {
		return nil, err
	}
	key, ok := k.(*rsa.PrivateKey)
	if !ok || key.N.BitLen() < 2048 {
		return nil, ErrInvalid
	}
	data, err := read("alipay.pub")
	if err != nil {
		return nil, err
	}
	p, err := x509.ParsePKIXPublicKey(data)
	if err != nil {
		return nil, err
	}
	pub, ok := p.(*rsa.PublicKey)
	if !ok || pub.N.BitLen() < 2048 || pub.Equal(&key.PublicKey) {
		return nil, ErrInvalid
	}
	transport := &http.Transport{MaxIdleConnsPerHost: 8, IdleConnTimeout: 60 * time.Second, TLSHandshakeTimeout: 6 * time.Second}
	if socket := os.Getenv("ALIPAY_QUERY_SOCKET"); socket != "" {
		// Only TCP transport changes. HTTPS still verifies the official gateway hostname.
		transport.DialContext = func(ctx context.Context, network, address string) (net.Conn, error) {
			return (&net.Dialer{}).DialContext(ctx, "unix", socket)
		}
	}
	client := &http.Client{Transport: transport, Timeout: 10 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	return &Client{appID: appID, key: key, platform: pub, httpClient: client, seller: os.Getenv("ALIPAY_SELLER_ID")}, nil
}

func canonical(params url.Values) string {
	keys := make([]string, 0, len(params))
	for key := range params {
		if params.Get(key) != "" {
			keys = append(keys, key)
		}
	}
	sort.Strings(keys)
	fields := make([]string, 0, len(keys))
	for _, key := range keys {
		fields = append(fields, key+"="+params.Get(key))
	}
	return strings.Join(fields, "&")
}

func (c *Client) signed(method string, biz map[string]string, extra url.Values) (url.Values, error) {
	data, err := common.Marshal(biz)
	if err != nil {
		return nil, err
	}
	extra.Set("app_id", c.appID)
	extra.Set("charset", "utf-8")
	extra.Set("format", "JSON")
	extra.Set("method", method)
	extra.Set("sign_type", "RSA2")
	extra.Set("version", "1.0")
	extra.Set("timestamp", time.Now().In(china).Format("2006-01-02 15:04:05"))
	extra.Set("biz_content", string(data))
	sum := sha256.Sum256([]byte(canonical(extra)))
	sig, err := rsa.SignPKCS1v15(rand.Reader, c.key, crypto.SHA256, sum[:])
	if err != nil {
		return nil, err
	}
	extra.Set("sign", base64.StdEncoding.EncodeToString(sig))
	return extra, nil
}

func (c *Client) Checkout(order, amount, base string, mobile bool) (map[string]string, error) {
	method, product := "alipay.trade.page.pay", "FAST_INSTANT_TRADE_PAY"
	if mobile {
		method, product = "alipay.trade.wap.pay", "QUICK_WAP_WAY"
	}
	params, err := c.signed(method, map[string]string{
		"product_code": product, "out_trade_no": order, "subject": "MasZR AI 服务额度充值", "total_amount": amount, "timeout_express": "15m",
	}, url.Values{"return_url": {base + "/api/user/alipay/return"}, "notify_url": {base + "/api/user/alipay/notify"}})
	if err != nil {
		return nil, err
	}
	form := make(map[string]string, len(params))
	for key := range params {
		form[key] = params.Get(key)
	}
	return form, nil
}

func (c *Client) verify(content []byte, signature string) bool {
	sig, err := base64.StdEncoding.DecodeString(signature)
	if err != nil {
		return false
	}
	sum := sha256.Sum256(content)
	return rsa.VerifyPKCS1v15(c.platform, crypto.SHA256, sum[:], sig) == nil
}

type Trade struct {
	Order   string `json:"out_trade_no"`
	ID      string `json:"trade_no"`
	Amount  string `json:"total_amount"`
	Status  string `json:"trade_status"`
	Code    string `json:"code"`
	SubCode string `json:"sub_code"`
}

func (t Trade) Paid() bool {
	return (t.Status == "TRADE_SUCCESS" || t.Status == "TRADE_FINISHED") && tradeID.MatchString(t.ID) && price.MatchString(t.Amount)
}

func (c *Client) HasSellerID() bool {
	return c.seller != ""
}

func (c *Client) Notification(values url.Values) (Trade, error) {
	if values.Get("sign_type") != "RSA2" || values.Get("app_id") != c.appID || !tradeID.MatchString(values.Get("seller_id")) {
		return Trade{}, ErrInvalid
	}
	if c.HasSellerID() && values.Get("seller_id") != c.seller {
		return Trade{}, ErrInvalid
	}
	if authApp := values.Get("auth_app_id"); authApp != "" && authApp != c.appID {
		return Trade{}, ErrInvalid
	}
	params := url.Values{}
	for k, v := range values {
		if len(v) != 1 {
			return Trade{}, ErrInvalid
		}
		if k != "sign" && k != "sign_type" {
			params[k] = v
		}
	}
	if !c.verify([]byte(canonical(params)), values.Get("sign")) {
		return Trade{}, ErrInvalid
	}
	return Trade{Order: values.Get("out_trade_no"), ID: values.Get("trade_no"), Amount: values.Get("total_amount"), Status: values.Get("trade_status")}, nil
}

func (c *Client) parseQuery(order string, body []byte) (Trade, error) {
	var env struct {
		Raw       common.RawMessage `json:"alipay_trade_query_response"`
		Signature string            `json:"sign"`
	}
	if common.Unmarshal(body, &env) != nil || len(env.Raw) == 0 || !c.verify(env.Raw, env.Signature) {
		return Trade{}, ErrInvalid
	}
	var trade Trade
	if common.Unmarshal(env.Raw, &trade) != nil {
		return Trade{}, ErrInvalid
	}
	if trade.Code == "40004" && trade.SubCode == "ACQ.TRADE_NOT_EXIST" {
		return Trade{SubCode: trade.SubCode}, nil
	}
	if trade.Code != "10000" || trade.Order != order || !tradeID.MatchString(trade.ID) || !price.MatchString(trade.Amount) {
		return Trade{}, ErrInvalid
	}
	return trade, nil
}

// Only query by our own order number, under this application's merchant account.
func (c *Client) Query(ctx context.Context, order string) (Trade, error) {
	p, err := c.signed("alipay.trade.query", map[string]string{"out_trade_no": order}, url.Values{})
	if err != nil {
		return Trade{}, err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, Gateway, strings.NewReader(p.Encode()))
	if err != nil {
		return Trade{}, err
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded;charset=utf-8")
	resp, err := c.httpClient.Do(req)
	if err != nil {
		return Trade{}, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return Trade{}, ErrInvalid
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		return Trade{}, err
	}
	return c.parseQuery(order, body)
}
