package main

// In qua máy tính: máy in cắm USB rồi chia sẻ cho cả phòng thì KHÔNG có IP, SNMP không hỏi tới được (xem
// server/printer.go). Nhưng Windows ghi mỗi lệnh in một dòng vào nhật ký PrintService/Operational, kèm SỐ
// TRANG và TÊN NGƯỜI in — thứ mà máy in mạng không nói được. Máy nào chia sẻ máy in thì job của cả phòng
// đều chạy qua nó, nên đọc ở một chỗ là đếm được hết.
//
// Mỗi lượt gom lại từ ĐẦU NGÀY tới giờ rồi gửi nguyên bảng; server lấy số lớn hơn nên gửi lại nhiều lần
// không cộng trùng — khỏi cần hàng đợi, ack và mốc đã-đọc-tới-đâu như events.go.
//
// shortcut: chỉ đếm từ đầu ngày hôm nay nên agent tắt cả ngày là mất ngày đó; nâng khi cần đúng từng
// lệnh in thì phải lưu mốc RecordId và gửi từng job như events.go.

import "sync"

type PrintUse struct {
	Printer string `json:"p"`
	User    string `json:"u"`
	Pages   int    `json:"n"`
	Jobs    int    `json:"j"`
}

var printUse struct {
	sync.Mutex
	list []PrintUse
}

func setPrintUse(l []PrintUse) {
	printUse.Lock()
	printUse.list = l
	printUse.Unlock()
}

// takePrintUse: bảng để gửi kèm báo cáo. Không xóa đi: lượt sau gửi lại bảng mới đọc, server lấy số lớn hơn.
func takePrintUse() []PrintUse {
	printUse.Lock()
	defer printUse.Unlock()
	return append([]PrintUse(nil), printUse.list...)
}
