# Audio Tools — phần thuần: đọc thời gian người dùng gõ, đặt tên file ra, chọn định dạng. Unit test ở tests/godot/unit.gd.
extends RefCounted

const FORMATS := ["wav", "mp3", "flac", "ogg"]
const IMPORTABLE := ["wav", "mp3", "flac", "ogg", "aif", "aiff", "m4a", "aac", "mp4", "mov", "webm"]
const PLAYABLE := ["mp3", "wav", "ogg"]
## mốc độ to: [giá trị, khoá nhãn]
const TARGETS := [[-14, "audioTools.norm.t14"], [-16, "audioTools.norm.t16"], [-9, "audioTools.norm.t9"], [-23, "audioTools.norm.t23"]]

## "83.5", "1:23.5", "0:01:23" → giây; -1 nếu không đọc được; "" → 0.
static func parse_time(s: String) -> float:
	var t := s.strip_edges().replace(",", ".")
	if t == "":
		return 0.0
	var parts := t.split(":")
	if parts.size() > 3:
		return -1.0
	var total := 0.0
	for p in parts:
		if not p.is_valid_float() or float(p) < 0.0:
			return -1.0
		total = total * 60.0 + float(p)
	return total

## Tên file ra (không trùng do người gọi lo): "<gốc>-<đuôi việc>.<định dạng>"
static func out_name(input: String, suffix: String, fmt: String) -> String:
	var base := input.get_file().get_basename()
	return "%s-%s.%s" % [base if base != "" else "audio", suffix, fmt]

## Định dạng ra mặc định khi giữ nguyên: định dạng của file vào nếu ghi được, không thì wav.
static func same_format(input: String) -> String:
	var e := input.get_extension().to_lower()
	return e if FORMATS.has(e) else "wav"

static func importable(path: String) -> bool:
	return IMPORTABLE.has(path.get_extension().to_lower())

static func playable(path: String) -> bool:
	return PLAYABLE.has(path.get_extension().to_lower())

## Kiểm cắt theo thời gian: {ok, start, end, error}
static func check_trim(start_s: String, end_s: String) -> Dictionary:
	var a := parse_time(start_s)
	var b := parse_time(end_s)
	if a < 0.0 or b < 0.0:
		return {ok = false, error = "audioTools.err.time"}
	if b > 0.0 and b <= a:
		return {ok = false, error = "audioTools.err.order"}
	if a == 0.0 and b == 0.0:
		return {ok = false, error = "audioTools.err.nothing"}
	return {ok = true, start = a, end = b}
