extends EventBase

func run_event() -> void:
	await play_dialogue(0)
	if not is_event_running():
		return

	# TODO 演出：这里章桐转身看向何云销 [S012]

	var answer := await continue_dialogue()
	if not is_event_running():
		return
	match answer:
		1:
			await play_dialogue(1)
			if not is_event_running():
				return
		2:
			await play_dialogue(2)
			if not is_event_running():
				return
		_:
			fail_event("无效的选项 ID")
			return
