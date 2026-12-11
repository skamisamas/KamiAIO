# Canh giờ bằng cách "tap theo nhạc". Hàm thuần: nhận trạng thái + hành động, trả trạng thái mới.
# Trạng thái: {lines, mode ("line" | "word"), line, word, history}
extends RefCounted

const L := preload("lyrics.gd")

static func start(lyr: Dictionary, mode: String, from_line := 0) -> Dictionary:
	var lines: Array = lyr.lines.duplicate(true)
	if mode == "word":
		for l in lines:
			if not (l.get("words") is Array) or l.words.is_empty():
				l.words = L.auto_words(l.text, 0, 0)
	return {lines = lines, mode = mode, line = clampi(from_line, 0, lines.size()), word = 0, history = []}

static func done(s: Dictionary) -> bool:
	return s.line >= s.lines.size()

static func _push(s: Dictionary) -> Array:
	var h: Array = s.history.duplicate()
	h.append({line = s.line, word = s.word, lines = s.lines})
	if h.size() > 500:
		h.pop_front()
	return h

## Ghi mốc t cho vị trí hiện tại rồi tiến tới vị trí kế.
static func tap(s: Dictionary, t: float) -> Dictionary:
	if done(s):
		return s
	var time := L.round3(maxf(0.0, t))
	var lines: Array = s.lines.duplicate(true)
	var hist := _push(s)
	var cur: Dictionary = lines[s.line]
	if s.mode == "line":
		cur.t = time
		return {lines = lines, mode = s.mode, line = s.line + 1, word = 0, history = hist}
	var words: Array = cur.words if cur.get("words") is Array else []
	if s.word == 0:
		cur.t = time
	if s.word < words.size():
		words[s.word].t = time
	if s.word + 1 >= words.size():
		return {lines = lines, mode = s.mode, line = s.line + 1, word = 0, history = hist}
	return {lines = lines, mode = s.mode, line = s.line, word = s.word + 1, history = hist}

## Đánh dấu kết thúc dòng trước (khoảng nghỉ giữa hai câu).
static func tap_end(s: Dictionary, t: float) -> Dictionary:
	var idx: int = s.line - 1
	if idx < 0:
		return s
	var hist := _push(s)
	var lines: Array = s.lines.duplicate(true)
	lines[idx].end = L.round3(t)
	return {lines = lines, mode = s.mode, line = s.line, word = s.word, history = hist}

static func undo(s: Dictionary) -> Dictionary:
	if s.history.is_empty():
		return s
	var h: Array = s.history.duplicate()
	var last: Dictionary = h.pop_back()
	return {lines = last.lines, mode = s.mode, line = last.line, word = last.word, history = h}

## Kết thúc phiên: chế độ dòng thì chia lại chữ đều trong dòng (nếu dòng có words).
static func finish(s: Dictionary, base: Dictionary) -> Dictionary:
	var lines: Array = s.lines.duplicate(true)
	for i in lines.size():
		var l: Dictionary = lines[i]
		if s.mode == "line" and l.get("words") is Array and l.words.size() and L.timed(l.t):
			l.words = L.auto_words(l.text, l.t, L.line_end(lines, i))
	var out := base.duplicate(true)
	out.lines = lines
	return out
