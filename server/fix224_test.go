package main

// Kiểm lõi SNMP v2c trong snmp.go: mã hoá OID, số âm, và cái dễ sai nhất — bộ đếm trang Counter32 vượt
// 2^31 không được hoá số âm. Không đụng mạng: tự dựng gói trả lời rồi đưa cho snmpParse đọc.

import (
	"bytes"
	"os"
	"testing"
	"time"
)

func TestBERSoVaOID(t *testing.T) {
	// Số: hai chỗ hay sai là 128 (phải chèn byte 0x00 kẻo hoá số âm) và số âm.
	for _, c := range []struct {
		n    int64
		want []byte
	}{
		{0, []byte{0x02, 0x01, 0x00}},
		{127, []byte{0x02, 0x01, 0x7F}},
		{128, []byte{0x02, 0x02, 0x00, 0x80}},
		{-1, []byte{0x02, 0x01, 0xFF}},
		{-128, []byte{0x02, 0x01, 0x80}},
		{-129, []byte{0x02, 0x02, 0xFF, 0x7F}},
		{300, []byte{0x02, 0x02, 0x01, 0x2C}},
	} {
		if got := berEncInt(c.n); !bytes.Equal(got, c.want) {
			t.Errorf("berEncInt(%d) = % X, muốn % X", c.n, got, c.want)
		}
		_, body, _, err := berRead(berEncInt(c.n))
		if err != nil {
			t.Fatalf("berRead(%d): %v", c.n, err)
		}
		if got := berDecInt(body, true); got != c.n {
			t.Errorf("mã hoá rồi giải mã %d ra %d", c.n, got)
		}
	}

	// OID: hai đoạn đầu gộp thành một byte (1.3 → 0x2B), đoạn lớn hơn 127 ghi làm nhiều byte.
	eo, err := berEncOID("1.3.6.1.2.1.43.10.2.1.4.1.1")
	if err != nil {
		t.Fatal(err)
	}
	if eo[2] != 0x2B {
		t.Errorf("byte đầu OID = 0x%02X, muốn 0x2B", eo[2])
	}
	_, body, _, err := berRead(eo)
	if err != nil {
		t.Fatal(err)
	}
	if got := berDecOID(body); got != "1.3.6.1.2.1.43.10.2.1.4.1.1" {
		t.Errorf("giải mã OID ra %q", got)
	}
	// Đoạn 2680 vượt 127 nên phải chiếm hai byte.
	eo, err = berEncOID("1.3.6.1.4.1.2680.1.2.7.3.1")
	if err != nil {
		t.Fatal(err)
	}
	_, body, _, _ = berRead(eo)
	if got := berDecOID(body); got != "1.3.6.1.4.1.2680.1.2.7.3.1" {
		t.Errorf("OID có đoạn lớn: giải mã ra %q", got)
	}
	if _, err := berEncOID("1"); err == nil {
		t.Error("OID một đoạn phải báo lỗi")
	}
	if _, err := berEncOID("1.3.x.1"); err == nil {
		t.Error("OID có chữ phải báo lỗi")
	}
}

// resp: dựng một gói GetResponse đúng như máy in trả về, để khỏi phải có máy in mới chạy được test.
func resp(reqID int64, st int64, vbs ...[]byte) []byte {
	var list []byte
	for _, v := range vbs {
		list = append(list, v...)
	}
	body := append(berEncInt(reqID), berEncInt(st)...)
	body = append(body, berEncInt(0)...)
	body = append(body, berTLV(berSeq, list)...)
	msg := append(berEncInt(1), berTLV(berStr, []byte("public"))...)
	msg = append(msg, berTLV(pduResp, body)...)
	return berTLV(berSeq, msg)
}

func vb(oid string, tag byte, val []byte) []byte {
	eo, err := berEncOID(oid)
	if err != nil {
		panic(err)
	}
	return berTLV(berSeq, append(eo, berTLV(tag, val)...))
}

func TestBoDemTrangVuot2Mu31KhongHoaSoAm(t *testing.T) {
	// Máy photo chạy vài năm là bộ đếm vượt 2^31. Counter32 KHÔNG dấu; đọc nhầm kiểu có dấu thì
	// 3.000.000.000 bản hoá ra -1.294.967.296, Console vẽ cột âm và "đã in trong kỳ" sai bét.
	const dem = 3000000000
	v, err := snmpParse(resp(7, 0,
		vb("1.3.6.1.2.1.43.10.2.1.4.1.1", berCnt32, []byte{0xB2, 0xD0, 0x5E, 0x00}),
	), 7)
	if err != nil {
		t.Fatal(err)
	}
	if len(v) != 1 {
		t.Fatalf("muốn 1 mục, có %d", len(v))
	}
	if v[0].Num != dem {
		t.Errorf("bộ đếm đọc ra %d, muốn %d", v[0].Num, dem)
	}
	if v[0].String() != "3000000000" {
		t.Errorf("String() ra %q", v[0].String())
	}
	// Integer bình thường thì vẫn phải đọc có dấu.
	v, err = snmpParse(resp(8, 0, vb("1.3.6.1.2.1.1.3.0", berInt, []byte{0xFF})), 8)
	if err != nil {
		t.Fatal(err)
	}
	if v[0].Num != -1 {
		t.Errorf("INTEGER -1 đọc ra %d", v[0].Num)
	}
}

