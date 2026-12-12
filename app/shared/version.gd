# Phiên bản app + so sánh x.y.z (giống src/shared/version.ts). VERSION do tools/bump.ts cập nhật.
extends RefCounted

const VERSION := "0.8.3"
const VERSION_NAME := "Auto-update"

static func compare(a: String, b: String) -> int:
	var pa := a.split(".")
	var pb := b.split(".")
	for i in maxi(pa.size(), pb.size()):
		var x := int(pa[i]) if i < pa.size() else 0
		var y := int(pb[i]) if i < pb.size() else 0
		if x != y:
			return -1 if x < y else 1
	return 0
