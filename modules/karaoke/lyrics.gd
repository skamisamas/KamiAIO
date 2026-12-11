# Lời bài hát: mô hình + đọc / ghi LRC (cả mốc từng chữ <mm:ss.xx>) + SRT. Thuần, không giao diện.
# Một dòng: {t: giây (NAN = chưa canh giờ), end: giây hoặc null, text, words: [{t, text}] hoặc null}
# Lyrics: {title, artist, offset_ms (LRC [offset], dương = lời hiện sớm hơn), lines: []}
extends RefCounted

static func _re(p: String) -> RegEx:
	var r := RegEx.new()
	r.compile(p)
	return r

static func timed(t: Variant) -> bool:
	return t != null and (t is float or t is int) and not is_nan(float(t))

static func round3(n: float) -> float:
	return roundf(n * 1000.0) / 1000.0

static func line(t: float, text: String) -> Dictionary:
	return {t = t, end = null, text = text, words = null}

static func empty() -> Dictionary:
	return {title = "", artist = "", offset_ms = 0, lines = []}

## Dòng có giờ xếp theo thời gian; dòng chưa canh giờ ở cuối, giữ thứ tự.
static func sort_lines(lines: Array) -> Array:
	var a: Array = lines.filter(func(l): return timed(l.t))
	a.sort_custom(func(x, y): return x.t < y.t)
	return a + lines.filter(func(l): return not timed(l.t))

## Kết thúc của dòng i: end riêng, hoặc đầu dòng sau, hoặc +4 giây.
static func line_end(lines: Array, i: int) -> float:
	if i < 0 or i >= lines.size():
		return 0.0
	var l: Dictionary = lines[i]
	if timed(l.get("end")):
		return float(l.end)
	if i + 1 < lines.size() and timed(lines[i + 1].t):
		return float(lines[i + 1].t)
	return float(l.t) + 4.0

## Chỉ số dòng đang hát tại t (giây); -1 nếu chưa tới dòng đầu. Tìm nhị phân.
static func find_line(lines: Array, t: float) -> int:
	var lo := 0
	var hi := lines.size() - 1
	var ans := -1
	while lo <= hi:
		var mid := (lo + hi) >> 1
		var lt: Variant = lines[mid].t
		if timed(lt) and float(lt) <= t:
			ans = mid
			lo = mid + 1
		else:
			hi = mid - 1
	return ans

## Chia đều thời gian trong dòng cho từng chữ theo độ dài (khoảng trắng dính vào chữ trước).
static func auto_words(text: String, start: float, end_t: float) -> Array:
	var tokens: Array[String] = []
	for m in _re("\\S+\\s*|\\s+").search_all(text):
		var p := m.get_string()
		if p.strip_edges() == "" and tokens.size():
			tokens[-1] += p
		elif p.strip_edges() != "":
			tokens.append(p)
	var total := 0
	for w in tokens:
		total += maxi(1, w.strip_edges().length())
	total = maxi(total, 1)
	var span := maxf(0.0, end_t - start)
	var out: Array = []
	var acc := 0
	for w in tokens:
		out.append({t = round3(start + span * acc / total), text = w})
		acc += maxi(1, w.strip_edges().length())
	return out

## Dịch mọi mốc một khoảng (giây), không âm.
static func shift(lyr: Dictionary, delta: float) -> Dictionary:
	var out := lyr.duplicate(true)
	for l in out.lines:
		if timed(l.t):
			l.t = round3(maxf(0.0, l.t + delta))
		if timed(l.get("end")):
			l.end = round3(maxf(0.0, l.end + delta))
		if l.get("words") is Array:
			for w in l.words:
				w.t = round3(maxf(0.0, w.t + delta))
	return out

## Lời thô chưa canh giờ: mỗi dòng không rỗng = một dòng.
static func from_plain(text: String) -> Dictionary:
	var out := empty()
	for s in text.replace("\r", "").split("\n"):
		if s.strip_edges() != "":
			out.lines.append(line(NAN, s.strip_edges()))
	return out

static func _pad(n: int) -> String:
	return ("0" if n < 10 else "") + str(n)

## mm:ss.xx
static func format_time(sec: float, sep := ".") -> String:
	if is_nan(sec) or sec < 0:
		sec = 0.0
	var cs := roundi(sec * 100)
	return "%s:%s%s%s" % [_pad(cs / 6000), _pad((cs % 6000) / 100), sep, _pad(cs % 100)]

## "mm:ss.xx", "m:ss", "hh:mm:ss.xxx", "ss.x" → giây; NAN nếu sai.
static func parse_time(s: String) -> float:
	var m := _re("^(?:(\\d+):)?(?:(\\d+):)?(\\d+(?:[.,]\\d+)?)$").search(s.strip_edges())
	if m == null:
		return NAN
	var total := 0.0
	for i in [1, 2, 3]:
		var g := m.get_string(i)
		if g != "":
			total = total * 60.0 + float(g.replace(",", "."))
	return round3(total)

# ---------------- LRC ----------------

static func _tag_sec(tag: String) -> float:
	var m := _re("^(\\d+:\\d+):(\\d+)$").search(tag)
	return parse_time(m.get_string(1) + "." + m.get_string(2) if m else tag)

