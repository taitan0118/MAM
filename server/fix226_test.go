package main

import (
	"os"
	"strings"
	"testing"
	"time"
)

// Máy in chỉ cho biết TỔNG số bản từ đầu đời, nên "đã in trong ngày" là hiệu hai mốc. Ba chuyện dễ sai:
// bộ đếm tụt (thay bo mạch) phải cho ra 0 chứ không âm, ngày máy tắt phải KHÔNG có mốc (khác ngày in 0
// bản), và hai lượt đo cùng ngày chỉ nới mốc cũ chứ không thêm mốc mới.
func TestMocBoDemTinhDungSoBanDaIn(t *testing.T) {
	s := &Server{st: State{}}
	hom := time.Date(2026, 12, 18, 9, 0, 0, 0, time.Local)

	if s.pcMark("p1", 1000, hom) != true {
		t.Fatal("mốc đầu tiên phải được ghi")
	}
	if s.pcMark("p1", 1000, hom.Add(time.Minute)) != false {
		t.Error("số đếm y hệt thì không có gì để lưu")
	}
	s.pcMark("p1", 1040, hom.Add(2*time.Hour))
	if ban, ngay := s.pcDaIn("p1", hom, hom.AddDate(0, 0, 1)); ban != 40 || ngay != 1 {
		t.Errorf("trong ngày: được %d bản / %d ngày, muốn 40 / 1", ban, ngay)
	}

	// Hôm sau in tiếp: mốc riêng của ngày đó, nối tiếp số cuối hôm trước (1040) nên khoảng giữa hai
	// lượt đo — máy tắt buổi tối, sáng in trước khi tới lượt đo — không bị mất.
	mai := hom.AddDate(0, 0, 1)
	s.pcMark("p1", 1050, mai)
	s.pcMark("p1", 1075, mai.Add(3*time.Hour))
	if ban, ngay := s.pcDaIn("p1", hom, mai.AddDate(0, 0, 1)); ban != 75 || ngay != 2 {
		t.Errorf("hai ngày: được %d bản / %d ngày, muốn 75 / 2", ban, ngay)
	}

	// Thay bo mạch: bộ đếm về 5. Không được ra số âm.
	kia := mai.AddDate(0, 0, 1)
	s.pcMark("p1", 1080, kia)
	s.pcMark("p1", 5, kia.Add(time.Hour))
	s.pcMark("p1", 12, kia.Add(2*time.Hour))
	ban, _ := s.pcDaIn("p1", kia, kia.AddDate(0, 0, 1))
	if ban < 0 {
		t.Errorf("bộ đếm tụt cho ra số âm: %d", ban)
	}
	// Mốc đầu của ngày đó nối từ 1075 lên 1080 (5 bản in trước lượt đo), rồi 7 bản sau khi đặt lại:
	// cả ngày 12 bản. Quan trọng là KHÔNG ra -1068.
	if ban != 12 {
		t.Errorf("sau khi đặt lại: được %d, muốn 12", ban)
	}

	// Ngày máy tắt: không mốc nào, và phải phân biệt được với ngày in 0 bản.
	nghi := kia.AddDate(0, 0, 1)
	if ban, ngay := s.pcDaIn("p1", nghi, nghi.AddDate(0, 0, 1)); ban != 0 || ngay != 0 {
		t.Errorf("ngày không đo được: %d bản / %d ngày, muốn 0 / 0", ban, ngay)
	}

	// Bộ đếm không đọc được (-1) thì đừng ghi gì.
	if s.pcMark("p2", -1, hom) || len(s.st.PCount["p2"]) != 0 {
		t.Error("bộ đếm -1 là chưa đọc được, không phải số đo")
	}
}

func TestConsoleCoTabMayIn(t *testing.T) {
	app, err := os.ReadFile("web/app.js")
	if err != nil {
		t.Fatal(err)
	}
	a := string(app)
	for _, can := range []string{"devAsk(d, prnNhom(list))", "prnChiTiet(p, list)", "devScan(prnNhom(list), true)", "async function devScan(grps, chiMayIn)", "dem(); // picks vừa đổi ngoài onchange", "VIEWS.printers", "searchBox('prnq'", "Tất cả các hãng", "route.view === 'printers') render(true)", "&gop=", "['printers', 'Máy in & máy photo']", "['printer', 'Máy in & máy photo']", "/api/printers", "/api/export/printers.xlsx"} {
		if !strings.Contains(a, can) {
			t.Errorf("app.js thiếu %q", can)
		}
	}
	// Máy in từng bị giấu khỏi kết quả quét mạng; giờ phải khai được thì mới theo dõi được.
	if strings.Contains(a, "f.kind === 'printer'") {
		t.Error("app.js vẫn còn giấu máy in trong kết quả quét mạng")
	}

	i18n, err := os.ReadFile("web/i18n.js")
	if err != nil {
		t.Fatal(err)
	}
	// Khóa dịch là câu tiếng Việt, và phải có ở CẢ hai khối EN và ZH, không thì đổi ngôn ngữ xong
	// vẫn hiện tiếng Việt.
	s := string(i18n)
	iZH := strings.Index(s, "\r\nvar ZH = {")
	if iZH < 0 {
		t.Fatal("i18n.js không có khối ZH")
	}
	en, zh := s[:iZH], s[iZH:]
	for _, k := range []string{"Máy in & máy photo", "Đã in trong kỳ", "Bộ đếm", "Mực", "Số bản đã in theo ngày", "chưa đọc được"} {
		q := "\r\n" + `"` + k + `":`
		if !strings.Contains(en, q) {
			t.Errorf("i18n.js khối EN thiếu khóa %q", k)
		}
		if !strings.Contains(zh, q) {
			t.Errorf("i18n.js khối ZH thiếu khóa %q", k)
		}
	}
}

