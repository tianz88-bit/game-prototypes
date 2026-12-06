extends Node2D
const Sim = preload("res://relay.gd")
const BG = preload("res://art/station.webp")
const GEM = preload("res://art/gemma.webp")
const LEFT = preload("res://art/tee-left.webp")
const RIGHT = preload("res://art/tee-right.webp")
const MYUSE = preload("res://art/myuse.webp")
const FINISH = preload("res://art/finish.webp")
const INK = Color("#0b1724")
const PAPER = Color("#eef5f8")
const MINT = Color("#73f8dc")
const LILAC = Color("#cebaff")
const AMBER = Color("#ffd491")
const WORLD = Vector2(1120,630)
var sim = Sim.new()
var clock = 0.0
var left_hold = false
var right_hold = false
var buttons = {}
var interface_state = ""
var audio_player: AudioStreamPlayer
var sound = false
var last_event = ""
func _ready():
	audio_player = AudioStreamPlayer.new()
	add_child(audio_player)
	make_button("manual","Play relay",Vector2(64,450),Vector2(178,58),func(): start_run(false))
	make_button("auto","Watch auto",Vector2(254,450),Vector2(178,58),func(): start_run(true))
	make_button("left","←   A",Vector2(32,550),Vector2(98,56),func(): pass)
	make_button("right","D   →",Vector2(140,550),Vector2(98,56),func(): pass)
	buttons.left.button_down.connect(func():left_hold=true)
	buttons.left.button_up.connect(func():left_hold=false)
	buttons.right.button_down.connect(func():right_hold=true)
	buttons.right.button_up.connect(func():right_hold=false)
	make_button("tag","Tag   X",Vector2(690,550),Vector2(144,56),func(): sim.switch_actor())
	make_button("act","Prism   Z",Vector2(846,550),Vector2(238,56),func(): sim.action())
	make_button("retry","Retry clash",Vector2(846,550),Vector2(238,56),func(): sim.advance())
	make_button("again","Play again",Vector2(64,540),Vector2(180,56),func(): start_run(false))
	make_button("menu","Menu",Vector2(977,18),Vector2(110,44),func(): sim.phase="menu")
	make_button("skip","Skip",Vector2(840,550),Vector2(244,56),skip_auto)
	make_button("sound","Sound off",Vector2(844,18),Vector2(124,44),func(): sound=not sound;buttons.sound.text="Sound on" if sound else "Sound off")
	refresh()
func make_button(id:String,caption:String,at:Vector2,dimensions:Vector2,fn:Callable):
	var btn=Button.new()
	btn.text=caption
	btn.position=at
	btn.size=dimensions
	btn.focus_mode=Control.FOCUS_NONE
	btn.add_theme_font_size_override("font_size",19)
	for state in ["normal","hover","pressed"]:
		var box=StyleBoxFlat.new()
		box.bg_color=Color("#17363d") if state=="normal" else Color("#28585b")
		box.set_border_width_all(1)
		box.border_color=Color("#578a90")
		box.set_corner_radius_all(6)
		btn.add_theme_stylebox_override(state,box)
	add_child(btn)
	btn.pressed.connect(fn)
	buttons[id]=btn
func start_run(auto:bool):
	left_hold=false
	right_hold=false
	sim.start(auto)
	refresh()
func skip_auto():
	if not sim.automated: return
	for i in 3600:
		if sim.phase=="finish" or sim.phase=="miss": break
		sim.tick(1.0/60,0)
	refresh()
func _notification(what):
	if what==NOTIFICATION_APPLICATION_FOCUS_OUT:
		left_hold=false
		right_hold=false
func _unhandled_key_input(event):
	if not event is InputEventKey or not event.pressed or event.echo: return
	if event.keycode==KEY_ESCAPE: sim.phase="menu"
	elif sim.phase=="menu" and event.keycode==KEY_ENTER: start_run(false)
	elif sim.phase=="miss" and event.keycode==KEY_ENTER: sim.advance()
	elif sim.phase=="finish" and event.keycode==KEY_ENTER: start_run(false)
	elif not sim.automated:
		if event.keycode==KEY_X: sim.switch_actor()
		if event.keycode==KEY_Z or event.keycode==KEY_SPACE: sim.action()
	refresh()
