package main

// Đọc một máy in mạng qua SNMP: model, số sê-ri, bộ đếm trang, mực, lỗi đang có.
//
// Mọi OID ở đây đã dò trên máy thật ngày 18/12/2026 — Brother HL-L2360D, Brother MFC-L2700DW,
// HP Color LaserJet Pro M252n, RICOH Aficio MP 4002, RICOH MP 3555 — chứ không chép từ tài liệu.
// Ba chỗ dưới đây đều là vì một trong mấy máy đó trả khác tài liệu, đừng "dọn" cho gọn:
//
//  1. Model lấy ở hrDeviceDescr. Chỗ hay được dùng (sysDescr) thì Brother trả tên CARD MẠNG
//     ("Brother NC-8700h"), HP trả một chuỗi lẫn số sê-ri với mã dịch vụ. Chỗ đúng chuẩn nhất
//     (prtGeneralPrinterName) thì Brother trả RỖNG.
//  2. Mực phải xem đơn vị rồi mới tính phần trăm. HP và Ricoh báo đơn vị 19 (phần trăm) nên chia ra
//     được; Brother báo đơn vị 13 (phần mười gram) kèm giá trị -3, nghĩa là "còn dùng được nhưng
//     không đo được". Chia bừa thì ra "-3%".
//  3. Bảng lỗi phải lọc theo mức. Brother để nguyên dòng "Sleep" ở mức 0 — máy đang ngủ, không phải
//     lỗi. Lấy cả bảng thì Console báo đỏ suốt ngày vì máy in đang ngủ.
//
// Bộ đếm là TỔNG số bản từ đầu đời máy. Tách bản in với bản photo, hay đen với màu, KHÔNG có trong
// chuẩn — nằm trong MIB riêng của từng hãng, mỗi hãng một kiểu.
// shortcut: chỉ bộ đếm tổng, nâng khi cần tách in/photo và chịu viết riêng cho từng hãng.

import (
	"errors"
	"fmt"
	"net/http"
	"sort"
	"strconv"
	"strings"
	"time"
)

const (
	oidModelHR  = "1.3.6.1.2.1.25.3.2.1.3.1"    // hrDeviceDescr — đúng cho cả 5 máy đã dò
	oidModelPrt = "1.3.6.1.2.1.43.5.1.1.16.1"   // prtGeneralPrinterName — Brother trả rỗng
	oidSysDescr = "1.3.6.1.2.1.1.1.0"           // dự phòng cuối: Brother trả tên card mạng
	oidSysName  = "1.3.6.1.2.1.1.5.0"           // tên đặt trên máy
	oidSysLoc   = "1.3.6.1.2.1.1.6.0"           // nơi đặt, người quản trị tự điền trên máy in
	oidSerial   = "1.3.6.1.2.1.43.5.1.1.17.1"   //
	oidCounter  = "1.3.6.1.2.1.43.10.2.1.4.1.1" // prtMarkerLifeCount: tổng số bản từ đầu đời
	oidStatus   = "1.3.6.1.2.1.25.3.5.1.1.1"    // hrPrinterStatus

	rootSupName  = "1.3.6.1.2.1.43.11.1.1.6" // tên vật tư
	rootSupUnit  = "1.3.6.1.2.1.43.11.1.1.7" // đơn vị đo
	rootSupMax   = "1.3.6.1.2.1.43.11.1.1.8" // mức đầy
	rootSupLevel = "1.3.6.1.2.1.43.11.1.1.9" // mức còn
	// Bộ đếm theo từng việc. Chuẩn SNMP chung chỉ có MỘT con số tổng, không nói bản nào là in, bản nào
	// là photo. Ricoh phơi ra một bảng riêng có TÊN bằng chữ nên đọc được chắc chắn; mấy hãng khác chỉ
	// có số không có tên, đoán bừa thì ra số sai, thà không hiện.
	// shortcut: xem cả năm thì đường chỉ còn 62 ngày cuối, cần thì gộp theo tuần.
	xuDiem = 62 // nhiều nhất bấy nhiêu ngày trên đường diễn biến nhỏ cạnh mỗi máy (đủ tháng này + tháng trước)

	rootRicohTen = "1.3.6.1.4.1.367.3.2.1.2.19.5.1.5" // tên bộ đếm, ví dụ "Counter:Copy:Total"
	rootRicohSo  = "1.3.6.1.4.1.367.3.2.1.2.19.5.1.9" // số của bộ đếm cùng hàng

	rootAlertSev = "1.3.6.1.2.1.43.18.1.1.2" // mức của lỗi
	rootAlertMsg = "1.3.6.1.2.1.43.18.1.1.8" // lời mô tả lỗi

	supUnitPercent = 19 // phần trăm; các số khác là gram, số bản, tờ…
	supUnitBan     = 7  // số bản còn in được: Brother báo trống kiểu này, ví dụ 11713/12000
	alertCrit      = 3  // nặng: máy dừng
	alertWarn      = 4  // cảnh báo: còn in được
)

