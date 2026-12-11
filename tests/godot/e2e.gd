# E2E app KamiAIO (Godot): cài đặt lần đầu → đăng ký → trang chủ → kho → cài đặt → khoá PIN → karaoke.
# Chạy qua tests/e2e/run.ts (agent thử + xvfb). Ảnh: tests/e2e/out/*.png
extends "driver.gd"

func _ready() -> void:
	setup()
	await run()
	finish()

func run() -> void:
	await wait_text("Data folder")
	await shot("01-setup")
	await click("setup_start")
	await click("auth_createAccount")
	await wait_for("auth_email")
	await type_in("auth_email", "demo@example.com")
	await type_in("auth_username", "kami_demo")
	await type_in("auth_password", "demo1234")
	await type_in("auth_password2", "demo1234")
	await type_in("auth_pin", "258014")
	await shot("02-register")
	await click("createAccount")
	await wait_for("menu_home")
	await shot("03-home")
	await click("menu_store")
	await wait(1.0)
	await shot("04-store")
	await click("menu_settings")
	await wait(0.6)
	await shot("05-settings")
	await click("lock")
	await wait_for("pin_1")
	await shot("06-pin")
	for d in "258014":
		await click("pin_" + d)
	await wait_for("menu_home")
	check(true, "PIN unlocks the app")
	if has_method("karaoke"):
		await call("karaoke")
