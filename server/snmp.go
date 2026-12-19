package main

// SNMP v2c tối thiểu: chỉ GetRequest và GetNextRequest, đủ để hỏi máy in mạng model gì, số sê-ri bao
// nhiêu, bộ đếm được bao nhiêu bản, mực còn mấy phần trăm, đang kẹt giấy hay hết giấy.
//
// Vì sao tự viết chứ không lấy thư viện: Go không có SNMP trong thư viện chuẩn, mà MAM từ đầu tới giờ
// chỉ phụ thuộc đúng một gói ngoài (go-sqlite3, đã vendor sẵn). SNMP v2c là UDP + BER, phần cần dùng
// gói gọn trong một tệp này; thêm một gói ngoài nữa thì mỗi lần build lại phải lo mạng và lo vendor.
//
// KHÔNG làm: SNMP v3 (mã hoá, xác thực), Set, Trap, GetBulk. Máy in trong công ty đều nói được v2c;
// gặp máy chỉ bật v3 thì báo không hỏi tới được chứ đừng âm thầm coi là máy chết.
// shortcut: chưa có GetBulk, nên walk một bảng dài tốn mỗi dòng một lượt hỏi — nâng khi phải đọc bảng
// vài trăm dòng (bảng mực và bảng lỗi của máy in chỉ vài dòng nên chưa cần).

import (
	"encoding/binary"
	"errors"
	"fmt"
	"math/rand"
	"net"
	"strconv"
	"strings"
	"time"
)

// Thẻ BER. Bốn thẻ đầu là chuẩn ASN.1, số còn lại do SNMP tự đặt.
const (
	berInt    = 0x02
	berStr    = 0x04
	berNull   = 0x05
	berOID    = 0x06
	berSeq    = 0x30
	berIP     = 0x40 // IpAddress: 4 byte
	berCnt32  = 0x41 // Counter32: KHÔNG dấu, bộ đếm trang của máy in nằm ở đây
	berGauge  = 0x42 // Gauge32 / Unsigned32: mức mực nằm ở đây
	berTicks  = 0x43 // TimeTicks: 1/100 giây
	berCnt64  = 0x46 // Counter64
	berNoObj  = 0x80 // noSuchObject: máy không có mục này
	berNoInst = 0x81 // noSuchInstance
	berEndMIB = 0x82 // endOfMibView: hết bảng, walk dừng ở đây

	pduGet     = 0xA0
	pduGetNext = 0xA1
	pduResp    = 0xA2
)

// Cổng SNMP. Chỉ test đổi sang cổng tạm để dựng máy in giả; chạy thật luôn là 161.
var snmpPort = "161"

// snmpVar: một mục máy trả về. Str cho chuỗi, Num cho số; Kind là thẻ BER để chỗ gọi biết nó là loại gì.
type snmpVar struct {
	OID  string
	Kind byte
	Str  string
	Num  int64
	Bin  []byte // giá trị thô: Str đã lọc ký tự điều khiển nên hỏng với dữ liệu nhị phân như địa chỉ MAC
}

// Thiếu: máy trả về nhưng bảo "không có mục này". Khác hẳn hỏi không tới (lỗi mạng) — máy in đời cũ
// không có mục số sê-ri là chuyện bình thường, đừng vì thế mà coi cả máy là hỏng.
func (v snmpVar) Thieu() bool {
	return v.Kind == berNoObj || v.Kind == berNoInst || v.Kind == berEndMIB
}

func (v snmpVar) String() string {
	if v.Thieu() {
		return ""
	}
	if v.Str != "" {
		return v.Str
	}
	switch v.Kind {
	case berInt, berCnt32, berGauge, berTicks, berCnt64:
		return strconv.FormatInt(v.Num, 10)
	}
	return ""
}

// ---------- mã hoá BER ----------

func berTLV(tag byte, body []byte) []byte {
	out := []byte{tag}
	switch n := len(body); {
	case n < 0x80:
		out = append(out, byte(n))
	case n < 0x100:
		out = append(out, 0x81, byte(n))
	default:
		out = append(out, 0x82, byte(n>>8), byte(n))
	}
	return append(out, body...)
}

func berEncInt(n int64) []byte {
	var b [8]byte
	binary.BigEndian.PutUint64(b[:], uint64(n))
	i := 0
	// Bỏ byte thừa ở đầu, nhưng phải giữ lại một byte 0x00 khi bit dấu của byte sau đang bật, không thì
	// số dương hoá số âm.
	for i < 7 && ((b[i] == 0 && b[i+1]&0x80 == 0) || (b[i] == 0xFF && b[i+1]&0x80 != 0)) {
		i++
	}
	return berTLV(berInt, b[i:])
}

