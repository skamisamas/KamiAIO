# Hộp thanh toán SePay (VietQR) dùng chung cho module và gói thuê bao. Giá do máy chủ quyết, app chỉ hiện.
extends RefCounted

static func money(n: float) -> String:
	var s := str(int(n))
	var out := ""
	var c := 0
	for i in range(s.length() - 1, -1, -1):
		out = s[i] + out
		c += 1
		if c % 3 == 0 and i > 0:
			out = "." + out
	return out + "đ"

## Ngày theo giờ máy (dd/mm/yyyy) từ mốc ms.
static func date(ms: float) -> String:
	var bias: int = int(Time.get_time_zone_from_system().get("bias", 0))
	var d := Time.get_datetime_dict_from_unix_time(int(ms / 1000.0) + bias * 60)
	return "%02d/%02d/%04d" % [d.day, d.month, d.year]

## order: đơn từ máy chủ; intro_key + params: câu mở đầu; on_paid: gọi sau khi đã trả (đã Session.refresh);
## on_close: gọi khi hộp đóng (dù trả hay chưa).
## done_key: thông báo khi đã nhận tiền (gói dùng "plan.renewed" thay cho câu chung).
static func open(order: Dictionary, intro_key: String, intro_params: Dictionary, on_paid: Callable, on_close: Callable, done_key := "pay.done") -> void:
	var status := Ui.para("pay.waiting", {}, "Small")
	status.name = "pay_status"
	var qr := TextureRect.new()
	qr.custom_minimum_size = Vector2(260, 260)
	qr.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	qr.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	qr.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	var info := Ui.col([
		Ui.row([Ui.text("pay.bank", {}, "Small"), Ui.raw(": " + str(order.get("bank", "")), "Small")], 4),
		Ui.row([Ui.text("pay.account", {}, "Small"), Ui.wrapl(Ui.raw(": %s %s" % [order.get("accountNumber", ""), order.get("accountName", "")], "Small"))], 4),
		Ui.row([Ui.text("pay.amount", {}, "Small"), Ui.raw(": " + money(float(order.get("amount", 0))), "Small")], 4),
		Ui.row([Ui.text("pay.content", {}, "Small"), Ui.selectable(str(order.get("content", "")))], 4),
	], 4)
	var state := {open = true}
	var m := Ui.modal({title = "pay.title", body = [Ui.para(intro_key, intro_params), qr, info, Ui.para("pay.note", {}, "SmallMuted"), status],
		actions = [{label = "common.close", variant = "white"}], on_close = func() -> void:
			state.open = false
			on_close.call()})
	m.name = "pay_modal"
	if str(order.get("qrUrl", "")) != "":
		_load_qr(qr, str(order.qrUrl))
	while state.open:
		await m.get_tree().create_timer(4.0).timeout
		if not state.open:
			break
		var o := await Api.request("GET", "/api/store/order/" + str(order.code))
		if o.ok and o.data.get("status") == "paid":
			status.text = I18n.t("pay.done")
			Sfx.play("purchase")
			Ui.toast(done_key, "ok")
			await Session.refresh()
			await on_paid.call()
			m.close()
			break
		elif o.ok and o.data.get("status") == "expired":
			status.text = I18n.t("pay.expired")

static func _load_qr(target: TextureRect, url: String) -> void:
	var req := HTTPRequest.new()
	target.add_child(req)
	if req.request(url) != OK:
		return
	var res: Array = await req.request_completed
	req.queue_free()
	if res[1] != 200:
		return
	var img := Image.new()
	var bytes: PackedByteArray = res[3]
	if img.load_png_from_buffer(bytes) != OK and img.load_jpg_from_buffer(bytes) != OK:
		return
	target.texture = ImageTexture.create_from_image(img)
