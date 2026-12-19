//go:build !windows

package main

// Chỉ Windows mới có nhật ký PrintService.
func scanPrintJobs() ([]PrintUse, bool) { return nil, false }
