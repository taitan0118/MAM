package main

// Bộ đếm theo từng việc, và suy ra máy đang làm gì.
//
// Chuẩn SNMP cho máy in (RFC 3805) chỉ có MỘT con số: tổng số bản từ đầu đời máy. Nó không nói bản
// nào là in qua mạng, bản nào là photo tại máy, và hoàn toàn không biết gì về scan. Trạng thái chuẩn
// cũng chỉ có "đang rảnh / đang in / đang khởi động".
//
// Ricoh phơi thêm một bảng riêng, mỗi hàng là một bộ đếm kèm TÊN bằng chữ ("Counter:Copy:Total"),
// nên đọc theo tên là chắc chắn đúng, không phải đoán số thứ tự. Fuji Xerox cũng có bảng tương tự
// nhưng CHỈ CÓ SỐ, không có tên — đoán sai một cái là hiện số photo thành số in, nên không đọc.
// Brother laser đơn chức năng thì chẳng có gì để chia: in là việc duy nhất nó làm.

import (
	"strings"
	"time"
)

// lamNguoi: quá chừng này mà máy không làm thêm gì thì thôi đừng ghi "vừa photo" nữa.
const lamNguoi = 5 * time.Minute

// tenViec: tên bộ đếm của Ricoh ứng với việc nào. Khoá bên phải là thứ Console hiện ra.
var tenViec = map[string]string{
	"Counter:Print:Total":             "in",
	"Counter:Copy:Total":              "photo",
	"Counter:FAX:Total":               "fax",
	"Total Jobs: Scanner Application": "scan",
}

// readViec đọc bộ đếm theo việc. Trả nil khi máy không nói được — Console tự ẩn phần này đi.
func readViec(ip, community, model string, timeout time.Duration) map[string]int64 {
	m := strings.ToLower(model)
	if !strings.Contains(m, "ricoh") && !strings.Contains(m, "aficio") {
		return nil
	}
	tens, err := snmpWalk(ip, community, rootRicohTen, 120, timeout)
	if err != nil || len(tens) == 0 {
		return nil
	}
	sos, err := snmpWalk(ip, community, rootRicohSo, 120, timeout)
	if err != nil {
		return nil
	}
	so := map[string]int64{}
	for _, v := range sos {
		so[duoi(v.OID, rootRicohSo)] = v.Num
	}
	out := map[string]int64{}
	for _, t := range tens {
		// máy chèn khoảng trắng thừa trong tên ("Counter: Machine Total"), chuẩn hoá trước khi so
		k, ok := tenViec[strings.Join(strings.Fields(t.Str), " ")]
		if !ok {
			continue
		}
		if v, co := so[duoi(t.OID, rootRicohTen)]; co && v >= 0 {
			out[k] = v
		}
	}
	if len(out) == 0 {
		return nil
	}
	return out
}

// dangLam so bộ đếm lượt này với lượt trước: việc nào vừa tăng thì máy vừa làm việc đó. Trả "" khi
// không đổi gì. Đây là cách DUY NHẤT biết máy đang photo hay đang scan — trạng thái SNMP chỉ biết in.
//
// Trả tên việc trần ("photo", "in và scan") chứ không kèm chữ "Vừa": Console ghép lấy, vì cùng một
// việc đọc khác nhau tuỳ máy còn đang chạy hay đã xong ("Đang photo" / "vừa photo xong").
func dangLam(cu, moi map[string]int64) string {
	if len(cu) == 0 || len(moi) == 0 {
		return ""
	}
	var ds []string
	for _, k := range []string{"in", "photo", "scan", "fax"} {
		a, coA := cu[k]
		b, coB := moi[k]
		if coA && coB && b > a {
			ds = append(ds, k)
		}
	}
	if len(ds) == 0 {
		return ""
	}
	return strings.Join(ds, " và ")
}

// prViecCu: bộ đếm theo việc của lượt kiểm trước, nil-safe.
func prViecCu(p *PrinterInfo) map[string]int64 {
	if p == nil {
		return nil
	}
	return p.Viec
}
