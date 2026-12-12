# Reference A/B — phần thuần: bù độ to theo LUFS (chỉ giảm bài to hơn, không tăng để khỏi vỡ tiếng), lời nhận xét.
# Unit test ở tests/godot/unit.gd.
extends RefCounted

## Mức giảm (dB, ≤ 0) cho A và B để hai bài to bằng nhau. lufs = null → chưa đo → không chỉnh.
static func match_gains(lufs_a: Variant, lufs_b: Variant) -> Dictionary:
	if lufs_a == null or lufs_b == null:
		return {a_db = 0.0, b_db = 0.0, diff = 0.0, ok = false}
	var a := float(lufs_a)
	var b := float(lufs_b)
	var target := minf(a, b)
	return {a_db = snappedf(target - a, 0.1), b_db = snappedf(target - b, 0.1), diff = snappedf(b - a, 0.1), ok = true}

## Khoá lời nhận xét chênh lệch: B to hơn / nhỏ hơn / bằng.
static func diff_key(diff: float) -> String:
	if absf(diff) < 0.5:
		return "refAb.diff.same"
	return "refAb.diff.bLouder" if diff > 0 else "refAb.diff.aLouder"

## mm:ss
static func clock(sec: float) -> String:
	var s := maxi(0, int(sec))
	return "%d:%02d" % [s / 60, s % 60]