// PrinterSupply: một hộp mực / trống / hộp mực thải.
type PrinterSupply struct {
	Name    string `json:"name"`
	Percent int    `json:"percent"` // -1 = máy không cho biết phần trăm
	Note    string `json:"note"`    // chữ thay cho số khi không có phần trăm
	// Số bản còn in được, chỉ khi máy báo đơn vị là số bản (Brother). -1 = máy không nói.
	// KHÔNG dùng 0 làm "không nói": trống hết sạch thì máy báo đúng 0 bản, lẫn hai thứ là máy hết trống
	// hiện ra như máy không đo được — đúng cái đại ca thấy ở mấy máy Brother 0/12000.
	ConBan int `json:"conBan"`
}

type PrinterInfo struct {
	Model    string          `json:"model"`
	Name     string          `json:"name"`            // tên đặt trên máy in
	Where    string          `json:"where,omitempty"` // nơi đặt, nếu người quản trị có điền
	Serial   string          `json:"serial,omitempty"`
	Counter  int64           `json:"counter"` // -1 = không đọc được
	Status   string          `json:"status"`
	Supplies []PrinterSupply `json:"supplies,omitempty"`
	Alerts   []string        `json:"alerts,omitempty"` // chỉ lỗi thật, đã bỏ "Sleep" và loại tương tự
	// Số bản chia theo việc: in qua mạng, photo, fax, và số lượt scan. Chỉ máy nào chịu nói mới có.
	Viec map[string]int64 `json:"viec,omitempty"`
	// Việc máy vừa làm ("photo", "in và scan"), suy ra từ bộ đếm nào vừa tăng, kèm lúc thấy. Đặt ở
	// devices.go chứ không phải lúc đọc SNMP. Có mốc thời gian vì một việc làm xong rồi thì nguội
	// dần — photo lúc 8 giờ sáng mà 5 giờ chiều vẫn ghi "vừa photo" là nói láo.
	Lam    string    `json:"lam,omitempty"`
	LamLuc time.Time `json:"-"`
}

// readPrinter: hỏi máy in một lượt. Lỗi trả về chỉ khi hỏi không tới được máy; máy thiếu mục nào thì
// mục đó để trống chứ không làm hỏng cả lượt đo — máy in đời cũ thiếu số sê-ri là chuyện thường.
func readPrinter(ip, community string, timeout time.Duration) (*PrinterInfo, error) {
	// Gộp mấy mục lẻ vào một lượt hỏi: một gói UDP thay vì tám.
	oids := []string{oidModelHR, oidModelPrt, oidSysDescr, oidSysName, oidSysLoc, oidSerial, oidCounter, oidStatus}
	vs, err := snmpGet(ip, community, oids, timeout)
	if err != nil {
		return nil, err
	}
	get := func(oid string) snmpVar {
		for _, v := range vs {
			if v.OID == oid {
				return v
			}
		}
		return snmpVar{}
	}

	p := &PrinterInfo{Counter: -1}
	for _, oid := range []string{oidModelHR, oidModelPrt, oidSysDescr} {
		if s := get(oid).Str; s != "" {
			// sysDescr của HP là "HP ETHERNET MULTI-ENVIRONMENT,SN:...,PID:HP Color LaserJet Pro M252n";
			// cắt ở dấu phẩy đầu cho khỏi hiện cả số sê-ri lẫn mã dịch vụ lên Console.
			if oid == oidSysDescr {
				s = strings.TrimSpace(strings.Split(s, ",")[0])
			}
			p.Model = s
			break
		}
	}
	p.Name = get(oidSysName).Str
	p.Where = get(oidSysLoc).Str
	p.Serial = get(oidSerial).Str
	if c := get(oidCounter); !c.Thieu() && c.Num > 0 {
		p.Counter = c.Num
	}
	p.Status = printerStatus(get(oidStatus).Num)

	p.Supplies = readSupplies(ip, community, timeout)
	p.Alerts = readAlerts(ip, community, timeout)
	p.Viec = readViec(ip, community, p.Model, timeout)
	return p, nil
}