static func parse_lrc(text: String) -> Dictionary:
	var out := empty()
	var meta := _re("(?i)^\\[(ti|ar|al|by|offset|length|re|ve):(.*)\\]$")
	var head := _re("^\\[(\\d+:\\d+(?:[.:]\\d+)?)\\]")
	for raw in text.trim_prefix("﻿").replace("\r", "").split("\n"):
		var ln := raw.strip_edges()
		if ln == "":
			continue
		var mm := meta.search(ln)
		if mm:
			var key := mm.get_string(1).to_lower()
			var val := mm.get_string(2).strip_edges()
			if key == "ti":
				out.title = val
			elif key == "ar":
				out.artist = val
			elif key == "offset" and val.is_valid_int():
				out.offset_ms = int(val)
			continue
		var times: Array = []
		var rest := ln
		var m := head.search(rest)
		while m:
			var t := _tag_sec(m.get_string(1))
			if not is_nan(t):
				times.append(t)
			rest = rest.substr(m.get_end())
			m = head.search(rest)
		if times.is_empty():
			continue
		var pw := _parse_words(rest)
		for t in times:
			var l := line(t, pw.text)
			if pw.words.size():
				l.words = pw.words.duplicate(true)
			out.lines.append(l)
	out.lines = sort_lines(out.lines)
	return out

static func _parse_words(s: String) -> Dictionary:
	var tag := _re("<(\\d+:\\d+(?:[.:]\\d+)?)>")
	var ms := tag.search_all(s)
	if ms.is_empty():
		return {text = s.strip_edges(), words = []}
	var words: Array = []
	var text := s.substr(0, ms[0].get_start())
	for i in ms.size():
		var start := ms[i].get_end()
		var stop := ms[i + 1].get_start() if i + 1 < ms.size() else s.length()
		var w := s.substr(start, stop - start)
		var t := _tag_sec(ms[i].get_string(1))
		if w.length() and not is_nan(t):
			words.append({t = t, text = w})
		text += w
	if words.size():
		words[-1].text = String(words[-1].text).rstrip(" \t")
	return {text = text.strip_edges(), words = words}

static func serialize_lrc(lyr: Dictionary, with_words := true) -> String:
	var out: Array[String] = []
	if str(lyr.get("title", "")) != "":
		out.append("[ti:%s]" % lyr.title)
	if str(lyr.get("artist", "")) != "":
		out.append("[ar:%s]" % lyr.artist)
	if int(lyr.get("offset_ms", 0)) != 0:
		out.append("[offset:%d]" % int(lyr.offset_ms))
	out.append("[re:KamiAIO]")
	for l in lyr.lines:
		if not timed(l.t):
			continue
		var body: String = l.text
		if with_words and l.get("words") is Array and l.words.size():
			body = ""
			for w in l.words:
				body += "<%s>%s" % [format_time(round3(w.t)), w.text]
		out.append("[%s]%s" % [format_time(l.t), body])
	return "\n".join(out) + "\n"

# ---------------- SRT ----------------

static func parse_srt(text: String) -> Dictionary:
	var out := empty()
	var arrow := _re("^\\s*(\\d+:\\d+:\\d+[,.]\\d+)\\s*-->\\s*(\\d+:\\d+:\\d+[,.]\\d+)")
	var tags := _re("<[^>]+>")
	for block in _re("\\n\\s*\\n").sub(text.trim_prefix("﻿").replace("\r", ""), "\u0001", true).split("\u0001"):
		var rows: Array = Array(block.split("\n")).filter(func(r): return r.strip_edges() != "")
		var idx := -1
		for i in rows.size():
			if arrow.search(rows[i]):
				idx = i
				break
		if idx < 0:
			continue
		var m := arrow.search(rows[idx])
		var t := parse_time(m.get_string(1).replace(",", "."))
		var e := parse_time(m.get_string(2).replace(",", "."))
		var parts: Array[String] = []
		for r in rows.slice(idx + 1):
			parts.append(tags.sub(r, "", true).strip_edges())
		var body := " ".join(parts).strip_edges()
		if body == "" or is_nan(t):
			continue
		var l := line(t, body)
		l.end = null if is_nan(e) else e
		out.lines.append(l)
	out.lines = sort_lines(out.lines)
	return out

static func _srt_time(sec: float) -> String:
	var ms := maxi(0, roundi(sec * 1000))
	return "%s:%s:%s,%03d" % [_pad(ms / 3600000), _pad((ms % 3600000) / 60000), _pad((ms % 60000) / 1000), ms % 1000]

static func serialize_srt(lyr: Dictionary) -> String:
	var t: Array = lyr.lines.filter(func(l): return timed(l.t))
	var out: Array[String] = []
	for i in t.size():
		var l: Dictionary = t[i]
		var e: float = float(l.end) if timed(l.get("end")) else (float(t[i + 1].t) if i + 1 < t.size() else float(l.t) + 4.0)
		out.append_array([str(i + 1), "%s --> %s" % [_srt_time(l.t), _srt_time(round3(maxf(e, l.t + 0.1)))], l.text, ""])
	return "\n".join(out)

## Đọc file lời theo đuôi: .lrc, .srt, còn lại là lời thô.
static func read_file(path: String) -> Dictionary:
	var text := FileAccess.get_file_as_string(path)
	var ext := path.get_extension().to_lower()
	if ext == "srt":
		return parse_srt(text)
	if ext == "lrc":
		return parse_lrc(text)
	return from_plain(text)
