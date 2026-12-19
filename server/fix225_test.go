package main

// Kiểm printer.go bằng MÁY IN GIẢ: dựng một máy nghe SNMP thật trên cổng tạm rồi trả đúng những gì
// năm máy in thật đã trả hôm 18/12/2026. Nhờ vậy test chạy được ở mọi nơi mà vẫn bắt được đúng ba chỗ
// mỗi hãng một kiểu: model nằm ở đâu, mực có phần trăm hay không, dòng nào mới là lỗi thật.

import (
	"net"
	"sort"
	"strings"
	"testing"
	"time"
)

type gtri struct {
	tag byte
	s   string
	n   int64
}

// mayInGia: nghe UDP, trả lời Get và GetNext từ một bảng OID có sẵn.
type mayInGia struct {
	bang map[string]gtri
	ds   []string // OID đã sắp theo thứ tự số, cho GetNext
	pc   net.PacketConn
}

func soSanhOID(a, b string) int {
	as, bs := strings.Split(a, "."), strings.Split(b, ".")
	for i := 0; i < len(as) && i < len(bs); i++ {
		x, y := atoiOID(as[i]), atoiOID(bs[i])
		if x != y {
			if x < y {
				return -1
			}
			return 1
		}
	}
	return len(as) - len(bs)
}

func atoiOID(s string) int {
	n := 0
	for _, c := range s {
		n = n*10 + int(c-'0')
	}
	return n
}