func printerStatus(n int64) string {
	switch n {
	case 3:
		return "Đang rảnh"
	case 4:
		return "Đang in"
	case 5:
		return "Đang khởi động"
	case 1:
		return "Khác"
	}
	return "Không rõ"
}

// duoi: phần sau gốc của OID, dùng làm khoá ghép mấy bảng mực với nhau.
func duoi(oid, root string) string { return strings.TrimPrefix(oid, root+".") }

func readSupplies(ip, community string, timeout time.Duration) []PrinterSupply {
	tens, err := snmpWalk(ip, community, rootSupName, 24, timeout)
	if err != nil || len(tens) == 0 {
		return nil
	}
	num := func(root string) map[string]int64 {
		m := map[string]int64{}
		vs, err := snmpWalk(ip, community, root, 24, timeout)
		if err != nil {
			return m
		}
		for _, v := range vs {
			m[duoi(v.OID, root)] = v.Num
		}
		return m
	}
	units, maxs, levels := num(rootSupUnit), num(rootSupMax), num(rootSupLevel)

	var out []PrinterSupply
	for _, t := range tens {
		k := duoi(t.OID, rootSupName)
		s := PrinterSupply{Name: t.Str, Percent: -1, ConBan: -1}
		lv, mx := levels[k], maxs[k]
		switch {
		case lv >= 0 && mx > 0:
			s.Percent = int(lv * 100 / mx)
			if units[k] == supUnitBan {
				s.ConBan = int(lv)
			}
			if units[k] != supUnitPercent && mx != 100 {
				// Đơn vị là số bản hoặc gram: tỉ lệ vẫn đúng nhưng nói rõ nó đo bằng gì, kẻo người
				// xem tưởng máy đo mực thật trong khi nó đang đếm số bản còn lại của cái trống.
				s.Note = strconv.FormatInt(lv, 10) + "/" + strconv.FormatInt(mx, 10)
			}
		case lv == -3:
			s.Note = "Còn dùng được" // máy chỉ nói còn, không nói bao nhiêu
		case lv == 0:
			s.Percent = 0
		default:
			s.Note = "Máy không báo"
		}
		out = append(out, s)
	}
	return out
}

func readAlerts(ip, community string, timeout time.Duration) []string {
	sevs, err := snmpWalk(ip, community, rootAlertSev, 32, timeout)
	if err != nil || len(sevs) == 0 {
		return nil
	}
	msgs := map[string]string{}
	if vs, err := snmpWalk(ip, community, rootAlertMsg, 32, timeout); err == nil {
		for _, v := range vs {
			msgs[duoi(v.OID, rootAlertMsg)] = v.Str
		}
	}
	var out []string
	for _, s := range sevs {
		if s.Num != alertCrit && s.Num != alertWarn {
			continue // mức 0 và 1 là trạng thái chứ không phải lỗi: Brother để "Sleep" ở đó
		}
		m := strings.TrimSpace(msgs[duoi(s.OID, rootAlertSev)])
		// Ricoh gắn mã riêng vào đuôi: "Low: Toner {10006}". Mã đó không nói gì với người xem.
		if i := strings.LastIndex(m, "{"); i > 0 && strings.HasSuffix(m, "}") {
			m = strings.TrimSpace(m[:i])
		}
		if m == "" {
			continue
		}
		if s.Num == alertCrit {
			m = "Nặng: " + m
		}
		out = append(out, m)
	}
	return out
}