// Khai máy in qua API phải được nhận. 1.1.130 lần build đầu quên "printer" trong devKinds nên
// mọi lệnh khai máy in đều bị trả về "Chọn loại thiết bị" — tab máy in vĩnh viễn trống mà không ai
// hiểu vì sao. Test đọc đúng cái bảng đó: thêm loại thiết bị mới thì nhớ cả bốn chỗ (devKinds,
// devPorts, DEVK bên app.js, devscan.go).
func TestKhaiMayInDuocNhan(t *testing.T) {
	for _, k := range []string{"printer", "camera", "switch", "other"} {
		if !devKinds[k] {
			t.Fatalf("devKinds thiếu %q nên API từ chối khai loại thiết bị này", k)
		}
	}
	if len(devPorts["printer"]) == 0 {
		t.Fatal("devPorts thiếu cổng cho máy in")
	}
}

// Biểu đồ gộp theo tuần/tháng/năm. dauKy phải cắt đúng mốc, nhất là tuần: Chủ nhật trong Go là 0 nên
// quy về thứ Hai dễ lệch một ngày.
func TestGopKyDungMoc(t *testing.T) {
	// 2026-12-19 là thứ Bảy; tuần của nó bắt đầu thứ Hai 2026-12-14.
	d := time.Date(2026, 12, 19, 15, 30, 0, 0, time.Local)
	cn := time.Date(2026, 12, 20, 1, 0, 0, 0, time.Local) // Chủ nhật, vẫn cùng tuần đó
	for _, c := range []struct {
		t    time.Time
		gop  string
		muon string
	}{
		{d, "ngay", "2026-12-19"},
		{d, "tuan", "2026-12-14"},
		{cn, "tuan", "2026-12-14"},
		{d, "thang", "2026-12-01"},
		{d, "nam", "2026-01-01"},
	} {
		if got := dauKy(c.t, c.gop).Format("2006-01-02"); got != c.muon {
			t.Errorf("dauKy(%s, %q) = %s, muốn %s", c.t.Format("2006-01-02"), c.gop, got, c.muon)
		}
	}
	if n := nhanKy(dauKy(d, "tuan"), "tuan"); n != "14/12–20/12" {
		t.Errorf("nhãn tuần = %q", n)
	}
}

// Số bản còn in được chỉ lấy từ mục máy báo bằng đơn vị "số bản" (Brother báo trống kiểu đó). Máy chỉ
// báo phần trăm thì KHÔNG được suy ra số bản — mỗi máy một định mức, suy ra là bịa số.
func TestChiLaySoBanKhiMayBaoBangSoBan(t *testing.T) {
	if supUnitBan != 7 {
		t.Fatalf("đơn vị số bản của RFC 3805 là 7, đang là %d", supUnitBan)
	}
	if supUnitPercent == supUnitBan {
		t.Fatal("hai đơn vị không được trùng")
	}
}

// Quét từ tab Máy in chỉ dò 3 cổng máy in thay vì 21 cổng. Nếu ai thêm cổng vào danh sách rút gọn này
// thì lượt quét chậm lại đúng bấy nhiêu lần — 512 dải là hơn 130 nghìn địa chỉ.
func TestQuetMayInChiDoCongMayIn(t *testing.T) {
	if len(scanPrinterPorts) != 3 {
		t.Fatalf("scanPrinterPorts phải đúng 3 cổng, đang có %d: %v", len(scanPrinterPorts), scanPrinterPorts)
	}
	for _, p := range scanPrinterPorts {
		if p != 9100 && p != 515 && p != 631 {
			t.Fatalf("cổng %d không phải cổng máy in", p)
		}
	}
	// chỉ mấy cổng đó mở thì phải đoán ra máy in, không được rơi vào loại khác
	k, _ := guessDevKind(scanPrinterPorts, false, false)
	if k != "printer" {
		t.Fatalf("đoán ra %q chứ không phải printer", k)
	}
}
