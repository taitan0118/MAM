package main

import (
	"os"
	"strings"
	"testing"
)

// 1.1.146: lượt tự dò của 1.1.145 nhận nhầm switch Huawei là máy in.

func TestLaMayInThat(t *testing.T) {
	for _, x := range []struct {
		ten string
		pr  *PrinterInfo
		muc bool
	}{
		{"switch Huawei: trả sysDescr, không có gì của máy in",
			&PrinterInfo{Model: "S12708\nHuawei Versatile Routing Platform Software", Counter: -1}, false},
		{"không đọc được model", &PrinterInfo{Model: "", Counter: 1000}, false},
		{"máy in nhãn SATO: có bộ đếm, không báo mực",
			&PrinterInfo{Model: "SATO CT4-LX TT 305dpi", Counter: 2622}, true},
		{"Ricoh: có cả bộ đếm lẫn mực",
			&PrinterInfo{Model: "RICOH MP 3555", Counter: 352025,
				Supplies: []PrinterSupply{{Name: "Toner", Percent: 40, ConBan: -1}}}, true},
		{"máy in mới tinh chưa in bản nào nhưng báo mực",
			&PrinterInfo{Model: "Brother HL-L2360D series", Counter: -1,
				Supplies: []PrinterSupply{{Name: "Toner", ConBan: 700}}}, true},
	} {
		if laMayInThat(x.pr) != x.muc {
			t.Errorf("%s: muốn %v", x.ten, x.muc)
		}
	}
}

func TestDonMayInGiaDo(t *testing.T) {
	s, err := NewServer(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	defer s.db.Close()
	sw := func(ip string) *PrinterInfo {
		return &PrinterInfo{Model: "S12708\nHuawei Versatile Routing Platform Software", Counter: -1}
	}
	s.st.Devices = []*NetDev{
		{ID: "a", Kind: "printer", IP: "172.20.40.254", Name: "Máy in & máy photo 172.20.40.254", Pr: sw("")},
		{ID: "b", Kind: "printer", IP: "172.20.42.254", Name: "Switch tầng 2", Pr: sw("")}, // người ta đặt tên: giữ
		{ID: "c", Kind: "printer", IP: "172.20.40.133", Name: "Máy in & máy photo 172.20.40.133",
			Pr: &PrinterInfo{Model: "RICOH MP 3555", Counter: 352025}},
		{ID: "d", Kind: "printer", IP: "172.20.40.9", Name: "Máy in & máy photo 172.20.40.9"}, // đang tắt, chưa đọc được: giữ
		{ID: "e", Kind: "camera", IP: "172.20.11.5", Name: "Máy in & máy photo 172.20.11.5", Pr: sw("")},
	}
	bo := s.donMayInGiaDo()
	if len(bo) != 1 || bo[0] != "172.20.40.254" {
		t.Fatalf("dọn sai: %v", bo)
	}
	con := map[string]bool{}
	for _, d := range s.st.Devices {
		con[d.ID] = true
	}
	for _, id := range []string{"b", "c", "d", "e"} {
		if !con[id] {
			t.Errorf("xoá nhầm thiết bị %q", id)
		}
	}
}

// Pr không lưu xuống đĩa (json:"-"): gọi dọn lúc khởi động thì Pr còn nil, không bắt được switch nào.
func TestDonMayInGiaDoChayTrongVongDo(t *testing.T) {
	m, _ := os.ReadFile("main.go")
	p, _ := os.ReadFile("prfind.go")
	if strings.Contains(string(m), "donMayInGiaDo()") {
		t.Fatal("main.go còn gọi donMayInGiaDo lúc khởi động: Pr còn nil nên không dọn được gì")
	}
	if !strings.Contains(string(p), "s.donMayInGiaDo()") {
		t.Fatal("prFindLoop phải gọi donMayInGiaDo sau lượt đọc máy in")
	}
}