// ---------- mốc bộ đếm theo ngày ----------
//
// Máy in chỉ nói TỔNG số bản từ đầu đời, nên muốn biết "hôm nay in bao nhiêu" thì phải tự ghi mốc rồi
// trừ. Mỗi máy mỗi ngày một mốc [đầu ngày, số đếm lần đo đầu trong ngày, số đếm lần đo cuối]; đã in
// trong ngày = cuối − đầu.
//
// Ba chỗ cố ý, đừng gỡ:
//  1. NGÀY ĐẦU THEO DÕI LUÔN THIẾU SỐ. Mốc đầu là số đo được lần đầu, nên những bản in trước đó trong
//     ngày hôm ấy không tính. Thà thiếu còn hơn nhảy vọt cả trăm nghìn bản ở ngày đầu.
//  2. Máy TẮT thì không có mốc nào cho ngày đó — khác hẳn ngày có mốc mà hiệu bằng 0 (máy bật, không
//     ai in). Console phải phân biệt được, nên chỗ này không tự chèn số 0.
//  3. Bộ đếm TỤT là máy bị thay bo mạch hoặc đặt lại: mở mốc mới từ số nhỏ đó, không trừ ra số âm.
//     Giống hệt cách uptime.go xử uptime tụt về gần 0 khi máy khởi động lại.

const pcKeep = 2 * 366 * 24 * 3600 // giữ 2 năm

func dauNgay(t time.Time) int64 {
	y, m, d := t.Date()
	return time.Date(y, m, d, 0, 0, 0, 0, t.Location()).Unix()
}

// pcMark: ghi số đếm vừa đọc được. Gọi khi đang giữ s.mu. Trả true khi có gì đổi (cần lưu).
func (s *Server) pcMark(id string, dem int64, now time.Time) bool {
	if dem <= 0 {
		return false
	}
	if s.st.PCount == nil {
		s.st.PCount = map[string][][3]int64{}
	}
	ss := s.st.PCount[id]
	ngay := dauNgay(now)
	if n := len(ss); n > 0 && ss[n-1][0] == ngay {
		switch {
		case dem >= ss[n-1][2]:
			if dem == ss[n-1][2] {
				return false // không in thêm bản nào từ lượt đo trước
			}
			ss[n-1][2] = dem
		default:
			// Bộ đếm tụt: máy đã bị đặt lại. Chốt mốc cũ ở số cũ rồi mở mốc mới, không thì hiệu ra âm.
			ss = append(ss, [3]int64{ngay, dem, dem})
		}
	} else {
		// Mốc ngày mới phải nối tiếp số cuối của mốc trước, không phải bắt đầu lại từ số vừa đọc:
		// máy in tắt lúc về, sáng bật lên in một xấp rồi mới tới lượt đo — chỗ đó là bản in có thật.
		// Mở mốc mới bằng chính số vừa đọc thì cả xấp đó biến mất khỏi "đã in trong kỳ".
		dau := dem
		if n := len(ss); n > 0 && ss[n-1][2] <= dem {
			dau = ss[n-1][2]
		}
		ss = append(ss, [3]int64{ngay, dau, dem})
	}
	for len(ss) > 0 && ss[0][0] < now.Unix()-pcKeep {
		ss = ss[1:]
	}
	s.st.PCount[id] = ss
	return true
}

// pcDaIn: số bản đã in trong khoảng [from, to), và số ngày đo được. Gọi khi đang giữ s.mu.
func (s *Server) pcDaIn(id string, from, to time.Time) (ban int64, ngay int) {
	f, t := dauNgay(from), to.Unix()
	for _, m := range s.st.PCount[id] {
		if m[0] < f || m[0] >= t {
			continue
		}
		ban += m[2] - m[1]
		ngay++
	}
	return
}

