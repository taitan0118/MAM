package main

import (
	"os"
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
	// Ổ WDC thật của đại ca: khối hỏng trên mặt đĩa. KHÔNG dùng ổ chỉ có 187 nữa — từ 1.1.126, 187
	// đứng một mình chỉ là "Cần chú ý" vì nó đếm cả lỗi đường truyền (xem TestChamDiemHaiODungNhuMayThat).
	hw := map[string]interface{}{"cpu": "Test CPU", "ramGB": 7.9, "ramSticks": 2.0, "disks": []interface{}{
		map[string]interface{}{"model": "ST1000DM010", "smart": true, "pending": 14.0, "uncorrect": 2.0},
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
		t.Fatal("ổ có khối hỏng mà KHÔNG có cảnh báo nào — đúng lỗi của bản ≤ 1.1.124")
	}
	if mo.Sev != "crit" {
		t.Fatalf("ổ sắp chết phải là mức crit, nhận %q", mo.Sev)
	}
	if !strings.Contains(mo.Msg, "ST1000DM010") || !strings.Contains(mo.Msg, "khối chờ thay") {
		t.Fatalf("cảnh báo phải nói rõ ổ nào và vì sao, nhận %q", mo.Msg)
	}
	if db, _ := d["diskBad"].(string); !strings.Contains(db, "ST1000DM010") {
		t.Fatalf("thẻ máy thiếu diskBad nên Tổng quan vẫn xanh, nhận %q", db)
	}
}

// Viên đỏ "Sắp hỏng 100%" làm người đọc hiểu thành "hỏng 100%" (đại ca đọc nhầm hai lần ngày 05/12).
// % là healthPct — sức khỏe CÒN LẠI, chấm theo giá trị chuẩn hóa S.M.A.R.T; nhãn "Sắp hỏng" chấm theo
// SỐ KHỐI HỎNG THÔ. Hai thang đo khác nhau, không được dán cạnh nhau trong cùng một viên.
func TestNhanODaSapHongKhongKemPhanTram(t *testing.T) {
	b, err := os.ReadFile("web/app.js")
	if err != nil {
		t.Fatalf("không đọc được app.js: %v", err)
	}
	s := string(b)
	if !strings.Contains(s, "const diskNhan = d => t(d.health) + (d.healthPct != null && diskPill(d.health) !== 'crit'") {
		t.Fatal("thiếu diskNhan hoặc đã bỏ chốt !== 'crit' — ổ sắp hỏng sẽ hiện kèm % trở lại")
	}
	// Ghép thẳng % vào nhãn là đúng cái lỗi cũ; chỉ được đi qua diskNhan.
	for _, cu := range []string{"t(d.health) + (d.healthPct != null ?", "t(x.health) + (x.healthPct != null ?"} {
		if strings.Contains(s, cu) {
			t.Fatalf("còn chỗ ghép thẳng %% vào nhãn ổ: %s", cu)
		}
	}
	if n := strings.Count(s, "diskNhan("); n != 4 {
		t.Fatalf("phải có đúng 4 chỗ gọi diskNhan (2 bảng ổ + dòng ổ ở Kiểm kê + ổ máy chủ), đếm được %d", n)
	}
}

// Ổ NVMe không đọc được bảng S.M.A.R.T thô (WMI chỉ chạy với SATA/ATA) nên trước đây chỉ hiện trơ chữ
// "Healthy", trong khi Get-StorageReliabilityCounter vẫn cho wear. Có số thì phải hiện.
func TestPhanTramSucKhoeChoODocKhongRaSmart(t *testing.T) {
	ssd := map[string]interface{}{"type": "SSD", "wear": 0.0}
	if rateDisk(ssd) {
		t.Fatal("ổ không có smart mà rateDisk lại nhận là có")
	}
	if got := ssd["healthPct"]; got != 100.0 {
		t.Fatalf("SSD mòn 0%% phải ra sức khỏe 100%%, nhận %v", got)
	}
	nvme := map[string]interface{}{"type": "NVMe", "wear": 12.0}
	rateDisk(nvme)
	if got := nvme["healthPct"]; got != 88.0 {
		t.Fatalf("NVMe mòn 12%% phải ra 88%%, nhận %v", got)
	}
	// HDD luôn trả wear 0 vì không có khái niệm mòn — suy ra "100%" là trấn an sai.
	hdd := map[string]interface{}{"type": "HDD", "wear": 0.0}
	rateDisk(hdd)
	if got, co := hdd["healthPct"]; co {
		t.Fatalf("HDD không được suy %% sức khỏe từ wear, nhận %v", got)
	}
	// Ổ thiếu hẳn wear thì im, không đoán 100%.
	trong := map[string]interface{}{"type": "SSD"}
	rateDisk(trong)
	if got, co := trong["healthPct"]; co {
		t.Fatalf("ổ không có wear mà vẫn đoán %%: %v", got)
	}
	// Ổ có S.M.A.R.T thật: số của agent phải thắng, không bị wear đè.
	that := map[string]interface{}{"type": "SSD", "smart": true, "wear": 90.0, "healthPct": 78.0, "lifeLeft": 78.0}
	rateDisk(that)
	if got := that["healthPct"]; got != 78.0 {
		t.Fatalf("số sức khỏe thật của agent bị đè, nhận %v", got)
	}
	// Ổ máy chủ: PowerShell trả [double]$null = 0, nên "không đọc được bộ đếm" (thiếu quyền admin)
	// TUYỆT ĐỐI không được thành "mòn 0%, sức khỏe 100%".
	if v := sucKhoeTuWear("SSD", 0, false); v >= 0 {
		t.Fatalf("không đọc được wear mà vẫn suy ra %v%%", v)
	}
	if v := sucKhoeTuWear("SSD", 0, true); v != 100 {
		t.Fatalf("SSD mòn 0%% thật phải ra 100%%, nhận %v", v)
	}
}

// Hai ổ THẬT của máy VN10450, đối chiếu với Hard Disk Sentinel 6.20 (ảnh đại ca chụp 05/12/2026).
// Bản ≤ 1.1.125 chấm ngược hẳn: HDD lỗi dây bị gọi "Sắp hỏng", còn SSD 5,8 năm tuổi thì xanh "Tốt".
func TestChamDiemHaiODungNhuMayThat(t *testing.T) {
	// ST1000DM010: 2 lỗi 187 nhưng 103.154 lỗi CRC, không có khối hỏng nào.
	// HDS chấm "健康 100%, 无需操作" (khỏe, không cần làm gì) và bảo thay dây.
	hdd := map[string]interface{}{"smart": true, "model": "ST1000DM010-2EP102",
		"uncorrect": 2.0, "crcErr": 103154.0, "hours": 8135.0}
	rateDisk(hdd)
	if got := hdd["health"]; got != "Cần chú ý" {
		t.Fatalf("ổ lỗi DÂY bị chấm %q — đúng lỗi của bản ≤ 1.1.125, HDS chấm ổ này 100%% khỏe", got)
	}
	note, _ := hdd["note"].(string)
	if !strings.Contains(note, "thay dây SATA") {
		t.Fatalf("không nói ra việc cần làm (thay dây), chỉ ghi %q", note)
	}

	// KINGSTON SA400S37120G: tuổi thọ còn 78%, 50.936 giờ. Chưa chết, nhưng không còn là "Tốt".
	ssd := map[string]interface{}{"smart": true, "model": "KINGSTON SA400S37120G",
		"lifeLeft": 78.0, "hours": 50936.0}
	rateDisk(ssd)
	if got := ssd["health"]; got != "Tốt" {
		t.Fatalf("SSD còn 78%% tuổi thọ chưa đáng báo động, nhận %q", got)
	}
	if got := ssd["wear"]; got != 22.0 {
		t.Fatalf("mòn phải là 100-78=22%%, nhận %v", got)
	}

	// Không ổ nào trong hai ổ trên được phép sinh cảnh báo "ổ sắp hỏng".
	hw := map[string]interface{}{"disks": []interface{}{hdd, ssd}}
	if got := oSapHong(hw); got != "" {
		t.Fatalf("vẫn báo ổ sắp hỏng: %q", got)
	}
	// Nhưng PHẢI có cảnh báo lỗi dây — im lặng ở đây là bỏ lọt 103.154 lỗi.
	if got := oLoiCap(hw); !strings.Contains(got, "ST1000DM010") || !strings.Contains(got, "103154") {
		t.Fatalf("thiếu cảnh báo lỗi đường truyền, nhận %q", got)
	}
}

// Ranh giới giữa "Sắp hỏng" và "Cần chú ý": khối hỏng THẬT mới là sắp hỏng.
func TestTachMucOHong(t *testing.T) {
	// Ổ WDC trong ảnh đại ca: 14 khối chờ thay + 11 khối hỏng ngoại tuyến -> vẫn phải đỏ.
	wdc := map[string]interface{}{"smart": true, "model": "WDC WD10EZEX",
		"pending": 14.0, "offline": 11.0, "uncorrect": 3.0}
	rateDisk(wdc)
	if got := wdc["health"]; got != "Sắp hỏng" {
		t.Fatalf("ổ có khối hỏng thật phải là Sắp hỏng, nhận %q", got)
	}
	// 187 đi kèm khối hỏng thì vẫn ghi vào lý do, không được nuốt mất.
	if note, _ := wdc["note"].(string); !strings.Contains(note, "không sửa được") {
		t.Fatalf("mất lý do '3 lỗi không sửa được', note = %q", note)
	}
	// SSD cạn mực là chết hẳn, không cứu được như ổ quay.
	het := map[string]interface{}{"smart": true, "lifeLeft": 8.0}
	rateDisk(het)
	if got := het["health"]; got != "Sắp hỏng" {
		t.Fatalf("SSD còn 8%% tuổi thọ phải báo đỏ, nhận %q", got)
	}
	// Vài lỗi CRC lẻ là chuyện thường (cắm lại dây, mất điện) — dưới ngưỡng thì im.
	le := map[string]interface{}{"smart": true, "crcErr": 3.0}
	rateDisk(le)
	if got := le["health"]; got != "Tốt" {
		t.Fatalf("3 lỗi CRC lẻ không đáng nhắc, nhận %q", got)
	}
	if got := oLoiCap(map[string]interface{}{"disks": []interface{}{le}}); got != "" {
		t.Fatalf("3 lỗi CRC mà vẫn mở cảnh báo dây: %q", got)
	}
}
