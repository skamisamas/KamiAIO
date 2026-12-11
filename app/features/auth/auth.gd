# Đăng nhập / đăng ký / nhập PIN / quên PIN. Token chỉ nằm trong agent, app không thấy.
extends RefCounted

const Screen := preload("res://core/screen.gd")
const Validate := preload("res://shared/validate.gd")

static func render_auth(root: Control, on_done: Callable, mode := "login") -> void:
	if mode == "login":
		var login := Ui.field({label = "auth.login", placeholder = "auth.loginPh"})
		var pwd := Ui.field({label = "auth.password", secret = true})
		var ref := {}  # lambda chụp biến theo giá trị → giữ nút trong Dictionary
		var submit := func() -> void:
			login.set_error(null)
			pwd.set_error(null)
			if login.value().strip_edges() == "":
				login.set_error("auth.err.required")
				return
			if pwd.value() == "":
				pwd.set_error("auth.err.required")
				return
			ref.btn.disabled = true
			var r := await Api.post("/api/auth/login", {login = login.value().strip_edges(), password = pwd.value()})
			ref.btn.disabled = false
			if r.ok:
				on_done.call()
			else:
				pwd.set_error(r.key)
		var btn := Ui.button({label = "auth.signIn", size = "lg", on_click = submit, name = "signIn"})
		ref.btn = btn
		login.input.text_submitted.connect(func(_v: String) -> void: pwd.input.grab_focus())
		pwd.input.text_submitted.connect(func(_v: String) -> void: submit.call())
		var sw := Ui.row([Ui.text("auth.noAccount", {}, "Small"), Ui.link("auth.createAccount", func() -> void: render_auth(root, on_done, "register"))], 4)
		sw.alignment = BoxContainer.ALIGNMENT_CENTER
		Screen.center_screen(root, [Screen.title("auth.welcome", "user"), login, pwd, btn, sw])
		login.input.call_deferred("grab_focus")
		return

	var email := Ui.field({label = "auth.email"})
	var user := Ui.field({label = "auth.username", max_length = 20, placeholder = "auth.usernamePh"})
	var pwd := Ui.field({label = "auth.password", secret = true, placeholder = "auth.passwordPh"})
	var pwd2 := Ui.field({label = "auth.password2", secret = true})
	var pin := Ui.field({label = "auth.pin", secret = true, numeric = true, max_length = 6, placeholder = "auth.pinPh"})
	var ref := {}
	var submit := func() -> void:
		var checks := [
			[email, Validate.check_email(email.value())],
			[user, Validate.check_username(user.value())],
			[pwd, Validate.check_password(pwd.value())],
			[pwd2, "" if pwd.value() == pwd2.value() else "auth.err.passwordMatch"],
			[pin, Validate.check_pin(pin.value())],
		]
		var bad := false
		for c in checks:
			c[0].set_error(c[1] if c[1] != "" else null)
			bad = bad or c[1] != ""
		if bad:
			return
		ref.btn.disabled = true
		var r := await Api.post("/api/auth/register", {email = email.value().strip_edges(), username = user.value(), password = pwd.value(), pin = pin.value()})
		ref.btn.disabled = false
		if r.ok:
			Ui.toast("auth.registered", "ok")
			on_done.call()
		else:
			var k: String = r.key
			(email if k == "auth.err.emailTaken" else (user if k == "auth.err.usernameTaken" else pin)).set_error(k)
	var btn := Ui.button({label = "auth.createAccount", size = "lg", on_click = submit, name = "createAccount"})
	ref.btn = btn
	var sw := Ui.row([Ui.text("auth.haveAccount", {}, "Small"), Ui.link("auth.signIn", func() -> void: render_auth(root, on_done, "login"))], 4)
	sw.alignment = BoxContainer.ALIGNMENT_CENTER
	var two := Ui.row([pwd, pwd2], 10)
	Screen.center_screen(root, [Screen.title("auth.registerTitle", "user"), email, user, two, pin, Ui.para("auth.pinHint", {}, "SmallMuted"), btn, sw], 560)