// pcXu: số bản của từng NGÀY ĐO ĐƯỢC trong khoảng, nhiều nhất n ngày gần đây, để Console vẽ đường
// diễn biến nhỏ cạnh mỗi máy. Cố tình không chia đều khoảng thành n đoạn: máy mới theo dõi bốn ngày
// mà đang xem cả tháng thì phần lớn đoạn rỗng, đường vẽ ra thành một cái gai không nói lên gì.
// Ngày máy tắt không có mốc nên không có điểm — đúng ý, đừng chèn số 0 vào.
func (s *Server) pcXu(id string, from, to time.Time, n int) []int64 {
	// Bỏ hôm nay: ngày chưa hết mới in được một ít, để vào là đường nào cũng cắm xuống ở cuối —
	// máy đang tăng gấp năm lần vẫn vẽ ra như đang tụt.
	f, tt := dauNgay(from), to.Unix()
	if hn := dauNgay(time.Now()); tt > hn {
		tt = hn
	}
	var out []int64
	if n <= 0 {
		return out
	}
	// Ngày mà không máy in nào có mốc = server tắt. Ngày ngay trước bị cụt (đo được nửa buổi), ngày
	// ngay sau ôm luôn số của quãng tắt: cả hai đều nói sai, bỏ khỏi đường.
	co := map[int64]bool{}
	for _, ms := range s.st.PCount {
		for _, m := range ms {
			co[dauNgay(time.Unix(m[0], 0))] = true
		}
	}
	hn := dauNgay(time.Now())
	for _, m := range s.st.PCount[id] {
		if m[0] < f || m[0] >= tt {
			continue
		}
		ng := time.Unix(m[0], 0)
		sau, truoc := dauNgay(ng.AddDate(0, 0, 1)), dauNgay(ng.AddDate(0, 0, -1))
		if (sau < hn && !co[sau]) || !co[truoc] {
			continue
		}
		out = append(out, m[2]-m[1])
	}
	if len(out) > n {
		out = out[len(out)-n:]
	}
	return out
}

// pcTheoNgay: số bản in từng ngày trong khoảng, để Console vẽ cột. Ngày không đo được KHÔNG có mặt
// trong kết quả, Console nhờ đó phân biệt "máy tắt" với "bật mà không in".
// dauKy: mốc đầu kỳ chứa ngày t, theo cách gộp. Tuần tính từ thứ Hai.
func dauKy(t time.Time, gop string) time.Time {
	switch gop {
	case "tuan":
		lui := (int(t.Weekday()) + 6) % 7 // Chủ nhật là 0 nên phải xoay về thứ Hai
		return time.Date(t.Year(), t.Month(), t.Day()-lui, 0, 0, 0, 0, t.Location())
	case "thang":
		return time.Date(t.Year(), t.Month(), 1, 0, 0, 0, 0, t.Location())
	case "nam":
		return time.Date(t.Year(), 1, 1, 0, 0, 0, 0, t.Location())
	}
	return time.Date(t.Year(), t.Month(), t.Day(), 0, 0, 0, 0, t.Location())
}

// nhanKy: chữ hiện dưới mỗi cột. Ngày thì ghi ngày/tháng cho gọn, tuần ghi cả khoảng.
func nhanKy(t time.Time, gop string) string {
	switch gop {
	case "tuan":
		return t.Format("02/01") + "–" + t.AddDate(0, 0, 6).Format("02/01")
	case "thang":
		return t.Format("01/2006")
	case "nam":
		return t.Format("2006")
	}
	return t.Format("02/01")
}