func _physics_process(dt):
	clock+=dt
	var axis=int(right_hold or Input.is_key_pressed(KEY_D) or Input.is_key_pressed(KEY_RIGHT))-int(left_hold or Input.is_key_pressed(KEY_A) or Input.is_key_pressed(KEY_LEFT))
	sim.tick(dt,axis)
	if last_event!=sim.message:
		last_event=sim.message
		if sound and sim.phase in ["live","hit","miss"]: tone(720 if sim.phase=="hit" else 270 if sim.phase=="miss" else 490)
	refresh()
	queue_redraw()
func tone(hz:float):
	var stream=AudioStreamWAV.new()
	stream.format=AudioStreamWAV.FORMAT_8_BITS
	stream.mix_rate=22050
	var data=PackedByteArray()
	for i in 2800:
		data.append(int(128+36*sin(i*hz*TAU/22050)*pow(1.0-i/2800.0,2)))
	stream.data=data
	audio_player.stream=stream
	audio_player.play()
func refresh():
	var key=sim.phase+str(sim.automated)+sim.actor
	if key==interface_state:return
	interface_state=key
	for id in buttons:buttons[id].visible=false
	buttons.sound.visible=true
	if sim.phase=="menu":
		buttons.manual.visible=true
		buttons.auto.visible=true
	elif sim.phase=="finish":
		buttons.again.visible=true
		buttons.menu.visible=true
	else:
		buttons.menu.visible=true
		if sim.phase=="miss":buttons.retry.visible=true
		elif sim.automated:buttons.skip.visible=true
		elif sim.phase=="live":
			for id in ["act","tag","left","right"]:buttons[id].visible=true
			buttons.act.text="Prism   Z" if sim.actor=="Gemma" else "Dash slash   Z"
func label(at:Vector2,s:String,size_px:int,color=PAPER):
	draw_string(ThemeDB.fallback_font,at,s,HORIZONTAL_ALIGNMENT_LEFT,-1,size_px,color)
func panel(rect:Rect2,alpha:float):
	draw_rect(rect,Color(0.022,0.051,0.078,alpha))
func _draw():
	draw_texture_rect(BG,Rect2(Vector2.ZERO,WORLD),false)
	if sim.phase=="menu" or sim.phase=="finish":
		var final=sim.phase=="finish"
		draw_texture_rect(FINISH,Rect2(245,-37,910,655),false)
		for i in 100:
			draw_rect(Rect2(i*11.2,0,11.4,630),Color(0.025,0.051,0.08,clampf(1.55-i*.021,0,1)))
		label(Vector2(63,158),"N E O N S H A R D",22,MINT)
		label(Vector2(60,234),"After the",62)
		label(Vector2(60,303),"Blackout",72)
		label(Vector2(65,361),"Three clashes at the turbine hall." if not final else "Null field broken.",24,AMBER)
		label(Vector2(65,400),"Gemma  /  G.P. Tee     vs     Myuse" if not final else "%d relay contacts  ·  %d attempts" % [sim.contacts,sim.tries],20)
		if not final: label(Vector2(64,544),"Manual timing study   /   Automatic follow-up",16,Color("#a9bdc8"))
		return
	draw_world()
	panel(Rect2(0,0,1120,85),0.9)
	label(Vector2(33,33),"N E O N S H A R D",18,MINT)
	label(Vector2(32,62),"Turbine hall",23)
	label(Vector2(378,39),"CLASH   %02d  /  03" % (sim.level+1),18)
	for i in 3: draw_rect(Rect2(379+i*53,53,45,4),MINT if i<sim.contacts else Color("#355264"))
	label(Vector2(586,47),"AUTO  /  FOLLOW-UP" if sim.automated else "MANUAL  /  RELAY",16,LILAC)
	panel(Rect2(0,510,1120,120),0.96)
	var hints=["Release a prism","Tag to intercept","Slash through the prism"]
	var hint=sim.message if sim.tries<=sim.level+1 else (hints[0] if sim.ap==1 else hints[1] if sim.actor=="Gemma" else hints[2])
	label(Vector2(32,537),sim.message if sim.phase!="live" or sim.automated else hint,19,AMBER if sim.phase=="miss" else PAPER)
	label(Vector2(275,577),sim.actor,25)
	label(Vector2(275,601),"SURGE  %d AP      PURSUIT  %d PP" % [sim.ap,sim.pp],14,MINT)
	if sim.automated and sim.phase=="live":label(Vector2(36,584),"Locked squad",17)
	if sim.phase=="hit":label(Vector2(678,583),"Same-target follow-up   /   K70",20,MINT)
	if sim.phase=="live":draw_rect(Rect2(0,506,1120*(1-sim.elapsed/sim.STAGE_LIMIT),4),MINT)