## Màn nhập PIN 6 số (bàn phím số + gõ phím).
static func render_pin(root: Control, on_done: Callable, username: String) -> void:
	var st := {pin = "", busy = false}
	var dots := Ui.row([], 10)
	dots.alignment = BoxContainer.ALIGNMENT_CENTER
	var msg := Ui.raw("", "Err")
	msg.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	msg.custom_minimum_size.y = 20
	var draw_dots := func() -> void:
		Ui.clear(dots)
		for i in 6:
			var on: bool = i < st.pin.length()
			var d := PanelContainer.new()
			d.theme_type_variation = "SlotOn" if on else "Slot"
			d.custom_minimum_size = Vector2(40, 44)
			var l := Ui.raw("*" if on else "", "Big")
			l.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
			l.add_theme_color_override("font_color", Color("#fff8e4"))
			d.add_child(l)
			dots.add_child(d)
	var submit := func() -> void:
		if st.busy:
			return
		st.busy = true
		var r := await Api.post("/api/auth/pin", {pin = st.pin})
		st.busy = false
		if r.ok:
			Sfx.play("unlock")
			on_done.call()
			return
		Sfx.play("failure")
		st.pin = ""
		draw_dots.call()
		var data: Dictionary = r.data if r.data is Dictionary else {}
		msg.text = I18n.t(r.key, {tries = str(data.get("triesLeft", "")), sec = str(data.get("retryAfterSec", ""))})
	var press := func(d: String) -> void:
		if st.busy:
			return
		msg.text = ""
		Sfx.play("clicked-out" if d == "del" else "clicked-in")
		if d == "del":
			st.pin = st.pin.substr(0, maxi(0, st.pin.length() - 1))
		elif st.pin.length() < 6:
			st.pin += d
		draw_dots.call()
		if st.pin.length() == 6:
			submit.call()
	var pad := GridContainer.new()
	pad.columns = 3
	pad.add_theme_constant_override("h_separation", 8)
	pad.add_theme_constant_override("v_separation", 8)
	for k in ["1", "2", "3", "4", "5", "6", "7", "8", "9", "forgot", "0", "del"]:
		var b: Button
		if k == "del":
			b = Ui.button({icon = "arrow", variant = "white", title = "auth.delete", flip = true, on_click = func() -> void: press.call("del"), name = "pin_del"})
		elif k == "forgot":
			b = Ui.button({icon = "lock", variant = "white", title = "auth.forgotPin", on_click = func() -> void: _forgot_pin(), name = "pin_forgot"})
		else:
			b = Ui.button({raw = k, variant = "white", on_click = func() -> void: press.call(k), name = "pin_" + k})
			b.add_theme_font_size_override("font_size", 22)
		b.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		b.custom_minimum_size.y = 52
		pad.add_child(b)
	draw_dots.call()
	var hello := Ui.para("auth.pinFor", {name = username})
	hello.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	var out := Ui.row([Ui.link("auth.signOut", func() -> void:
		await Api.post("/api/auth/logout", {})
		on_done.call())])
	out.alignment = BoxContainer.ALIGNMENT_CENTER
	var box := Screen.center_screen(root, [Screen.title("auth.pinTitle", "lock"), hello, dots, msg, pad, out], 420)
	# gõ số trên bàn phím
	var keys := Control.new()
	keys.set_script(_KeyCatcher)
	keys.set_meta("press", press)
	box.add_child(keys)

## Bắt phím số / Backspace khi đang ở màn PIN.
const _KeyCatcher := preload("res://features/auth/pin_keys.gd")

static func _forgot_pin() -> void:
	var pw := Ui.field({label = "auth.password", secret = true})
	var np := Ui.field({label = "auth.newPin", secret = true, numeric = true, max_length = 6})
	var ref := {}
	ref.m = Ui.modal({title = "auth.forgotPin", body = [Ui.para("auth.forgotPinHint"), pw, np], actions = [
		{label = "common.cancel", variant = "white"},
		{label = "common.save", on_click = func() -> void:
			var e := Validate.check_pin(np.value())
			np.set_error(e if e != "" else null)
			if e != "":
				return
			var r := await Api.post("/api/auth/change-pin", {password = pw.value(), newPin = np.value()})
			if r.ok:
				ref.m.close()
				Ui.toast("auth.pinChanged", "ok")
			else:
				pw.set_error(r.key)},
	]})
