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
		return false
	}
	var bad, warn []string
	if f, _ := d["predictFail"].(bool); f {
		bad = append(bad, "Windows báo ổ sắp hỏng")
	}
	for _, c := range []struct{ key, msg string }{
		{"pending", "%.0f khối chờ thay"},
		{"offline", "%.0f khối hỏng ngoại tuyến"},
		{"uncorrect", "%.0f lỗi không sửa được"},
	} {
		if v, ok := num(d, c.key); ok && v > 0 && v < diskCountMax {
			bad = append(bad, fmt.Sprintf(c.msg, v))
		}
	}
	if v, ok := num(d, "realloc"); ok && v > 0 && v < diskCountMax {
		warn = append(warn, fmt.Sprintf("%.0f khối hỏng đã thay", v))
	}
	if v, ok := num(d, "lifeLeft"); ok {
		d["wear"] = 100 - v // Windows để mòn 0%, lấy theo tuổi thọ còn lại của chính ổ
		if v <= diskLifeWarn {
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