func berEncOID(oid string) ([]byte, error) {
	parts := strings.Split(strings.TrimPrefix(oid, "."), ".")
	if len(parts) < 2 {
		return nil, fmt.Errorf("OID %q quá ngắn", oid)
	}
	num := make([]uint64, len(parts))
	for i, p := range parts {
		n, err := strconv.ParseUint(p, 10, 32)
		if err != nil {
			return nil, fmt.Errorf("OID %q sai ở đoạn %q", oid, p)
		}
		num[i] = n
	}
	if num[0] > 2 || num[1] > 39 {
		return nil, fmt.Errorf("OID %q sai hai đoạn đầu", oid)
	}
	body := []byte{byte(num[0]*40 + num[1])}
	for _, n := range num[2:] {
		body = append(body, berBase128(n)...)
	}
	return berTLV(berOID, body), nil
}

// berBase128: mỗi đoạn OID ghi 7 bit một byte, byte cuối không bật bit cao.
func berBase128(n uint64) []byte {
	out := []byte{byte(n & 0x7F)}
	for n >>= 7; n > 0; n >>= 7 {
		out = append([]byte{byte(n&0x7F) | 0x80}, out...)
	}
	return out
}

// ---------- giải mã BER ----------

// berRead: cắt một TLV ở đầu b, trả thẻ, phần thân và phần còn lại.
func berRead(b []byte) (tag byte, body, rest []byte, err error) {
	if len(b) < 2 {
		return 0, nil, nil, errors.New("gói SNMP cụt")
	}
	tag = b[0]
	n, i := int(b[1]), 2
	if n&0x80 != 0 {
		k := n & 0x7F
		if k == 0 || k > 4 || len(b) < 2+k {
			return 0, nil, nil, errors.New("độ dài trong gói SNMP không đọc được")
		}
		n = 0
		for _, c := range b[2 : 2+k] {
			n = n<<8 | int(c)
		}
		i = 2 + k
	}
	if n < 0 || len(b) < i+n {
		return 0, nil, nil, errors.New("gói SNMP ngắn hơn độ dài nó khai")
	}
	return tag, b[i : i+n], b[i+n:], nil
}

func berDecInt(b []byte, signed bool) int64 {
	if len(b) == 0 {
		return 0
	}
	var n int64
	if signed && b[0]&0x80 != 0 {
		n = -1 // kéo dấu ra cả 8 byte rồi mới chèn các byte thật vào
	}
	for _, c := range b {
		n = n<<8 | int64(c)
	}
	return n
}

func berDecOID(b []byte) string {
	if len(b) == 0 {
		return ""
	}
	out := []string{strconv.Itoa(int(b[0]) / 40), strconv.Itoa(int(b[0]) % 40)}
	var n uint64
	for _, c := range b[1:] {
		n = n<<7 | uint64(c&0x7F)
		if c&0x80 == 0 {
			out = append(out, strconv.FormatUint(n, 10))
			n = 0
		}
	}
	return strings.Join(out, ".")
}

// ---------- hỏi máy ----------

func snmpBuild(pdu byte, community string, reqID int64, oids []string) ([]byte, error) {
	var vbs []byte
	for _, o := range oids {
		eo, err := berEncOID(o)
		if err != nil {
			return nil, err
		}
		vbs = append(vbs, berTLV(berSeq, append(eo, berTLV(berNull, nil)...))...)
	}
	body := append(berEncInt(reqID), berEncInt(0)...) // error-status
	body = append(body, berEncInt(0)...)              // error-index
	body = append(body, berTLV(berSeq, vbs)...)
	msg := append(berEncInt(1), berTLV(berStr, []byte(community))...) // 1 = v2c
	msg = append(msg, berTLV(pdu, body)...)
	return berTLV(berSeq, msg), nil
}