// pcTheoKy: số bản đã in của các máy được chọn, gộp theo ngày, tuần, tháng hay năm. Một máy tắt cả
// ngày thì ngày đó không có mốc nên không có cột — đó là ý muốn, đừng chèn số 0 vào.
func (s *Server) pcTheoKy(ids []string, from, to time.Time, gop string) []map[string]interface{} {
	tong := map[int64]int64{}
	moc := map[int64]time.Time{}
	f, tt := dauNgay(from), to.Unix()
	for _, id := range ids {
		for _, m := range s.st.PCount[id] {
			if m[0] < f || m[0] >= tt {
				continue
			}
			k := dauKy(time.Unix(m[0], 0), gop)
			tong[k.Unix()] += m[2] - m[1]
			moc[k.Unix()] = k
		}
	}
	keys := make([]int64, 0, len(tong))
	for d := range tong {
		keys = append(keys, d)
	}
	sort.Slice(keys, func(i, j int) bool { return keys[i] < keys[j] })
	out := make([]map[string]interface{}, 0, len(keys))
	for _, d := range keys {
		out = append(out, map[string]interface{}{
			"ngay": moc[d].Format("2006-01-02"),
			"nhan": nhanKy(moc[d], gop),
			"ban":  tong[d],
		})
	}
	return out
}

// coNhom: thiết bị có thuộc bộ phận này không.
func coNhom(d *NetDev, nhom string) bool {
	for _, g := range nhomCua(d) {
		if g == nhom {
			return true
		}
	}
	return false
}

// printerView: một máy in cho Console. Gọi khi đang giữ s.mu.
func (s *Server) printerView(d *NetDev, from, to time.Time, xu bool) map[string]interface{} {
	v := s.devView(d)
	ban, ngay := s.pcDaIn(d.ID, from, to)
	v["kyBan"], v["kyNgay"] = ban, ngay
	// Chỉ trang xếp hạng mới cần đường diễn biến và số của kỳ trước; màn danh sách gọi suốt nên đừng
	// bắt nó tính thừa cho 37 máy mỗi lần.
	if xu {
		// Đường vẽ cả kỳ trước lẫn kỳ này, để nhìn đường là khớp với con số "so kỳ trước" bên cạnh.
		v["xu"] = s.pcXu(d.ID, from.Add(-to.Sub(from)), to, xuDiem)
		// Kỳ trước = khoảng dài y hệt nằm ngay trước, để so "tháng này với tháng trước" cho công bằng.
		truoc, _ := s.pcDaIn(d.ID, from.Add(-to.Sub(from)), from)
		v["banTruoc"] = truoc
	}
	hn := time.Now()
	hnBan, hnNgay := s.pcDaIn(d.ID, hn, hn.AddDate(0, 0, 1))
	v["homNayBan"], v["homNayDo"] = hnBan, hnNgay > 0
	v["community"] = d.Community
	if p := d.Pr; p != nil {
		v["model"], v["serial"], v["prStatus"] = p.Model, p.Serial, p.Status
		// Ảnh minh họa của model: chung cho mọi máy cùng model, 0 là chưa ai tải ảnh lên.
		if mid := prModelID(p.Model); mid != "" {
			v["mid"], v["mav"] = mid, avatarVer("p", mid)
		}
		v["prName"], v["prWhere"] = p.Name, p.Where
		// Số bản chia theo việc, và việc máy vừa làm. Máy nào không nói được thì không có hai khoá này
		// và Console tự ẩn phần đó đi.
		if len(p.Viec) > 0 {
			v["viec"] = p.Viec
		}
		if p.Lam != "" {
			v["lam"] = p.Lam
		}
		v["counter"] = p.Counter
		v["supplies"] = p.Supplies
		// Còn in được bao nhiêu bản: lấy mục cạn nhất trong các mục máy báo bằng số bản.
		con := -1
		for _, x := range p.Supplies {
			if x.ConBan >= 0 && (con < 0 || x.ConBan < con) {
				con = x.ConBan
			}
		}
		if con >= 0 {
			v["conBan"] = con
		} else if hop := s.st.PrMuc[prModelID(p.Model)]; hop > 0 {
			// Máy chỉ báo phần trăm (Ricoh, HP). Có người khai một hộp mực in được bao nhiêu bản thì
			// nhân ra — nhưng phải nói rõ đây là SỐ ƯỚC LƯỢNG, Console hiện kèm dấu ≈.
			pc := -1
			for _, x := range p.Supplies {
				if x.Percent >= 0 && laMuc(x.Name) && (pc < 0 || x.Percent < pc) {
					pc = x.Percent
				}
			}
			if pc >= 0 {
				v["conBan"] = int(hop * int64(pc) / 100)
				v["conUoc"] = true
			}
		}
		v["mucHop"] = s.st.PrMuc[prModelID(p.Model)]
		v["prAlerts"] = p.Alerts
	} else {
		// Chưa hỏi được SNMP: nói rõ là CHƯA ĐỌC ĐƯỢC chứ không phải bộ đếm bằng 0.
		v["counter"] = int64(-1)
		v["prLoi"] = d.PrLoi
		if mid := prModelID(d.Model); mid != "" {
			v["model"], v["mid"], v["mav"] = d.Model, mid, avatarVer("p", mid)
		}
	}
	return v
}

