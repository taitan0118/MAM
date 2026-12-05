package main

import (
	"strings"
	"testing"
)

// 1.1.125: MAM phải NÓI RA những thứ nó đã biết — ổ sắp hỏng, RAM bị rút bớt, lỗi bộ nhớ Windows ghi.
// Trước đó cả ba thứ này đều chỉ nằm im trong dữ liệu, không sinh cảnh báo, không lên Tổng quan.

func hwDia(health, model, note string) map[string]interface{} {
	return map[string]interface{}{"disks": []interface{}{
		map[string]interface{}{"model": model, "health": health, "note": note},
	}}
}

func TestOSapHong(t *testing.T) {
	if got := oSapHong(hwDia("Sắp hỏng", "ST1000DM010", "2 lỗi không sửa được")); got != "ST1000DM010 (2 lỗi không sửa được)" {
		t.Fatalf("ổ sắp hỏng phải kể tên kèm lý do, nhận %q", got)
	}
	// "Cần chú ý" cố ý KHÔNG tính: ổ mòn / đã thay khối hỏng là chuyện thường của ổ dùng lâu,
	// báo cả loại đó thì ngày nào cũng có dòng mới và đại ca sẽ bỏ qua hết.
	for _, h := range []string{"Cần chú ý", "Tốt", "Healthy", ""} {
		if got := oSapHong(hwDia(h, "KINGSTON", "tuổi thọ còn 78%")); got != "" {
			t.Fatalf("health=%q không được coi là sắp hỏng, nhận %q", h, got)
		}
	}
	if oSapHong(nil) != "" {
		t.Fatal("máy chưa gửi phần cứng thì phải im, không được đoán")
	}
	// ổ không có tên vẫn phải báo, không được bỏ qua
	if got := oSapHong(hwDia("Sắp hỏng", "  ", "1 khối chờ thay")); !strings.HasPrefix(got, "Ổ cứng") {
		t.Fatalf("ổ thiếu tên vẫn phải báo, nhận %q", got)
	}
}

func hwRam(gb, sticks float64) map[string]interface{} {
	return map[string]interface{}{"ramGB": gb, "ramSticks": sticks}
}

func TestRamKhac(t *testing.T) {
	if got := ramKhac(hwRam(7.9, 2), hwRam(3.9, 1)); got != "dung lượng 7.9 GB còn 3.9 GB, số thanh 2 còn 1" {
		t.Fatalf("rút một thanh RAM phải báo đủ hai vế, nhận %q", got)
	}
	if got := ramKhac(hwRam(7.9, 2), hwRam(15.8, 4)); !strings.Contains(got, "lên") {
		t.Fatalf("nâng RAM cũng phải ghi nhận, nhận %q", got)
	}
	if got := ramKhac(hwRam(7.9, 2), hwRam(7.9, 2)); got != "" {
		t.Fatalf("RAM y nguyên mà vẫn báo: %q", got)
	}
	// Chênh lẻ dưới ngưỡng không phải là đổi RAM — số đọc về có thể lệch chút.
	if got := ramKhac(hwRam(7.9, 2), hwRam(7.95, 2)); got != "" {
		t.Fatalf("lệch 0.05 GB không phải đổi RAM, nhận %q", got)
	}
	// Cái quan trọng nhất: agent đọc hụt một lượt (trả 0, hoặc thiếu hẳn trường) thì PHẢI IM.
	// Báo bừa "mất 4 GB RAM" là đại ca chạy đi kiểm máy không công, rồi hết tin cảnh báo.
	if got := ramKhac(hwRam(7.9, 2), hwRam(0, 0)); got != "" {
		t.Fatalf("agent đọc hụt (0) không được coi là mất RAM, nhận %q", got)
	}
	if got := ramKhac(hwRam(0, 0), hwRam(7.9, 2)); got != "" {
		t.Fatalf("lượt trước đọc hụt thì không có gì để so, nhận %q", got)
	}
	if got := ramKhac(nil, hwRam(7.9, 2)); got != "" {
		t.Fatalf("máy mới chưa có bản cũ thì phải im, nhận %q", got)
	}
	if got := ramKhac(hwRam(7.9, 2), map[string]interface{}{}); got != "" {
		t.Fatalf("thiếu hẳn trường ram thì phải im, nhận %q", got)
	}
}

