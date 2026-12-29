extends EventBase

func run_event() -> void:
	var step := 0
	while is_event_running():
		match step:
			# 放学以后 · 你把什么折成纸飞机了？
			0:
				await play_dialogue(0)
				if not is_event_running():
					return

				# TODO 演出：章桐把纸飞机藏到背后，转身看向何云销。 [S001]

				var answer_0 := await continue_dialogue()
				if not is_event_running():
					return
				match answer_0:
					# 展开看看。
					1:
						step = 1
					# 让它飞吧。
					2:
						step = 2
					_:
						fail_event("无效的选项 ID")
						return
			# 看分数 · 满分？那更该让它飞一次。
			1:
				await play_dialogue(1)
				if not is_event_running():
					return
				step = 3
			# 放飞 · 趁风还没停。
			2:
				await play_dialogue(2)
				if not is_event_running():
					return
				step = 3
			# 落点 · 纸飞机绕了半圈，落在两人脚边。
			3:
				# 两条分支在这里汇合，风声只播放一次。
				await play_dialogue(3)
				if not is_event_running():
					return
				return
			_:
				fail_event("无效的剧情索引")
				return
