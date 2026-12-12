# Tempo & Key — phần thuần: tap tempo, chỉ số nhịp theo thời gian, tông song song. Unit test ở tests/godot/unit.gd.
extends RefCounted

## khoảng lặng giữa hai lần gõ lớn hơn số này (giây) = bắt đầu đếm lại
const RESET_GAP := 2.0
const KEEP := 13
const NOTES := ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]

## Thêm một lần gõ (giây); trả danh sách mới (bỏ chuỗi cũ nếu nghỉ quá lâu, giữ tối đa 13 lần).
static func add_tap(times: Array, t: float) -> Array:
	var out := times.duplicate()
	if out.size() and (t - float(out[-1]) > RESET_GAP or t < float(out[-1])):
		out = []
	out.append(t)
	while out.size() > KEEP:
		out.pop_front()
	return out

## BPM từ các lần gõ: trung vị khoảng cách (chống gõ lệch), làm tròn 0.1. 0 nếu chưa đủ 2 lần.
static func bpm_from_taps(times: Array) -> float:
	if times.size() < 2:
		return 0.0
	var gaps: Array = []
	for i in range(1, times.size()):
		var g := float(times[i]) - float(times[i - 1])
		if g > 0.0:
			gaps.append(g)
	if gaps.is_empty():
		return 0.0
	gaps.sort()
	var m: float = gaps[gaps.size() / 2] if gaps.size() % 2 == 1 else (gaps[gaps.size() / 2 - 1] + gaps[gaps.size() / 2]) / 2.0
	return roundf(600.0 / m) / 10.0

## Chỉ số nhịp tại t giây (nhịp 0 ở offset). Âm trước offset.
static func beat_index(t: float, bpm: float, offset := 0.0) -> int:
	if bpm <= 0.0:
		return 0
	return floori((t - offset) * bpm / 60.0 + 1e-6)

## Vị trí trong ô nhịp (0 = phách mạnh).
static func beat_in_bar(index: int, beats_per_bar: int) -> int:
	return posmod(index, maxi(1, beats_per_bar))

## Tông song song: "A minor" ↔ "C major". "" nếu không đọc được.
static func relative_key(name: String) -> String:
	var p := name.split(" ")
	if p.size() != 2:
		return ""
	var i := NOTES.find(p[0])
	if i < 0:
		return ""
	if p[1] == "minor":
		return "%s major" % NOTES[(i + 3) % 12]
	if p[1] == "major":
		return "%s minor" % NOTES[(i + 9) % 12]
	return ""

## Gấp đôi / giảm nửa trong 30–300.
static func scale_bpm(bpm: float, f: float) -> float:
	var b := bpm * f
	return b if b >= 30.0 and b <= 300.0 else bpm

## Tiếng gõ ngắn (sin tắt dần) dạng PCM 16-bit mono.
static func click_pcm(freq: float, rate := 44100, ms := 45) -> PackedByteArray:
	var n := rate * ms / 1000
	var out := PackedByteArray()
	out.resize(n * 2)
	for i in n:
		var t := float(i) / rate
		var v := sin(TAU * freq * t) * exp(-t * 90.0) * 0.8
		out.encode_s16(i * 2, int(clampf(v, -1.0, 1.0) * 32767.0))
	return out
