extends RefCounted
# A contact study. Each new exchange is a separate clash with fresh resources.
const FLOOR_Y = 464.0
const STAGE_LIMIT = 8.0
const RELEASE = 0.60
const FLIGHT = 0.42
const WINDOWS = [1.55, 1.18, 0.90]
const DASH_TIME = 0.56
var phase = "menu"
var level = 0
var tries = 0
var actor = "Gemma"
var automated = false
var x = 240.0
var facing = 1
var target_x = 850.0
var throw_x = 0.0
var throw_dir = 1
var orb_x = 0.0
var orb_age = -1.0
var dash_age = -1.0
var dash_x = 0.0
var dash_dir = 1
var elapsed = 0.0
var resolve_age = 0.0
var contact_x = 0.0
var impact_angle = 0.0
var ap = 1
var pp = 1
var message = ""
var trace: Array[String] = []
var contacts = 0
func start(auto: bool):
	automated = auto
	level = 0
	tries = 0
	contacts = 0
	trace.clear()
	begin()
func begin():
	tries += 1
	phase = "live"
	actor = "Gemma"
	facing = 1 if level % 2 == 0 else -1
	x = 218.0 if facing == 1 else 902.0
	target_x = 868.0 if facing == 1 else 252.0
	orb_age = -1.0
	dash_age = -1.0
	elapsed = 0.0
	resolve_age = 0.0
	ap = 1
	pp = 1
	message = "Null field online"
func switch_actor():
	if phase != "live" or dash_age >= 0: return
	actor = "G.P. Tee" if actor == "Gemma" else "Gemma"
func action():
	if phase != "live": return
	if actor == "Gemma" and ap == 1:
		ap = 0
		orb_age = 0
		throw_x = x
		throw_dir = facing
		orb_x = x
		message = "Prism released"
		trace.append("Surge Emitter · 1 AP")
	elif actor == "G.P. Tee" and pp == 1:
		pp = 0
		dash_age = 0
		dash_x = x
		dash_dir = facing
		message = "Blind Interval"
func lose(reason: String):
	phase = "miss"
	message = reason
	trace.append(reason)
func advance():
	if phase == "hit":
		if level == 2:
			phase = "finish"
		else:
			level += 1
			begin()
	elif phase == "miss": begin()
func tick(dt: float, axis: float):
	if phase == "hit":
		resolve_age += dt
		if resolve_age >= 1.65: advance()
		return
	if phase != "live": return
	elapsed += dt
	if automated:
		axis = 0
		if ap == 1 and elapsed > 1.05: action()
		elif orb_age > RELEASE + FLIGHT and actor == "Gemma": switch_actor()
		elif actor == "G.P. Tee" and pp == 1 and orb_age > 1.20: action()
	if axis != 0 and dash_age < 0:
		facing = int(sign(axis))
		x = clampf(x + axis*260*dt, 75, 1045)
	if orb_age >= 0:
		orb_age += dt
		var flight = clampf((orb_age-RELEASE)/FLIGHT,0,1)
		orb_x = throw_x + throw_dir*(30+144*flight)
	if dash_age >= 0:
		var previous = x
		dash_age += dt
		x = clampf(dash_x + dash_dir*184*smoothstep(0.11,0.39,dash_age),65,1055)
		if dash_age >= 0.17 and dash_age <= 0.43 and orb_age >= RELEASE+FLIGHT and orb_age <= RELEASE+FLIGHT+WINDOWS[level]:
			var a = previous + dash_dir*10
			var b = x + dash_dir*72
			if orb_x >= minf(a,b) and orb_x <= maxf(a,b) and (target_x-orb_x)*dash_dir > 0:
				contact_x = orb_x
				# The outgoing prism rises as it travels. A closer throw meets the field lower.
				impact_angle = asin(clampf((35.0 - absf(target_x-contact_x)*0.22)/135.0,-0.85,0.85))
				phase = "hit"
				contacts += 1
				message = "Relay connected"
				trace.append("Pursuit Chip · 1 PP · K70 · same target")
				return
		if dash_age >= DASH_TIME:
			lose("Blade missed the suspended prism")
	elif orb_age > RELEASE+FLIGHT+WINDOWS[level]:
		lose("The prism window closed")
	elif elapsed >= STAGE_LIMIT:
		lose("Null field reset")