func snmpParse(b []byte, reqID int64) ([]snmpVar, error) {
	tag, body, _, err := berRead(b)
	if err != nil {
		return nil, err
	}
	if tag != berSeq {
		return nil, fmt.Errorf("gói trả về không phải SNMP (thẻ 0x%02X)", tag)
	}
	_, _, rest, err := berRead(body) // version
	if err != nil {
		return nil, err
	}
	_, _, rest, err = berRead(rest) // community
	if err != nil {
		return nil, err
	}
	tag, pdu, _, err := berRead(rest)
	if err != nil {
		return nil, err
	}
	if tag != pduResp {
		return nil, fmt.Errorf("chờ GetResponse mà nhận 0x%02X", tag)
	}
	_, idB, rest, err := berRead(pdu)
	if err != nil {
		return nil, err
	}
	if got := berDecInt(idB, true); got != reqID {
		return nil, fmt.Errorf("lạc gói: hỏi %d mà trả lời %d", reqID, got)
	}
	_, errB, rest, err := berRead(rest)
	if err != nil {
		return nil, err
	}
	_, idxB, rest, err := berRead(rest)
	if err != nil {
		return nil, err
	}
	if st := berDecInt(errB, true); st != 0 {
		return nil, fmt.Errorf("máy báo lỗi SNMP %s ở mục thứ %d", snmpErrName(st), berDecInt(idxB, true))
	}
	_, vbs, _, err := berRead(rest)
	if err != nil {
		return nil, err
	}

	var out []snmpVar
	for len(vbs) > 0 {
		var vb []byte
		if _, vb, vbs, err = berRead(vbs); err != nil {
			return nil, err
		}
		_, oidB, valPart, err := berRead(vb)
		if err != nil {
			return nil, err
		}
		vtag, val, _, err := berRead(valPart)
		if err != nil {
			return nil, err
		}
		v := snmpVar{OID: berDecOID(oidB), Kind: vtag, Bin: val}
		switch vtag {
		case berStr:
			// Tên model hay có khoảng trắng và ký tự điều khiển thừa ở đuôi.
			v.Str = strings.TrimSpace(strings.Map(func(r rune) rune {
				if r < 0x20 && r != '\n' {
					return -1
				}
				return r
			}, string(val)))
		case berOID:
			v.Str = berDecOID(val)
		case berIP:
			if len(val) == 4 {
				v.Str = net.IP(val).String()
			}
		case berInt:
			v.Num = berDecInt(val, true)
		case berCnt32, berGauge, berTicks, berCnt64:
			v.Num = berDecInt(val, false) // bộ đếm trang vượt 2^31 là chuyện thường, không được coi là số âm
		}
		out = append(out, v)
	}
	return out, nil
}

func snmpErrName(st int64) string {
	switch st {
	case 1:
		return "tooBig (hỏi nhiều mục quá)"
	case 2:
		return "noSuchName (không có mục này)"
	case 5:
		return "genErr"
	}
	return "mã " + strconv.FormatInt(st, 10)
}

// snmpAsk: gửi một lượt hỏi và chờ trả lời. Hỏi lại một lần nếu quá hạn — UDP mất gói là chuyện thường,
// mà máy in trong mạng công ty thì đáng hỏi lại hơn là báo chết ngay.
func snmpAsk(ip, community string, pdu byte, oids []string, timeout time.Duration) ([]snmpVar, error) {
	if community == "" {
		community = "public"
	}
	addr := net.JoinHostPort(ip, snmpPort)
	var lastErr error
	for lan := 0; lan < 2; lan++ {
		reqID := rand.Int63n(0x7FFFFFFF)
		req, err := snmpBuild(pdu, community, reqID, oids)
		if err != nil {
			return nil, err // OID viết sai thì hỏi lại cũng thế
		}
		c, err := net.DialTimeout("udp", addr, timeout)
		if err != nil {
			return nil, err
		}
		vars, err := func() ([]snmpVar, error) {
			defer c.Close()
			if err := c.SetDeadline(time.Now().Add(timeout)); err != nil {
				return nil, err
			}
			if _, err := c.Write(req); err != nil {
				return nil, err
			}
			buf := make([]byte, 8192)
			n, err := c.Read(buf)
			if err != nil {
				return nil, err
			}
			return snmpParse(buf[:n], reqID)
		}()
		if err == nil {
			return vars, nil
		}
		lastErr = err
		var ne net.Error
		if !errors.As(err, &ne) || !ne.Timeout() {
			break // lỗi thật (gói hỏng, máy báo lỗi) thì hỏi lại vô ích
		}
	}
	return nil, lastErr
}

func snmpGet(ip, community string, oids []string, timeout time.Duration) ([]snmpVar, error) {
	return snmpAsk(ip, community, pduGet, oids, timeout)
}

// snmpWalk: đi hết một bảng từ gốc root. Dừng khi máy trả về OID đã ra ngoài gốc hoặc hết bảng.
// max chặn số dòng để một máy trả lời loạn không treo cả lượt đo.
func snmpWalk(ip, community, root string, max int, timeout time.Duration) ([]snmpVar, error) {
	if max <= 0 {
		max = 64
	}
	cur, out := root, []snmpVar{}
	for len(out) < max {
		vars, err := snmpAsk(ip, community, pduGetNext, []string{cur}, timeout)
		if err != nil {
			if len(out) > 0 {
				return out, nil // đã lấy được mấy dòng đầu thì dùng tạm, đừng vứt cả bảng
			}
			return nil, err
		}
		if len(vars) == 0 {
			break
		}
		v := vars[0]
		if v.Thieu() || !strings.HasPrefix(v.OID, root+".") {
			break
		}
		out = append(out, v)
		if v.OID == cur {
			break // máy trả lại đúng OID vừa hỏi: đi tiếp là lặp vô tận
		}
		cur = v.OID
	}
	return out, nil
}
