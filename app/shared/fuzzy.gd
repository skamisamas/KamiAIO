# Tìm gần đúng cho bảng lệnh Ctrl+K (thuần, có unit test). Bỏ dấu tiếng Việt khi so ("cai dat" khớp "Cài đặt").
extends RefCounted

const FROM := "àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ"
const TO := "aaaaaaaaaaaaaaaaaeeeeeeeeeeeiiiiiooooooooooooooooouuuuuuuuuuuyyyyyd"

## Chữ thường, bỏ dấu.
static func fold(s: String) -> String:
	var low := s.to_lower()
	var out := ""
	for ch in low:
		var i := FROM.find(ch)
		out += TO[i] if i >= 0 else ch
	return out

## Điểm khớp của một từ: chuỗi con (đầu chuỗi / đầu từ cao hơn) > chữ cái theo thứ tự; -1 = không khớp.
static func word_score(w: String, text: String) -> int:
	var at := text.find(w)
	if at == 0:
		return 300 + w.length()
	if at > 0:
		var start := text[at - 1] == " " or text[at - 1] == "/" or text[at - 1] == "-"
		return (220 if start else 150) + w.length() - mini(at, 50)
	# theo thứ tự, cho phép cách quãng
	var pos := 0
	var gaps := 0
	for ch in w:
		var j := text.find(ch, pos)
		if j < 0:
			return -1
		gaps += j - pos
		pos = j + 1
	return maxi(1, 100 - gaps * 3)

## Điểm của câu tìm (nhiều từ: từ nào cũng phải khớp). Câu rỗng = 1 (giữ thứ tự gốc).
static func score(query: String, text: String) -> int:
	var q := fold(query).strip_edges()
	if q == "":
		return 1
	var t := fold(text)
	var total := 0
	for w in q.split(" ", false):
		var s := word_score(w, t)
		if s < 0:
			return -1
		total += s
	return total

## Lọc + xếp mục theo điểm; mỗi mục có `label` (và `extra` để tìm thêm, vd tên tiếng Anh). Giữ thứ tự gốc khi bằng điểm.
static func rank(query: String, items: Array, limit := 50) -> Array:
	var scored: Array = []
	for i in items.size():
		var it: Dictionary = items[i]
		var s := score(query, str(it.get("label", "")) + " " + str(it.get("extra", "")))
		if s >= 0:
			scored.append([s, i, it])
	scored.sort_custom(func(a: Array, b: Array) -> bool: return a[0] > b[0] or (a[0] == b[0] and a[1] < b[1]))
	# có mục khớp liền chữ → bỏ mục chỉ khớp rải rác (đỡ rối)
	if scored.size() and scored[0][0] >= 101 * query.split(" ", false).size():
		scored = scored.filter(func(x: Array) -> bool: return x[0] >= 101 * query.split(" ", false).size())
	var out: Array = []
	for x in scored.slice(0, limit):
		out.append(x[2])
	return out
