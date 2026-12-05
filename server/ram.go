package main

import (
	"fmt"
	"strings"
)

// Theo dõi RAM: dung lượng/số thanh bị đổi, và lỗi bộ nhớ Windows ghi trong Event Log.
//
// KHÔNG có phần "RAM nóng" — MAM không đo được nhiệt độ RAM. Thứ agent đọc được
// (MSAcpi_ThermalZoneTemperature) là vùng nhiệt BIOS khai báo cho bo mạch, không phải cảm biến trên
// thanh RAM. Đọc nhiệt từng thanh phải qua SPD/SMBus bằng driver nhân (kiểu LibreHardwareMonitor) —
// chưa làm. Đừng ai lấy nhiệt bo mạch rồi gắn nhãn "RAM nóng": đó là vu oan, đúng bài học 1.1.105.

const ramLech = 0.2 // GB: chênh dưới mức này coi như cùng một cấu hình (số đọc về có thể lẻ 7.9 / 7.90)

func ramSo(hw map[string]interface{}, key string) (float64, bool) {
	if hw == nil {
		return 0, false
	}
	v, ok := hw[key].(float64)
	if !ok || v <= 0 { // 0 = agent đọc hụt lượt đó (PowerShell hết RAM, máy ảo), không phải "mất RAM"
		return 0, false
	}
	return v, true
}

// ramKhac: so RAM giữa bản phần cứng CŨ và MỚI, trả câu mô tả nếu đổi, "" nếu không.
//
// Chỉ kết luận khi CẢ HAI bên đều có số thật. Agent đọc hụt một lượt mà vội báo "mất 4 GB RAM" thì
// sáng ra đại ca chạy đi kiểm máy không công — và lần sau sẽ không tin cảnh báo nào nữa.
func ramKhac(cu, moi map[string]interface{}) string {
	var ra []string
	if a, ok1 := ramSo(cu, "ramGB"); ok1 {
		if b, ok2 := ramSo(moi, "ramGB"); ok2 && (a-b > ramLech || b-a > ramLech) {
			ra = append(ra, fmt.Sprintf("dung lượng %.1f GB còn %.1f GB", a, b))
			if b > a {
				ra[len(ra)-1] = fmt.Sprintf("dung lượng %.1f GB lên %.1f GB", a, b)
			}
		}
	}
	if a, ok1 := ramSo(cu, "ramSticks"); ok1 {
		if b, ok2 := ramSo(moi, "ramSticks"); ok2 && a != b {
			ra = append(ra, fmt.Sprintf("số thanh %.0f còn %.0f", a, b))
			if b > a {
				ra[len(ra)-1] = fmt.Sprintf("số thanh %.0f lên %.0f", a, b)
			}
		}
	}
	return join(ra)
}

// ramLoi: dò lỗi bộ nhớ trong đợt sự kiện Windows agent vừa gửi lên. Trả câu mô tả, "" nếu không có.
//
// Chỉ nhận hai nguồn, cố ý hẹp:
//   - MemoryDiagnostics-Results 1201: Windows đã TỰ CHẠY kiểm tra bộ nhớ và thấy lỗi phần cứng. Chắc chắn RAM.
//   - WHEA-Logger 18/19/47 mà nội dung có nhắc tới bộ nhớ: lỗi phần cứng cấp máy.
//
// KHÔNG nhận màn hình xanh 0x1A/0x4E/0x50 (MEMORY_MANAGEMENT) dù tên nghe rất giống: phần lớn mấy
// mã đó là do driver hỏng chứ không phải thanh RAM, báo vào là vu oan hàng loạt.
// WHEA 18/19/47 cũng có thể là CPU hay PCIe, nên bắt buộc phải có chữ bộ nhớ trong nội dung mới tính.
func ramLoi(evs []SysEvent) string {
	for _, e := range evs {
		src := strings.ToLower(e.Src)
		if strings.Contains(src, "memorydiagnostics") && e.EID == 1201 {
			return "Windows kiểm tra bộ nhớ và phát hiện lỗi phần cứng"
		}
		if strings.Contains(src, "whea-logger") && (e.EID == 18 || e.EID == 19 || e.EID == 47) {
			low := strings.ToLower(e.Msg)
			for _, k := range []string{"memory", "bộ nhớ", "dimm", "内存"} {
				if strings.Contains(low, k) {
					return "Windows ghi nhận lỗi phần cứng bộ nhớ (WHEA " + itoa(e.EID) + "): " + cut(e.Msg, 200)
				}
			}
		}
	}
	return ""
}
