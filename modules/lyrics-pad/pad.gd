# Lyrics Pad — phần thuần (không giao diện): đoạn "# Tên đoạn" hoặc dòng "[Chorus]", hợp âm trong lời "[C]", "[Am7]",
# "[G/B]", đếm âm tiết, dịch giọng hợp âm, rút lời sạch để gửi sang Karaoke. Unit test ở tests/godot/unit.gd.
extends RefCounted

const NOTES := ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]
const FLATS := {"Db": 1, "Eb": 3, "Gb": 6, "Ab": 8, "Bb": 10, "Cb": 11, "Fb": 4}
## chữ có dấu tiếng Việt → một chữ = một âm tiết
const VI_CHARS := "ăâđêôơưáàảãạắằẳẵặấầẩẫậéèẻẽẹếềểễệíìỉĩịóòỏõọốồổỗộớờởỡợúùủũụứừửữựýỳỷỹỵ"

static var _chord_re: RegEx
static var _tag_re: RegEx
static var _vowel_re: RegEx

static func _rx(r: RegEx, p: String) -> RegEx:
	if r == null:
		r = RegEx.new()
		r.compile(p)
	return r

static func chord_re() -> RegEx:
	_chord_re = _rx(_chord_re, "^([A-G])(#|b)?(m|maj|min|dim|aug|sus|add)?(\\d{0,2})(sus\\d|add\\d{1,2}|b5|#5|b9|#9)?(/([A-G])(#|b)?)?$")
	return _chord_re

static func tag_re() -> RegEx:
	_tag_re = _rx(_tag_re, "\\[([^\\[\\]]{1,16})\\]")
	return _tag_re

## Chuỗi có phải tên hợp âm không (C, Am, F#m7, Bbmaj7, G/B, Csus4…).
static func is_chord(s: String) -> bool:
	return chord_re().search(s.strip_edges()) != null

## Số âm tiết của một chữ (tiếng Anh: đếm cụm nguyên âm, bỏ "e" câm; tiếng Việt: 1).
static func syllables(word: String) -> int:
	var w := word.to_lower()
	var letters := ""
	for ch in w:
		if VI_CHARS.contains(ch):
			return 1
		if ch >= "a" and ch <= "z":
			letters += ch
		elif ch == "'":
			continue
	if letters == "":
		return 0
	if letters.length() <= 3:
		return 1
	var x := letters
	if x.ends_with("es") and not x.ends_with("ses") and not x.ends_with("ces") and not x.ends_with("zes") and not x.ends_with("ges"):
		x = x.left(-2)
	elif x.ends_with("ed") and not x.ends_with("ted") and not x.ends_with("ded"):
		x = x.left(-2)
	elif x.ends_with("e") and not x.ends_with("le") and not x.ends_with("ee"):
		x = x.left(-1)
	elif x.ends_with("le") and x.length() > 2 and "aeiouy".contains(x[x.length() - 3]):
		x = x.left(-1)
	_vowel_re = _rx(_vowel_re, "[aeiouy]+")
	return maxi(1, _vowel_re.search_all(x).size())

## Tổng âm tiết của một dòng lời (đã bỏ hợp âm).
static func line_syllables(text: String) -> int:
	var n := 0
	for w in text.split(" ", false):
		n += syllables(w)
	return n

## Một dòng → {kind: "section"|"lyric"|"blank", name?, text, chords: [{at (vị trí trong text), name}], syllables}
static func parse_line(raw: String) -> Dictionary:
	var s := raw.strip_edges(false, true)
	var t := s.strip_edges()
	if t == "":
		return {kind = "blank", text = "", chords = [], syllables = 0}
	if t.begins_with("#"):
		return {kind = "section", name = t.lstrip("#").strip_edges(), text = "", chords = [], syllables = 0}
	var whole := tag_re().search(t)
	if whole and whole.get_start() == 0 and whole.get_end() == t.length() and not is_chord(whole.get_string(1)):
		return {kind = "section", name = whole.get_string(1).strip_edges(), text = "", chords = [], syllables = 0}
	var text := ""
	var chords: Array = []
	var pos := 0
	for m in tag_re().search_all(s):
		text += s.substr(pos, m.get_start() - pos)
		var name := m.get_string(1).strip_edges()
		if is_chord(name):
			chords.append({at = text.length(), name = name})
		else:
			text += m.get_string()
		pos = m.get_end()
	text += s.substr(pos)
	var clean := " ".join(text.split(" ", false))
	# vị trí hợp âm theo text đã gộp khoảng trắng: tính lại bằng số chữ cái trước nó
	var fixed: Array = []
	for c in chords:
		fixed.append({at = _collapse_index(text, c.at), name = c.name})
	return {kind = "lyric", text = clean, chords = fixed, syllables = line_syllables(clean)}

