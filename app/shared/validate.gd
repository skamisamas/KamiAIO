# Kiểm dữ liệu người dùng (giống src/shared/validate.ts — máy chủ vẫn kiểm lại). Trả "" nếu hợp lệ, hoặc khoá i18n lỗi.
extends RefCounted

static func _re(p: String) -> RegEx:
	var r := RegEx.new()
	r.compile(p)
	return r

static func check_email(e: String) -> String:
	var s := e.strip_edges()
	if s.length() > 254 or _re("^[^\\s@]+@[^\\s@]+\\.[^\\s@]{2,}$").search(s) == null:
		return "auth.err.email"
	return ""

static func check_username(u: String) -> String:
	if _re("^[A-Za-z0-9_.]{3,20}$").search(u) == null or _re("^[._]|[._]$").search(u) != null:
		return "auth.err.username"
	return ""

static func check_password(p: String) -> String:
	if p.length() < 8 or p.length() > 128 or _re("[A-Za-z]").search(p) == null or _re("[0-9]").search(p) == null:
		return "auth.err.password"
	return ""

## PIN 6 số, không phải 6 số giống nhau, không phải dãy liên tiếp.
static func check_pin(pin: String) -> String:
	if _re("^\\d{6}$").search(pin) == null:
		return "auth.err.pin"
	if _re("^(\\d)\\1{5}$").search(pin) != null:
		return "auth.err.pinWeak"
	var up := true
	var down := true
	for i in range(1, 6):
		var a := int(pin[i - 1])
		var b := int(pin[i])
		if b != (a + 1) % 10:
			up = false
		if b != (a + 9) % 10:
			down = false
	return "auth.err.pinWeak" if up or down else ""

## Tên file / thư mục an toàn (bỏ ký tự cấm của Windows, không cho ..).
static func safe_name(name: String, fallback := "untitled") -> String:
	var s := _re("[<>:\"/\\\\|?*\\x{0000}-\\x{001f}]").sub(name, "", true)
	s = _re("\\s+").sub(s, " ", true)
	s = _re("^[.\\s]+|[.\\s]+$").sub(s, "", true)
	s = s.substr(0, 80)
	if s == "" or _re("(?i)^(con|prn|aux|nul|com\\d|lpt\\d)$").search(s) != null:
		return fallback
	return s