// GET /api/printers?from=YYYY-MM-DD&to=YYYY-MM-DD&ids=a,b
// Trả danh sách máy in kèm số bản đã in trong khoảng, và các cột theo ngày để vẽ biểu đồ.
// Gộp làm một lượt gọi vì Console vẽ bảng và biểu đồ cùng lúc.
func (s *Server) hPrinters(w http.ResponseWriter, r *http.Request, me *Account) {
	q := r.URL.Query()
	from, to, err := khoangNgay(r)
	if err != nil {
		jerr(w, 400, err.Error())
		return
	}
	gop := q.Get("gop")
	if gop != "tuan" && gop != "thang" && gop != "nam" {
		gop = "ngay"
	}
	// Biểu đồ tính theo bộ phận đang lọc. Danh sách máy vẫn trả đủ để Console dựng ô chọn bộ phận.
	nhom := strings.TrimSpace(q.Get("group"))
	hang := strings.TrimSpace(q.Get("hang"))
	xu := q.Get("xu") == "1" // trang xếp hạng xin thêm đường diễn biến và số kỳ trước
	chon := map[string]bool{}
	for _, id := range strings.Split(q.Get("ids"), ",") {
		if id = strings.TrimSpace(id); id != "" {
			chon[id] = true
		}
	}

	s.mu.RLock()
	defer s.mu.RUnlock()
	ds := []map[string]interface{}{}
	var ids []string
	for _, d := range s.st.Devices {
		if d.Kind != "printer" {
			continue
		}
		ds = append(ds, s.printerView(d, from, to, xu))
		if (len(chon) == 0 || chon[d.ID]) && (nhom == "" || coNhom(d, nhom)) && (hang == "" || hangMay(d) == hang) {
			ids = append(ids, d.ID)
		}
	}
	jok(w, map[string]interface{}{
		"list":   ds,
		"cot":    s.pcTheoKy(ids, from, to, gop),
		"from":   from.Format("2006-01-02"),
		"to":     to.AddDate(0, 0, -1).Format("2006-01-02"),
		"tuNgay": s.pcMocDau(),
	})
}

// pcMocDau: ngày sớm nhất có mốc bộ đếm. Console cần nó để nói thẳng "trước ngày này không có số"
// thay vì hiện 0 — xem một tháng trước lúc khai máy in mà thấy 0 thì ai cũng tưởng là lỗi.
func (s *Server) pcMocDau() string {
	var som int64
	for _, ms := range s.st.PCount {
		if len(ms) > 0 && (som == 0 || ms[0][0] < som) {
			som = ms[0][0]
		}
	}
	if som == 0 {
		return ""
	}
	return time.Unix(som, 0).Format("2006-01-02")
}

// hangMay: hãng của máy in — từ đầu tiên trong model, hệt cách Console gom ô chọn hãng. Hai nơi phải
// cắt giống nhau, không thì lọc ra số không khớp với cái người ta vừa chọn.
// laMuc: mục này có phải hộp mực không. Hộp mực hết là máy ngừng in; trống (drum), hộp thải
// (waste) và lô sấy (fuser) hết thì máy vẫn in tiếp một thời gian, lấy chúng ra ước lượng là sai.
func laMuc(ten string) bool {
	t := strings.ToLower(ten)
	if strings.Contains(t, "waste") {
		return false
	}
	return strings.Contains(t, "toner") || strings.Contains(t, "cartridge") || strings.Contains(t, "ink")
}