static func _collapse_index(text: String, at: int) -> int:
	var lead := text.substr(0, at)
	var collapsed := " ".join(lead.split(" ", false))
	if lead.ends_with(" ") and collapsed != "":
		collapsed += " "
	return collapsed.length()

## Cả bài → [{name, lines: [parse_line…]}]; lời trước đoạn đầu tiên nằm ở đoạn tên "".
static func parse(text: String) -> Array:
	var out: Array = [{name = "", lines = []}]
	for raw in text.split("\n"):
		var l := parse_line(raw)
		if l.kind == "section":
			out.append({name = l.name, lines = []})
		elif l.kind == "lyric":
			out[-1].lines.append(l)
	return out.filter(func(s): return s.name != "" or s.lines.size() > 0)

## Lời sạch cho Karaoke: bỏ đoạn, hợp âm, dòng trống.
static func to_karaoke(text: String) -> String:
	var out: Array[String] = []
	for raw in text.split("\n"):
		var l := parse_line(raw)
		if l.kind == "lyric" and l.text != "":
			out.append(l.text)
	return "\n".join(out)

## Dịch một hợp âm n nửa cung (giữ kiểu thăng; "Bb" → "B" khi +1).
static func transpose_chord(name: String, n: int) -> String:
	var m := chord_re().search(name.strip_edges())
	if m == null:
		return name
	var root := _shift(m.get_string(1) + m.get_string(2), n)
	var rest := m.get_string(3) + m.get_string(4) + m.get_string(5)
	var bass := ""
	if m.get_string(7) != "":
		bass = "/" + _shift(m.get_string(7) + m.get_string(8), n)
	return root + rest + bass

static func _shift(note: String, n: int) -> String:
	var i: int = FLATS[note] if FLATS.has(note) else NOTES.find(note)
	if i < 0:
		return note
	return NOTES[posmod(i + n, 12)]

## Dịch mọi hợp âm "[..]" trong cả bài.
static func transpose_text(text: String, n: int) -> String:
	var out := ""
	var pos := 0
	for m in tag_re().search_all(text):
		out += text.substr(pos, m.get_start() - pos)
		var name := m.get_string(1)
		out += "[" + transpose_chord(name, n) + "]" if is_chord(name) else m.get_string()
		pos = m.get_end()
	return out + text.substr(pos)

## Thống kê nhanh: {lines, words, sections}
static func stats(text: String) -> Dictionary:
	var lines := 0
	var words := 0
	var secs := 0
	for raw in text.split("\n"):
		var l := parse_line(raw)
		if l.kind == "section":
			secs += 1
		elif l.kind == "lyric":
			lines += 1
			words += l.text.split(" ", false).size()
	return {lines = lines, words = words, sections = secs}

## 0.6.0 — lời có mốc giờ (LRC / SRT) → lời thô cho Lyrics Pad. txt giữ nguyên.
static func from_timed(text: String, ext: String) -> String:
	var e := ext.to_lower()
	var lines := text.replace("\r\n", "\n").replace("\r", "\n").split("\n")
	var out: PackedStringArray = []
	if e == "srt":
		var time_re := RegEx.create_from_string("^\\d{1,2}:\\d{2}:\\d{2}[,.]\\d+\\s*-->")
		for l in lines:
			var t := l.strip_edges()
			if t == "" or t.is_valid_int() or time_re.search(t):
				continue
			out.append(RegEx.create_from_string("<[^>]+>").sub(t, "", true))
		return "\n".join(out)
	if e == "lrc":
		var stamp := RegEx.create_from_string("\\[\\d{1,3}:\\d{2}(?:[.:]\\d{1,3})?\\]")
		var word := RegEx.create_from_string("<\\d{1,3}:\\d{2}(?:[.:]\\d{1,3})?>")
		var meta := RegEx.create_from_string("^\\[[a-zA-Z#]+:[^\\]]*\\]$")
		for l in lines:
			var t := l.strip_edges()
			if meta.search(t):
				continue
			t = word.sub(stamp.sub(t, "", true), "", true).strip_edges()
			if t != "" or (out.size() and out[out.size() - 1] != ""):
				out.append(t)
		return "\n".join(out).strip_edges()
	return text
