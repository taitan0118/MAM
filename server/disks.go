package main

import (
	"encoding/json"
	"fmt"
	"strings"
)

// Chấm sức khỏe ổ cứng từ chỉ số S.M.A.R.T agent gửi lên.
// Windows chỉ báo Unhealthy khi ổ gần chết: SSD mòn 63% vẫn ra "Healthy", nên không dùng được một mình.
// Ổ không đọc được S.M.A.R.T (máy ảo, USB, RAID) thì giữ nguyên trạng thái Windows chứ không đoán.

const diskLifeWarn = 40 // SSD còn dưới ngần này phần trăm tuổi thọ là cần chú ý
const diskLifeDie = 10  // còn dưới ngần này thì SSD sắp hết mực thật, phải báo đỏ chứ không nhắc suông

// crcWarn: dưới ngần này lỗi đường truyền thì im. Máy nào cũng nhặt được vài lỗi CRC trong đời (cắm
// lại dây, mất điện giữa chừng); lỗi cáp THẬT thì đếm hàng trăm tới hàng trăm nghìn.
const crcWarn = 100

// Ổ hỏng nặng nhất cũng chỉ vài nghìn khối hỏng. Số tới hàng triệu là agent đọc lố bảng S.M.A.R.T
// của ổ đó (gặp thật: một ổ Seagate trả 4278255616 = 0xFF010000), bỏ qua chứ đừng báo hỏng oan.
const diskCountMax = 1e6

func num(m map[string]interface{}, k string) (float64, bool) {
	switch v := m[k].(type) {
	case float64:
		return v, true
	case int:
		return float64(v), true
	case int64:
		return float64(v), true
	}
	return 0, false
}

// rateDisk đặt lại health/note/wear của một ổ; trả về false nếu ổ không có S.M.A.R.T.
func rateDisk(d map[string]interface{}) bool {
	if ok, _ := d["smart"].(bool); !ok {
		phanTramTuWear(d)
		return false
	}
	var bad, warn []string
	if f, _ := d["predictFail"].(bool); f {
		bad = append(bad, "Windows báo ổ sắp hỏng")
	}
	// Khối hỏng THẬT trên mặt đĩa: 197 (chờ thay) và 198 (hỏng ngoại tuyến). Dữ liệu nằm ở đó là mất.
	for _, c := range []struct{ key, msg string }{
		{"pending", "%.0f khối chờ thay"},
		{"offline", "%.0f khối hỏng ngoại tuyến"},
	} {
		if v, ok := num(d, c.key); ok && v > 0 && v < diskCountMax {
			bad = append(bad, fmt.Sprintf(c.msg, v))
		}
	}
	// 187 KHÔNG cùng hạng với 197/198, dù tên nghe nặng hơn: nó đếm cả lỗi do ĐƯỜNG TRUYỀN. Máy VN10450
	// có 2 lỗi 187 kèm 103.154 lỗi CRC — Hard Disk Sentinel chấm ổ đó 100% khỏe và bảo thay dây, còn MAM
	// (bản ≤ 1.1.125) gọi là "Sắp hỏng". Nên: có khối hỏng thật thì 187 ghi thêm cho đủ lý do; đứng một
	// mình thì chỉ "Cần chú ý", để đại ca đi xem chứ đừng bắt thay ổ.
	if v, ok := num(d, "uncorrect"); ok && v > 0 && v < diskCountMax {
		s := fmt.Sprintf("%.0f lỗi không sửa được", v)
		if len(bad) > 0 {
			bad = append(bad, s)
		} else {
			warn = append(warn, s)
		}
	}
	if v, ok := num(d, "realloc"); ok && v > 0 && v < diskCountMax {
		warn = append(warn, fmt.Sprintf("%.0f khối hỏng đã thay", v))
	}
	// Lỗi đường truyền: sửa được bằng sợi dây SATA, nên nói thẳng ra phải làm gì.
	if v, ok := num(d, "crcErr"); ok && v >= crcWarn && v < diskCountMax {
		warn = append(warn, fmt.Sprintf("%.0f lỗi đường truyền, nên thay dây SATA", v))
	}
	if v, ok := num(d, "lifeLeft"); ok {
		d["wear"] = 100 - v // Windows để mòn 0%, lấy theo tuổi thọ còn lại của chính ổ
		switch {
		case v <= diskLifeDie:
			// SSD hết mực là chết hẳn, không cứu được như ổ đĩa quay. Phải đỏ chứ không nhắc suông.
			bad = append(bad, fmt.Sprintf("tuổi thọ SSD chỉ còn %.0f%%", v))
		case v <= diskLifeWarn:
			warn = append(warn, fmt.Sprintf("tuổi thọ còn %.0f%%", v))
		}
	}
	switch {
	case len(bad) > 0:
		d["health"], d["note"] = "Sắp hỏng", join(append(bad, warn...))
	case len(warn) > 0:
		d["health"], d["note"] = "Cần chú ý", join(warn)
	default:
		d["health"], d["note"] = "Tốt", ""
	}
	return true
}