func moMayInGia(t *testing.T, bang map[string]gtri) *mayInGia {
	t.Helper()
	pc, err := net.ListenPacket("udp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	m := &mayInGia{bang: bang, pc: pc}
	for o := range bang {
		m.ds = append(m.ds, o)
	}
	sort.Slice(m.ds, func(i, j int) bool { return soSanhOID(m.ds[i], m.ds[j]) < 0 })

	cu := snmpPort
	_, port, _ := net.SplitHostPort(pc.LocalAddr().String())
	snmpPort = port
	t.Cleanup(func() { snmpPort = cu; pc.Close() })

	go m.chay()
	return m
}

func (m *mayInGia) chay() {
	buf := make([]byte, 8192)
	for {
		n, addr, err := m.pc.ReadFrom(buf)
		if err != nil {
			return
		}
		resp, err := m.traLoi(buf[:n])
		if err != nil {
			continue
		}
		m.pc.WriteTo(resp, addr)
	}
}

// traLoi: đọc gói hỏi, lấy request-id và danh sách OID, rồi dựng GetResponse.
func (m *mayInGia) traLoi(req []byte) ([]byte, error) {
	_, body, _, err := berRead(req)
	if err != nil {
		return nil, err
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
	_, idB, r2, err := berRead(pdu)
	if err != nil {
		return nil, err
	}
	reqID := berDecInt(idB, true)
	_, _, r2, _ = berRead(r2) // error-status
	_, _, r2, _ = berRead(r2) // error-index
	_, vbs, _, err := berRead(r2)
	if err != nil {
		return nil, err
	}

	var out [][]byte
	for len(vbs) > 0 {
		var one []byte
		if _, one, vbs, err = berRead(vbs); err != nil {
			return nil, err
		}
		_, oidB, _, err := berRead(one)
		if err != nil {
			return nil, err
		}
		hoi := berDecOID(oidB)
		oid := hoi
		if tag == pduGetNext {
			oid = ""
			for _, o := range m.ds {
				if soSanhOID(o, hoi) > 0 {
					oid = o
					break
				}
			}
			if oid == "" {
				out = append(out, vb(hoi, berEndMIB, nil))
				continue
			}
		}
		g, co := m.bang[oid]
		if !co {
			out = append(out, vb(oid, berNoObj, nil))
			continue
		}
		if g.tag == berStr {
			out = append(out, vb(oid, berStr, []byte(g.s)))
		} else {
			out = append(out, vb(oid, g.tag, berEncInt(g.n)[2:]))
		}
	}
	return resp(reqID, 0, out...), nil
}

// Ba bảng dưới chép đúng số liệu máy thật đã trả.
func bangBrother() map[string]gtri {
	return map[string]gtri{
		oidModelHR:  {berStr, "Brother HL-L2360D series", 0},
		oidModelPrt: {berStr, "", 0}, // Brother trả RỖNG ở chỗ đúng chuẩn nhất
		oidSysDescr: {berStr, "Brother NC-8700h, Firmware Ver.S  ,MID 84U-F75", 0},
		oidSysName:  {berStr, "BRN3C2AF47D64F2", 0},
		oidSysLoc:   {berStr, "", 0},
		oidSerial:   {berStr, "E73796M8N667907", 0},
		oidCounter:  {berCnt32, "", 151289},
		oidStatus:   {berInt, "", 3},

		rootSupName + ".1.1":  {berStr, "Black Toner Cartridge", 0},
		rootSupName + ".1.2":  {berStr, "Drum Unit", 0},
		rootSupUnit + ".1.1":  {berInt, "", 13}, // phần mười gram
		rootSupUnit + ".1.2":  {berInt, "", 7},  // số bản
		rootSupMax + ".1.1":   {berInt, "", -2}, // không biết
		rootSupMax + ".1.2":   {berInt, "", 12000},
		rootSupLevel + ".1.1": {berInt, "", -3}, // còn dùng được, không đo được
		rootSupLevel + ".1.2": {berInt, "", 2380},
		rootAlertSev + ".1.1": {berInt, "", 0}, // KHÔNG phải lỗi
		rootAlertMsg + ".1.1": {berStr, "Sleep", 0},
	}
}

func bangHP() map[string]gtri {
	b := map[string]gtri{
		oidModelHR:  {berStr, "HP Color LaserJet Pro M252n", 0},
		oidModelPrt: {berStr, "HP Color LaserJet Pro M252n", 0},
		oidSysDescr: {berStr, "HP ETHERNET MULTI-ENVIRONMENT,SN:VNC3J00778,FN:2L30666,PID:HP Color LaserJet Pro M252n", 0},
		oidSysName:  {berStr, "NPI130376", 0},
		oidSysLoc:   {berStr, "", 0},
		oidSerial:   {berStr, "VNC3J00778", 0},
		oidCounter:  {berCnt32, "", 9441},
		oidStatus:   {berInt, "", 3},
	}
	ten := []string{"Black Cartridge HP CF400A", "Cyan Cartridge HP CF401A", "Magenta Cartridge HP CF403A", "Yellow Cartridge HP CF402A"}
	con := []int64{49, 88, 15, 93}
	for i := range ten {
		k := ".1." + string(rune('1'+i))
		b[rootSupName+k] = gtri{berStr, ten[i], 0}
		b[rootSupUnit+k] = gtri{berInt, "", 19} // phần trăm
		b[rootSupMax+k] = gtri{berInt, "", 100}
		b[rootSupLevel+k] = gtri{berInt, "", con[i]}
	}
	return b
}

func bangRicoh() map[string]gtri {
	return map[string]gtri{
		oidModelHR:  {berStr, "RICOH Aficio MP 4002", 0},
		oidModelPrt: {berStr, "Aficio MP 4002", 0},
		oidSysDescr: {berStr, "RICOH Aficio MP 4002 2.19 / RICOH Network Printer C model", 0},
		oidSysName:  {berStr, "Aficio MP 4002", 0},
		oidSysLoc:   {berStr, "IT", 0},
		oidSerial:   {berStr, "W523L800311", 0},
		oidCounter:  {berCnt32, "", 1165479},
		oidStatus:   {berInt, "", 3},

		rootSupName + ".1.1":  {berStr, "Toner", 0},
		rootSupName + ".1.2":  {berStr, "Waste Toner", 0},
		rootSupUnit + ".1.1":  {berInt, "", 19},
		rootSupUnit + ".1.2":  {berInt, "", 19},
		rootSupMax + ".1.1":   {berInt, "", 100},
		rootSupMax + ".1.2":   {berInt, "", 100},
		rootSupLevel + ".1.1": {berInt, "", 10},
		rootSupLevel + ".1.2": {berInt, "", 100},
		rootAlertSev + ".1.3": {berInt, "", 4}, // cảnh báo thật
		rootAlertMsg + ".1.3": {berStr, "Low: Toner {10006}", 0},
		rootAlertSev + ".1.4": {berInt, "", 3}, // nặng
		rootAlertMsg + ".1.4": {berStr, "Jam: Tray 2 {10015}", 0},
	}
}

func TestDocMayInBrotherKhongCoPhanTramMuc(t *testing.T) {
	moMayInGia(t, bangBrother())
	p, err := readPrinter("127.0.0.1", "public", 2*time.Second)
	if err != nil {
		t.Fatal(err)
	}
	// Model phải là tên MÁY IN, không phải tên card mạng "Brother NC-8700h".
	if p.Model != "Brother HL-L2360D series" {
		t.Errorf("model = %q, muốn tên máy in chứ không phải tên card mạng", p.Model)
	}
	if p.Serial != "E73796M8N667907" || p.Counter != 151289 {
		t.Errorf("sê-ri/bộ đếm = %q/%d", p.Serial, p.Counter)
	}
	if len(p.Supplies) != 2 {
		t.Fatalf("muốn 2 vật tư, có %d: %+v", len(p.Supplies), p.Supplies)
	}
	// Mực -3 với mức đầy -2: tuyệt đối không được ra "-3%".
	if p.Supplies[0].Percent != -1 || p.Supplies[0].Note != "Còn dùng được" {
		t.Errorf("mực Brother = %+v, muốn không có phần trăm và ghi chữ", p.Supplies[0])
	}
	// Trống đo bằng số bản: có tỉ lệ nhưng phải nói rõ đơn vị.
	if p.Supplies[1].Percent != 19 || p.Supplies[1].Note != "2380/12000" {
		t.Errorf("trống = %+v, muốn 19%% kèm 2380/12000", p.Supplies[1])
	}
	// "Sleep" ở mức 0 KHÔNG phải lỗi.
	if len(p.Alerts) != 0 {
		t.Errorf("máy đang ngủ mà báo lỗi: %v", p.Alerts)
	}
}

func TestDocMayInHPBonHopMucMauCoPhanTram(t *testing.T) {
	moMayInGia(t, bangHP())
	p, err := readPrinter("127.0.0.1", "", 2*time.Second)
	if err != nil {
		t.Fatal(err)
	}
	if p.Model != "HP Color LaserJet Pro M252n" {
		t.Errorf("model = %q", p.Model)
	}
	if len(p.Supplies) != 4 {
		t.Fatalf("muốn 4 hộp mực, có %d", len(p.Supplies))
	}
	for i, muon := range []int{49, 88, 15, 93} {
		if p.Supplies[i].Percent != muon {
			t.Errorf("hộp %d: %d%%, muốn %d%%", i+1, p.Supplies[i].Percent, muon)
		}
		// Đơn vị đã là phần trăm thì đừng thêm "49/100" làm rối.
		if p.Supplies[i].Note != "" {
			t.Errorf("hộp %d thừa ghi chú %q", i+1, p.Supplies[i].Note)
		}
	}
}

func TestDocMayInRicohLocDuocLoiThat(t *testing.T) {
	moMayInGia(t, bangRicoh())
	p, err := readPrinter("127.0.0.1", "public", 2*time.Second)
	if err != nil {
		t.Fatal(err)
	}
	if p.Model != "RICOH Aficio MP 4002" || p.Counter != 1165479 {
		t.Errorf("model/bộ đếm = %q/%d", p.Model, p.Counter)
	}
	if p.Where != "IT" {
		t.Errorf("nơi đặt = %q", p.Where)
	}
	if p.Supplies[0].Percent != 10 {
		t.Errorf("toner = %d%%, muốn 10%%", p.Supplies[0].Percent)
	}
	if len(p.Alerts) != 2 {
		t.Fatalf("muốn 2 lỗi, có %d: %v", len(p.Alerts), p.Alerts)
	}
	// Mã trong ngoặc nhọn của Ricoh không nói gì với người xem, phải cắt.
	if p.Alerts[0] != "Low: Toner" {
		t.Errorf("lỗi 1 = %q, muốn đã cắt mã {10006}", p.Alerts[0])
	}
	if p.Alerts[1] != "Nặng: Jam: Tray 2" {
		t.Errorf("lỗi 2 = %q, muốn có chữ Nặng", p.Alerts[1])
	}
}

func TestDocMayInHoiKhongToiThiBaoLoi(t *testing.T) {
	// Cổng không ai nghe: phải ra lỗi, không được trả về máy in rỗng coi như đo xong.
	cu := snmpPort
	snmpPort = "1"
	defer func() { snmpPort = cu }()
	if _, err := readPrinter("127.0.0.1", "public", 300*time.Millisecond); err == nil {
		t.Error("hỏi không tới máy mà không báo lỗi")
	}
}
