//go:build windows

package main

import (
	"strings"
	"testing"
	"time"
)

// Sáng 14/12/2026 agent.log ghi ba lần "bộ lọc DNS: unexpected end of JSON input" mà không ai lần ra
// được vì sao: PowerShell báo lỗi ra stderr rồi vẫn thoát mã 0 và không in gì ra stdout, runPS thấy mã 0
// nên trả lỗi nil, psJSON đem chuỗi rỗng đi json.Unmarshal và chỉ còn lại câu vô nghĩa đó.
func TestRunPSKhongNuotLoiKhiThoatMaKhong(t *testing.T) {
	_, err := runPS(`[Console]::Error.WriteLine('loi-stderr-ma-ma-0')`, 60*time.Second)
	if err == nil || !strings.Contains(err.Error(), "loi-stderr-ma-ma-0") {
		t.Fatalf("mã thoát 0 + stderr + không in gì: phải trả lỗi kèm lời PowerShell báo, nhận: %v", err)
	}

	// Có chữ in ra thì để yên: nhiều lệnh vừa ra dữ liệu vừa ra cảnh báo, báo lỗi ở đây là báo nhầm.
	out, err := runPS(`[Console]::Error.WriteLine('chi-la-canh-bao'); Write-Output 'du-lieu'`, 60*time.Second)
	if err != nil || strings.TrimSpace(string(out)) != "du-lieu" {
		t.Fatalf("có dữ liệu ra thì không được coi là lỗi: %q %v", out, err)
	}

	// Lệnh im lặng hoàn toàn (Set-DnsClientServerAddress không in gì) vẫn phải là thành công,
	// không thì dnsApply kêu "không đặt được DNS" mỗi lần áp chính sách thành công.
	if _, err := runPS(`$null = 1`, 60*time.Second); err != nil {
		t.Fatalf("lệnh không in gì và không lỗi mà báo lỗi: %v", err)
	}

	// Lỗi thật (mã thoát khác 0) vẫn phải kèm cả mã lẫn lời báo, như trước.
	_, err = runPS(`[Console]::Error.WriteLine('hong-han-hoi'); exit 3`, 60*time.Second)
	if err == nil || !strings.Contains(err.Error(), "exit status 3") || !strings.Contains(err.Error(), "hong-han-hoi") {
		t.Fatalf("lỗi thoát khác 0 thiếu mã hoặc lời báo: %v", err)
	}
}