// phanTramTuWear: ổ KHÔNG đọc được S.M.A.R.T thô thì vẫn hiện được % sức khỏe, miễn là SSD/NVMe.
//
// Bảng S.M.A.R.T mà agent đọc (MSStorageDriver_FailurePredictData) chỉ chạy với ổ SATA/ATA; ổ NVMe
// không trả gì nên trước đây chỉ hiện trơ chữ "Healthy" của Windows, không có con số nào — trong khi
// Get-StorageReliabilityCounter vẫn cho `wear` (NVMe bắt buộc có PercentageUsed). Có số mà không hiện
// là phí.
//
// CHỈ làm cho SSD/NVMe. HDD luôn trả wear = 0 vì không có khái niệm mòn: áp vào là mọi HDD không đọc
// được S.M.A.R.T đều hiện "100%", trấn an sai về đúng loại ổ hay chết nhất. Thà để trống.
func phanTramTuWear(d map[string]interface{}) {
	if _, co := d["healthPct"]; co {
		return // agent đã gửi số thật rồi thì đừng đè
	}
	w, ok := num(d, "wear")
	if v := sucKhoeTuWear(fmt.Sprint(d["type"]), w, ok); v >= 0 {
		d["healthPct"] = v
	}
}

// sucKhoeTuWear: % sức khỏe suy từ độ mòn; trả -1 khi không suy được. Dùng chung cho ổ của máy nhân
// viên (phanTramTuWear) và ổ của máy chủ (backup2.go) — một luật, đừng chấm lại ở chỗ thứ ba.
func sucKhoeTuWear(loai string, wear float64, coWear bool) float64 {
	u := strings.ToUpper(loai)
	if !coWear || wear < 0 || wear > 100 || (!strings.Contains(u, "SSD") && !strings.Contains(u, "NVME")) {
		return -1
	}
	return 100 - wear
}

// oLoiCap: ổ nào đang có nhiều lỗi đường truyền (S.M.A.R.T 199). Trả "" khi không ổ nào bị.
//
// Tách riêng khỏi oSapHong vì đây là chuyện KHÁC HẲN: ổ vẫn tốt, cái hỏng là sợi dây. Gộp vào cảnh báo
// "ổ sắp hỏng" thì đại ca đi mua ổ mới trong khi chỉ cần đổi sợi cáp 20 nghìn — mà vẫn chưa hết lỗi.
func oLoiCap(hw map[string]interface{}) string {
	if hw == nil {
		return ""
	}
	ds, _ := hw["disks"].([]interface{})
	var out []string
	for _, x := range ds {
		d, _ := x.(map[string]interface{})
		if d == nil {
			continue
		}
		v, ok := num(d, "crcErr")
		if !ok || v < crcWarn || v >= diskCountMax {
			continue
		}
		ten, _ := d["model"].(string)
		if strings.TrimSpace(ten) == "" {
			ten = "Ổ cứng"
		}
		out = append(out, fmt.Sprintf("%s (%.0f lần)", ten, v))
	}
	return join(out)
}

func join(xs []string) string {
	out := ""
	for i, x := range xs {
		if i > 0 {
			out += ", "
		}
		out += x
	}
	return out
}

// rateDisks chấm mọi ổ trong thông tin phần cứng agent gửi lên.
func rateDisks(hw map[string]interface{}) {
	ds, _ := hw["disks"].([]interface{})
	for _, x := range ds {
		if d, ok := x.(map[string]interface{}); ok {
			rateDisk(d)
		}
	}
}

// oSapHong: kể tên những ổ đã bị rateDisks chấm "Sắp hỏng", kèm lý do thật ("2 lỗi không sửa được").
// Trả "" khi không ổ nào sắp hỏng.
//
// Vì sao có hàm này: trước 1.1.125, MAM chấm ổ "Sắp hỏng" rồi VỨT ĐẤY — kết quả chỉ vẽ ra cái viên đỏ
// ở tab Ổ cứng của đúng máy đó, không sinh cảnh báo, không lên Tổng quan. Máy VN10450 có ổ 2 lỗi không
// sửa được mà thẻ máy vẫn xanh "Ổn". Giờ đây là định nghĩa DUY NHẤT của "máy có ổ sắp chết": dùng cho
// cả cảnh báo (checkMachine) lẫn thẻ máy (machineSummary). Cần chỗ thứ ba thì gọi hàm này, đừng chấm lại.
//
// Cố ý CHỈ lấy "Sắp hỏng", không lấy "Cần chú ý": "Cần chú ý" là ổ đã thay khối hỏng hoặc SSD mòn —
// chuyện bình thường của ổ dùng lâu, báo cả loại đó thì ngày nào cũng có dòng mới và đại ca sẽ bỏ qua hết.
func oSapHong(hw map[string]interface{}) string {
	if hw == nil {
		return ""
	}
	ds, _ := hw["disks"].([]interface{})
	var out []string
	for _, x := range ds {
		d, _ := x.(map[string]interface{})
		if d == nil {
			continue
		}
		if h, _ := d["health"].(string); h != "Sắp hỏng" {
			continue
		}
		ten, _ := d["model"].(string)
		if strings.TrimSpace(ten) == "" {
			ten = "Ổ cứng"
		}
		if note, _ := d["note"].(string); note != "" {
			ten += " (" + note + ")"
		}
		out = append(out, ten)
	}
	return join(out)
}

// rateDiskList chấm sức khỏe cho kết quả lệnh "Kiểm tra S.M.A.R.T ngay" (một mảng ổ dạng JSON),
// để bảng đọc trực tiếp nói đúng như bảng Ổ cứng vật lý. Dữ liệu lạ thì trả nguyên, không làm hỏng.
func rateDiskList(raw []byte) []byte {
	var ds []interface{}
	if json.Unmarshal(raw, &ds) != nil {
		return raw
	}
	for _, x := range ds {
		if d, ok := x.(map[string]interface{}); ok {
			rateDisk(d)
		}
	}
	out, err := json.Marshal(ds)
	if err != nil {
		return raw
	}
	return out
}