func TestRamLoi(t *testing.T) {
	ev := func(src string, eid int, msg string) SysEvent {
		return SysEvent{Src: src, EID: eid, Msg: msg, Lvl: 2}
	}
	if got := ramLoi([]SysEvent{ev("Microsoft-Windows-MemoryDiagnostics-Results", 1201, "")}); got == "" {
		t.Fatal("Windows tự kiểm bộ nhớ ra lỗi mà không báo")
	}
	if got := ramLoi([]SysEvent{ev("Microsoft-Windows-WHEA-Logger", 47, "A corrected memory error occurred")}); got == "" {
		t.Fatal("WHEA báo lỗi memory mà không nhận")
	}
	// WHEA cũng có thể là CPU hay PCIe — không nhắc tới bộ nhớ thì KHÔNG được gắn nhãn lỗi RAM.
	if got := ramLoi([]SysEvent{ev("Microsoft-Windows-WHEA-Logger", 47, "A corrected PCI Express error occurred")}); got != "" {
		t.Fatalf("lỗi PCIe bị gắn nhãn lỗi RAM: %q", got)
	}
	// Màn hình xanh MEMORY_MANAGEMENT nghe rất giống lỗi RAM nhưng phần lớn là do driver.
	if got := ramLoi([]SysEvent{ev("Microsoft-Windows-WER-SystemErrorReporting", 1001, "0x0000001a MEMORY_MANAGEMENT")}); got != "" {
		t.Fatalf("bugcheck MEMORY_MANAGEMENT không được coi là lỗi RAM: %q", got)
	}
	// Chạy kiểm bộ nhớ không thấy lỗi (1101) thì im.
	if got := ramLoi([]SysEvent{ev("Microsoft-Windows-MemoryDiagnostics-Results", 1101, "")}); got != "" {
		t.Fatalf("kiểm bộ nhớ sạch mà vẫn báo: %q", got)
	}
	if ramLoi(nil) != "" {
		t.Fatal("không có sự kiện nào mà vẫn báo")
	}
}

// Đường đi thật: agent báo cáo kèm ổ sắp hỏng -> phải có cảnh báo "smart" đang mở, và thẻ máy ở
// Tổng quan phải có diskBad để tô đỏ KÈM LÝ DO (không lặp lại lỗi "đỏ mà không nói vì sao").
func TestCanhBaoOSapHongTuBaoCao(t *testing.T) {
	f := setup(t)
	hw := map[string]interface{}{"cpu": "Test CPU", "ramGB": 7.9, "ramSticks": 2.0, "disks": []interface{}{
		map[string]interface{}{"model": "ST1000DM010", "smart": true, "uncorrect": 2.0},
	}}
	code, _, _ := client(t, f.url).do("POST", "/api/agent/report", map[string]interface{}{
		"cpu": 5, "ram": 40, "uptime": 100, "hw": hw,
	}, map[string]string{"Authorization": "Bearer " + f.tok1})
	expect(t, code, 200, "report kèm ổ hỏng")

	f.s.mu.RLock()
	var mo *Alert
	for _, a := range f.s.st.Alerts {
		if a.Machine == f.m1 && a.Kind == "smart" && a.Status == "open" {
			mo = a
		}
	}
	d := f.s.machineSummary(f.s.machineByID(f.m1))
	f.s.mu.RUnlock()

	if mo == nil {
		t.Fatal("ổ 2 lỗi không sửa được mà KHÔNG có cảnh báo nào — đúng lỗi của bản ≤ 1.1.124")
	}
	if mo.Sev != "crit" {
		t.Fatalf("ổ sắp chết phải là mức crit, nhận %q", mo.Sev)
	}
	if !strings.Contains(mo.Msg, "ST1000DM010") || !strings.Contains(mo.Msg, "không sửa được") {
		t.Fatalf("cảnh báo phải nói rõ ổ nào và vì sao, nhận %q", mo.Msg)
	}
	if db, _ := d["diskBad"].(string); !strings.Contains(db, "ST1000DM010") {
		t.Fatalf("thẻ máy thiếu diskBad nên Tổng quan vẫn xanh, nhận %q", db)
	}
}