func TestSNMPDocDuocModelVaBaoLoiDungCho(t *testing.T) {
	v, err := snmpParse(resp(3, 0,
		vb("1.3.6.1.2.1.1.1.0", berStr, []byte("RICOH MP 3555 1.05\x00")),
		vb("1.3.6.1.2.1.43.5.1.1.17.1", berStr, []byte("  E175M123456 ")),
		vb("1.3.6.1.2.1.43.11.1.1.9.1.1", berGauge, []byte{0x0C}),
	), 3)
	if err != nil {
		t.Fatal(err)
	}
	if v[0].Str != "RICOH MP 3555 1.05" {
		t.Errorf("model đọc ra %q — ký tự điều khiển ở đuôi phải bị cắt", v[0].Str)
	}
	if v[1].Str != "E175M123456" {
		t.Errorf("số sê-ri đọc ra %q", v[1].Str)
	}
	if v[2].Num != 12 {
		t.Errorf("mức mực đọc ra %d", v[2].Num)
	}

	// Máy đời cũ không có mục số sê-ri: phải phân biệt được với hỏi-không-tới.
	v, err = snmpParse(resp(4, 0, vb("1.3.6.1.2.1.43.5.1.1.17.1", berNoObj, nil)), 4)
	if err != nil {
		t.Fatal(err)
	}
	if !v[0].Thieu() {
		t.Error("noSuchObject phải tính là thiếu mục")
	}
	if v[0].String() != "" {
		t.Errorf("mục thiếu phải ra chuỗi rỗng, ra %q", v[0].String())
	}

	// Máy báo lỗi SNMP, và gói lạc (trả lời của lượt hỏi trước) — cả hai phải thành lỗi, không được
	// coi là "máy không có dữ liệu".
	if _, err := snmpParse(resp(5, 2, vb("1.3.6.1.2.1.1.1.0", berNull, nil)), 5); err == nil {
		t.Error("máy báo error-status khác 0 mà không thành lỗi")
	}
	if _, err := snmpParse(resp(6, 0, vb("1.3.6.1.2.1.1.1.0", berStr, []byte("x"))), 99); err == nil {
		t.Error("gói lạc request-id mà không thành lỗi")
	}
	if _, err := snmpParse([]byte{0x30, 0x05, 0x02}, 1); err == nil {
		t.Error("gói cụt mà không thành lỗi")
	}
}

// TestDoThuMayInThat: chạy tay khi có máy in thật, không nằm trong lượt test thường.
//
//	MAM_PRINTER_IP=172.20.20.31 go test -run TestDoThuMayInThat -v ./...
func TestDoThuMayInThat(t *testing.T) {
	ip := os.Getenv("MAM_PRINTER_IP")
	if ip == "" {
		t.Skip("đặt MAM_PRINTER_IP=<ip máy in> để dò thử máy thật")
	}
	com := os.Getenv("MAM_PRINTER_COMMUNITY")
	for _, c := range []struct{ ten, oid string }{
		{"Mô tả máy", "1.3.6.1.2.1.1.1.0"},
		{"Tên máy", "1.3.6.1.2.1.1.5.0"},
		{"Nơi đặt", "1.3.6.1.2.1.1.6.0"},
		{"Tên in trên máy", "1.3.6.1.2.1.43.5.1.1.16.1"},
		{"Thiết bị (hr)", "1.3.6.1.2.1.25.3.2.1.3.1"},
		{"Số sê-ri", "1.3.6.1.2.1.43.5.1.1.17.1"},
		{"Bộ đếm trang", "1.3.6.1.2.1.43.10.2.1.4.1.1"},
		{"Trạng thái in", "1.3.6.1.2.1.25.3.5.1.1.1"},
		{"Cờ lỗi", "1.3.6.1.2.1.25.3.5.1.2.1"},
	} {
		v, err := snmpGet(ip, com, []string{c.oid}, 3*time.Second)
		if err != nil {
			t.Errorf("%s (%s): %v", c.ten, c.oid, err)
			continue
		}
		t.Logf("%-14s %s = %q", c.ten, c.oid, v[0].String())
	}
	for _, c := range []struct{ ten, root string }{
		{"Bảng mực", "1.3.6.1.2.1.43.11.1.1.6"},
		{"Mực còn", "1.3.6.1.2.1.43.11.1.1.9"},
		{"Mực đầy", "1.3.6.1.2.1.43.11.1.1.8"},
		{"Đơn vị mực", "1.3.6.1.2.1.43.11.1.1.7"},
		{"Mọi bộ đếm", "1.3.6.1.2.1.43.10.2.1.4"},
		{"Khay giấy còn", "1.3.6.1.2.1.43.8.2.1.10"},
		{"Mức lỗi", "1.3.6.1.2.1.43.18.1.1.2"},
		{"Lỗi đang có", "1.3.6.1.2.1.43.18.1.1.8"},
	} {
		vs, err := snmpWalk(ip, com, c.root, 16, 3*time.Second)
		if err != nil {
			t.Errorf("%s (%s): %v", c.ten, c.root, err)
			continue
		}
		for _, v := range vs {
			t.Logf("%-14s %s = %q", c.ten, v.OID, v.String())
		}
	}

	// Rồi đọc bằng chính hàm MAM sẽ dùng, để biết nó rút ra đúng thứ hay không.
	p, err := readPrinter(ip, com, 4*time.Second)
	if err != nil {
		t.Fatalf("readPrinter: %v", err)
	}
	t.Logf("==> MODEL   %q", p.Model)
	t.Logf("==> TEN     %q   NOI DAT %q", p.Name, p.Where)
	t.Logf("==> SE-RI   %q   BO DEM %d   %s", p.Serial, p.Counter, p.Status)
	for _, s := range p.Supplies {
		t.Logf("==> MUC     %-28s %4d%%  %s", s.Name, s.Percent, s.Note)
	}
	for _, a := range p.Alerts {
		t.Logf("==> LOI     %s", a)
	}
	if len(p.Alerts) == 0 {
		t.Logf("==> LOI     (khong co)")
	}
}