func draw_world():
	var orientation=1 if sim.target_x>560 else -1
	var hub=Vector2(sim.target_x,329)
	var shield=Vector2(sim.target_x-orientation*62,335)
	var wave=0.0
	if sim.phase=="hit":wave=maxf(0,1-sim.resolve_age*1.3)
	draw_set_transform(Vector2(0,0),sin(clock*53)*wave*.002,Vector2.ONE)
	draw_set_transform(Vector2(hub.x,470),0,Vector2(1,0.18))
	draw_circle(Vector2.ZERO,68,Color(0.03,0.02,0.12,0.6))
	draw_set_transform(Vector2.ZERO,0,Vector2.ONE)
	var mysize=Vector2(MYUSE.get_size())*0.47
	var myrect=Rect2(Vector2(hub.x-mysize.x/2,446-mysize.y+sin(clock*2)*5),mysize)
	draw_texture_rect(MYUSE,myrect,false)
	var arc=PackedVector2Array()
	for i in 49:
		var a=-1.32+i*2.64/48
		var dent=wave*31*exp(-pow(a-sim.impact_angle,2)*10)
		arc.append(shield+Vector2(-orientation*(cos(a)*50-dent),sin(a)*135))
	draw_polyline(arc,Color(.65,.43,1,.18),12,true)
	draw_polyline(arc,LILAC,2.5,true)
	if sim.phase=="hit":
		var point=Vector2(sim.contact_x,344)
		var end=shield+Vector2(-orientation*(cos(sim.impact_angle)*50-wave*31),sin(sim.impact_angle)*135)
		for i in 3:
			var col=[MINT,LILAC,AMBER][i]
			col.a=wave
			draw_line(point,end+Vector2(0,(i-1)*10),col,4,true)
		draw_arc(end,10+78*(1-wave),0,TAU,64,Color(.78,.67,1,wave),4,true)
	var gx=sim.x
	draw_set_transform(Vector2(gx,sim.FLOOR_Y),0,Vector2(1,0.18))
	draw_circle(Vector2.ZERO,56,Color(0,0,0,.6))
	draw_set_transform(Vector2.ZERO,0,Vector2.ONE)
	if sim.actor=="Gemma":
		var seq=[0.0,.16,.29,.39,.48,.55,.60,.67,.74,.83,.93,1.03,1.15,1.25]
		var f=0
		for i in seq.size():
			if sim.orb_age>=seq[i]:f=i
		draw_set_transform(Vector2(gx,sim.FLOOR_Y),0,Vector2(sim.facing,1))
		draw_texture_rect_region(GEM,Rect2(-111,-284,222,296),Rect2(192*f,0,192,256))
	else:
		var age=sim.dash_age
		var f=0 if age<0 else 1 if age<.11 else 2 if age<.2 else 3 if age<.32 else 4 if age<.44 else 5
		if sim.phase=="hit": f=4 if sim.resolve_age<.18 else 5
		draw_set_transform(Vector2(gx,sim.FLOOR_Y),0,Vector2.ONE)
		draw_texture_rect_region(RIGHT if sim.facing==1 else LEFT,Rect2(-142,-278,284,284),Rect2(320*f,0,320,320))
	draw_set_transform(Vector2.ZERO,0,Vector2.ONE)
	if sim.orb_age>=sim.RELEASE and sim.phase=="live":
		var airborne=clampf((sim.orb_age-sim.RELEASE)/sim.FLIGHT,0,1)
		var pos=Vector2(sim.orb_x,344-sin(airborne*PI)*52)
		var ready=airborne>=1
		draw_circle(pos,22+sin(clock*8)*2,Color(.7,.52,1,.14))
		draw_circle(pos,12,LILAC)
		draw_arc(pos,16,clock*3,clock*3+4.8,22,MINT,3,true)
		draw_circle(pos-Vector2(3,3),4,PAPER)
		if ready:draw_arc(pos,28,0,TAU*clampf(1-(sim.orb_age-1.02)/sim.WINDOWS[sim.level],0,1),40,AMBER,2,true)