func hangMay(d *NetDev) string {
	if d.Pr == nil {
		return ""
	}
	if f := strings.Fields(d.Pr.Model); len(f) > 0 {
		return f[0]
	}
	return ""
}

// khoangNgay: đọc ?from=&to= (YYYY-MM-DD, giờ máy chủ, GỒM cả ngày cuối). Mặc định: từ đầu tháng tới nay.
func khoangNgay(r *http.Request) (time.Time, time.Time, error) {
	q := r.URL.Query()
	to := time.Now()
	from := dauThang(to)
	if v := q.Get("from"); v != "" {
		t, err := time.ParseInLocation("2006-01-02", v, time.Local)
		if err != nil {
			return to, to, errors.New("Ngày bắt đầu không hợp lệ")
		}
		from = t
	}
	if v := q.Get("to"); v != "" {
		t, err := time.ParseInLocation("2006-01-02", v, time.Local)
		if err != nil {
			return to, to, errors.New("Ngày kết thúc không hợp lệ")
		}
		to = t.AddDate(0, 0, 1)
	}
	if to.Before(from) {
		return to, to, errors.New("Ngày kết thúc trước ngày bắt đầu")
	}
	if to.Sub(from) > 400*24*time.Hour {
		return to, to, errors.New("Khoảng ngày dài quá 400 ngày")
	}
	return from, to, nil
}

func dauThang(t time.Time) time.Time {
	y, m, _ := t.Date()
	return time.Date(y, m, 1, 0, 0, 0, 0, t.Location())
}

// printerRows: bảng xuất Excel/CSV cho khoảng ngày. Gọi khi đang giữ s.mu.
func (s *Server) printerRows(me *Account, group string, from, to time.Time) [][]string {
	inG := s.groupPred(me, group)
	rows := [][]string{{"Máy in", "Model", "Số sê-ri", "Địa chỉ IP", "Nhóm", "Bộ đếm tổng", "Đã in trong kỳ", "Số ngày đo được", "Mực", "Lỗi đang có", "Tình trạng"}}
	for _, d := range s.st.Devices {
		if d.Kind != "printer" || !nhomHop(inG, nhomCua(d)) {
			continue
		}
		ban, ngay := s.pcDaIn(d.ID, from, to)
		model, serial, dem, muc, loi, tt := "", "", "chưa đọc được", "", "", "Chưa kiểm"
		if p := d.Pr; p != nil {
			model, serial = p.Model, p.Serial
			if p.Counter >= 0 {
				dem = itoa64(p.Counter)
			}
			var ms []string
			for _, su := range p.Supplies {
				if su.Percent >= 0 {
					ms = append(ms, fmt.Sprintf("%s %d%%", su.Name, su.Percent))
				} else {
					ms = append(ms, su.Name+" "+su.Note)
				}
			}
			muc, loi, tt = strings.Join(ms, "; "), strings.Join(p.Alerts, "; "), p.Status
		} else if !d.Checked.IsZero() {
			tt = "Không hỏi tới được"
			loi = d.PrLoi
		}
		rows = append(rows, []string{d.Name, model, serial, d.IP, strings.Join(nhomCua(d), ", "),
			dem, itoa64(ban), itoa(ngay), muc, loi, tt})
	}
	return rows
}

// nhomHop: thiết bị thuộc nhiều nhóm, chỉ cần MỘT nhóm nằm trong phạm vi tài khoản là thấy được.
// Thiết bị chưa phân nhóm thì hỏi inG với chuỗi rỗng, đúng như chỗ khác trong MAM.
func nhomHop(inG func(string) bool, gs []string) bool {
	if len(gs) == 0 {
		return inG("")
	}
	for _, g := range gs {
		if inG(g) {
			return true
		}
	}
	return false
}
