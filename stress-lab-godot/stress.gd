# The ThreeNative stress lab (`stress-lab/src/scenes/Stress.ts`, `?stress`, the `real` preset) in stock
# Godot 4.7. Same numbers as Stress.ts: the seeded random (createRandom(4242), an LCG) and its call order,
# the world in metres, the layer counts and every colour from `src/render/stress.ts`. three.js and Godot
# are both Y up, right-handed and in metres, and Euler XYZ is Rx * Ry * Rz in both: no conversion.
#
# Environment (tools/run.py sets it):
#   TN_STRESS_MODE     measure: settle, profile, write TN_STRESS_OUT (.csv + .meta.json), quit
#                      capture: orbit to second TN_STRESS_FREEZE, hold, shoot TN_STRESS_OUT (.png) at +3 s, quit
#                      play:    run until closed
#   TN_STRESS_ASSETS   folder with stress-meshes.gltf and mannequin.glb
#   TN_STRESS_UNCAPPED 1 turns vsync off
extends Node3D

const COUNTS := {"trees": 4000, "rocks": 6000, "houses": 120, "props": 600, "crowd": 120, "bodies": 300,
	"fires": 12, "firePerEmitter": 1500, "lights": 16}
const WORLD := 180.0
const TOWN := 45.0
const ORBIT := {"radius": 70.0, "height": 24.0, "seconds": 40.0}
const BODY_SIZE := 0.6
const DROP_EVERY := 8.0
const SUN_DIRECTION := Vector3(0.555, 0.742, 0.38)  # render/sky.ts, toward the sun
# three.js light units read as Godot energy / PI: Godot multiplies a non-physical energy by PI, three does not.
const SUN_LUX := 6.0
const SUN_COLOR := Color(1.0, 0.95, 0.88)
const TORCH := {"color": Color(1.0, 0x9A / 255.0, 0x4A / 255.0), "candela": 30.0, "range": 14.0}
const LOOK := {
	"Ground": [0x5D6B3A, 0.95], "Trunk": [0x5A4030, 0.9], "Canopy": [0x2F5A2A, 0.8], "Rock": [0x7C7A74, 0.85],
	"Wall": [0xC9B99A, 0.9], "Roof": [0x8A3B2C, 0.7], "Body": [0xB07A3A, 0.7],
}
const WINDOW_FRAMES := 120

var mode := OS.get_environment("TN_STRESS_MODE")
var out_path := OS.get_environment("TN_STRESS_OUT")
var settle := float(OS.get_environment("TN_STRESS_SETTLE")) if OS.has_environment("TN_STRESS_SETTLE") else 60.0
var profile := float(OS.get_environment("TN_STRESS_PROFILE")) if OS.has_environment("TN_STRESS_PROFILE") else 15.0
var freeze := float(OS.get_environment("TN_STRESS_FREEZE")) if OS.has_environment("TN_STRESS_FREEZE") else 10.0

var state := 4242
var camera: Camera3D
var walkers: Array = []
var bodies: Array[RigidBody3D] = []
var time := 0.0
var since_drop := 0.0
var wall_start := 0
var last_usec := 0
var physics_usec := 0  # the first physics step of this main-loop iteration, 0 when none ran
var process_usec := 0
var pre_draw_usec := 0
var step := "settle"
var mark := 0.0
var rows: PackedStringArray = []
var built := {}


func random() -> float:
	state = (1664525 * state + 1013904223) & 0xFFFFFFFF
	return float(state) / 4294967296.0


func spot(avoid_town: bool) -> Vector2:
	while true:
		var x := (random() * 2.0 - 1.0) * WORLD
		var z := (random() * 2.0 - 1.0) * WORLD
		if not avoid_town or absf(x) > TOWN or absf(z) > TOWN:
			return Vector2(x, z)
	return Vector2.ZERO


func xform(position: Vector3, rotation: Vector3 = Vector3.ZERO, scale: Vector3 = Vector3.ONE) -> Transform3D:
	return Transform3D(Basis.from_euler(rotation, EULER_ORDER_XYZ).scaled_local(scale), position)


func lit(color: Color, roughness: float) -> StandardMaterial3D:
	var material := StandardMaterial3D.new()
	material.albedo_color = color
	material.roughness = roughness
	material.metallic = 0.0
	return material


## three.js Color.setHSL: HSL in sRGB, which is what a Godot albedo colour is.
func hsl(h: float, s: float, l: float) -> Color:
	var q := l * (1.0 + s) if l <= 0.5 else l + s - l * s
	var p := 2.0 * l - q
	var hue := func(t: float) -> float:
		t = fposmod(t, 1.0)
		if t < 1.0 / 6.0: return p + (q - p) * 6.0 * t
		if t < 0.5: return q
		if t < 2.0 / 3.0: return p + (q - p) * 6.0 * (2.0 / 3.0 - t)
		return p
	return Color(hue.call(h + 1.0 / 3.0), hue.call(h), hue.call(h - 1.0 / 3.0))


func load_gltf(path: String) -> Node:
	var document := GLTFDocument.new()
	var gltf := GLTFState.new()
	var error := document.append_from_file(path, gltf)
	if error != OK:
		push_error("TNSTRESS cannot read %s (%s)" % [path, error_string(error)])
		get_tree().quit(1)
		return null
	return document.generate_scene(gltf)


func multimesh(mesh: Mesh, material: Material, transforms: Array[Transform3D], shadow := true) -> void:
	var multi := MultiMesh.new()
	multi.transform_format = MultiMesh.TRANSFORM_3D
	multi.mesh = mesh
	multi.instance_count = transforms.size()
	for i in transforms.size():
		multi.set_instance_transform(i, transforms[i])
	var node := MultiMeshInstance3D.new()
	node.multimesh = multi
	node.material_override = material
	node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON if shadow else GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(node)


func mesh_node(mesh: Mesh, material: Material, transform: Transform3D, parent: Node3D = self) -> MeshInstance3D:
	var node := MeshInstance3D.new()
	node.mesh = mesh
	node.material_override = material
	node.transform = transform
	parent.add_child(node)
	return node


func _ready() -> void:
	var assets := OS.get_environment("TN_STRESS_ASSETS")
	if OS.get_environment("TN_STRESS_UNCAPPED") == "1":
		DisplayServer.window_set_vsync_mode(DisplayServer.VSYNC_DISABLED)
		Engine.max_fps = 0
	get_viewport().msaa_3d = Viewport.MSAA_4X
	RenderingServer.viewport_set_measure_render_time(get_viewport().get_viewport_rid(), true)

	var library := load_gltf(assets.path_join("stress-meshes.gltf"))
	var mesh := {}
	for name in ["Ground", "Trunk", "Canopy", "Rock", "House", "Roof", "Crate", "Barrel", "FireQuad"]:
		var found := library.find_child(name, true, false) as MeshInstance3D
		if found == null:
			push_error("TNSTRESS stress-meshes.gltf has no mesh %s" % name)
			get_tree().quit(1)
			return
		mesh[name] = found.mesh
	library.free()
	var mat := {}
	for name in LOOK:
		mat[name] = lit(Color.hex((LOOK[name][0] << 8) | 0xFF), LOOK[name][1])

	setup_look()

	mesh_node(mesh["Ground"], mat["Ground"], xform(Vector3.ZERO, Vector3.ZERO, Vector3(WORLD * 2, 1, WORLD * 2))) \
		.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	var floor := StaticBody3D.new()
	var floor_shape := CollisionShape3D.new()
	floor_shape.shape = BoxShape3D.new()
	floor_shape.shape.size = Vector3(WORLD * 2, 1, WORLD * 2)
	floor.add_child(floor_shape)
	floor.position.y = -0.5
	add_child(floor)

	var trunks: Array[Transform3D] = []
	var canopies: Array[Transform3D] = []
	for i in COUNTS.trees:
		var at := spot(true)
		var height := 5.0 + random() * 7.0
		var spin := random() * PI * 2.0
		trunks.append(xform(Vector3(at.x, 0, at.y), Vector3(0, spin, 0), Vector3(1, height * 0.45, 1)))
		canopies.append(xform(Vector3(at.x, height * 0.3, at.y), Vector3(0, spin, 0),
			Vector3(height * 0.28, height * 0.75, height * 0.28)))
	multimesh(mesh["Trunk"], mat["Trunk"], trunks)
	multimesh(mesh["Canopy"], mat["Canopy"], canopies)
	built.trees = trunks.size()

	var rocks: Array[Transform3D] = []
	for i in COUNTS.rocks:
		var at := spot(false)
		var s := 0.3 + random() * 1.6
		var rx := random() * 3.0
		var ry := random() * 3.0
		rocks.append(xform(Vector3(at.x, s * 0.2, at.y), Vector3(rx, ry, 0), Vector3(s, s * 0.7, s)))
	multimesh(mesh["Rock"], mat["Rock"], rocks)
	built.rocks = rocks.size()

	var columns := ceili(sqrt(COUNTS.houses))
	for i in COUNTS.houses:
		var w := 4.0 + random() * 4.0
		var h := 3.0 + random() * 4.0
		var span := float(columns - 1) if columns > 1 else 1.0
		var cx := (float(i % columns) / span - 0.5) * TOWN * 1.8
		var cz := (float(i / columns) / span - 0.5) * TOWN * 1.8
		var hx := cx + (random() - 0.5) * 3.0
		var hz := cz + (random() - 0.5) * 3.0
		var house := Node3D.new()
		house.position = Vector3(hx, 0, hz)
		house.rotation.y = floorf(random() * 4.0) * (PI / 2.0)
		add_child(house)
		mesh_node(mesh["House"], mat["Wall"], xform(Vector3.ZERO, Vector3.ZERO, Vector3(w, h, w * 0.8)), house)
		mesh_node(mesh["Roof"], mat["Roof"], xform(Vector3(0, h, 0), Vector3.ZERO, Vector3(w * 0.9, w * 0.5, w * 0.75)), house)
	built.houses = COUNTS.houses

	for i in COUNTS.props:
		var material := lit(hsl(fmod(i * 0.137, 1.0), 0.45, 0.45), 0.6 + (i % 5) * 0.06)
		var s := 0.5 + random() * 0.6
		var x := (random() * 2.0 - 1.0) * TOWN
		var z := (random() * 2.0 - 1.0) * TOWN
		var turn := random() * PI
		mesh_node(mesh["Crate"] if i % 2 == 0 else mesh["Barrel"], material,
			xform(Vector3(x, s / 2.0, z), Vector3(0, turn, 0), Vector3(s, s, s)))
	built.props = COUNTS.props

	var mannequin := load_gltf(assets.path_join("mannequin.glb")) as Node3D
	var player := mannequin.find_children("*", "AnimationPlayer", true, false)[0] as AnimationPlayer
	player.get_animation("Walk_Loop").loop_mode = Animation.LOOP_LINEAR
	for i in COUNTS.crowd:
		var holder := Node3D.new()
		var character := mannequin.duplicate() as Node3D
		holder.add_child(character)
		add_child(holder)
		(character.find_children("*", "AnimationPlayer", true, false)[0] as AnimationPlayer).play("Walk_Loop")
		var radius := 6.0 + random() * (TOWN - 8.0)
		var speed := 1.2 + random() * 0.4
		var phase := random() * PI * 2.0
		walkers.append({"holder": holder, "radius": radius, "speed": speed, "phase": phase})
	mannequin.free()
	built.crowd = walkers.size()

	var box := BoxShape3D.new()
	box.size = Vector3.ONE * BODY_SIZE
	for i in COUNTS.bodies:
		var body := RigidBody3D.new()
		body.mass = 4.0
		var shape := CollisionShape3D.new()
		shape.shape = box
		body.add_child(shape)
		mesh_node(mesh["Crate"], mat["Body"], xform(Vector3.ZERO, Vector3.ZERO, Vector3.ONE * BODY_SIZE), body)
		add_child(body)
		bodies.append(body)
	drop_bodies(true)
	built.bodies = bodies.size()

	var count: int = max(COUNTS.fires, COUNTS.lights)
	var rings: Array[Vector2] = []
	for i in count:
		var angle := float(i) / count * PI * 2.0
		rings.append(Vector2(cos(angle), sin(angle)) * TOWN * 0.7)
	var process := ShaderMaterial.new()
	process.shader = load("res://fire_process.gdshader")
	var draw := ShaderMaterial.new()
	draw.shader = load("res://fire_draw.gdshader")
	var quad := QuadMesh.new()
	quad.material = draw
	for i in COUNTS.fires:
		var fire := GPUParticles3D.new()
		fire.amount = COUNTS.firePerEmitter
		fire.lifetime = 1.0
		fire.fixed_fps = 0
		fire.interpolate = false
		fire.local_coords = true
		fire.process_material = process
		fire.draw_pass_1 = quad
		fire.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		fire.visibility_aabb = AABB(Vector3(-1, -0.5, -1), Vector3(2, 4.5, 2))
		fire.position = Vector3(rings[i].x, 0, rings[i].y)
		add_child(fire)
	built.particles = COUNTS.fires * COUNTS.firePerEmitter
	for i in COUNTS.lights:
		var torch := OmniLight3D.new()
		torch.light_color = TORCH.color
		torch.light_energy = TORCH.candela / PI
		torch.omni_range = TORCH.range
		torch.omni_attenuation = 2.0  # inverse square with three's range window, as PointLight(decay 2)
		torch.shadow_enabled = false
		torch.position = Vector3(rings[i].x, 2.5, rings[i].y)
		add_child(torch)
	built.lights = COUNTS.lights

	camera = Camera3D.new()
	camera.fov = 60.0  # vertical, as PerspectiveCamera(60)
	camera.near = 0.1
	camera.far = 600.0
	add_child(camera)
	camera.make_current()
	wall_start = Time.get_ticks_msec()
	get_tree().physics_frame.connect(func(): if physics_usec == 0: physics_usec = Time.get_ticks_usec())
	get_tree().process_frame.connect(func(): process_usec = Time.get_ticks_usec())
	RenderingServer.frame_pre_draw.connect(func(): pre_draw_usec = Time.get_ticks_usec())
	print("TNSTRESS built ", JSON.stringify(built), " random ", state)


func setup_look() -> void:
	# The ThreeNative `high` tier as Godot spells it: filmic curve, metered auto exposure, a glow above white,
	# ambient occlusion, screen-space indirect light (Epic's screen probe gather) and 4x MSAA (_ready).
	# ThreeNative's GPU sky is an atmosphere with clouds; Godot has no stock clouds, so a clear procedural sky in
	# its blues stands in. The sky lights the scene (ambient and reflections) in both engines.
	var sky_material := ProceduralSkyMaterial.new()
	sky_material.sky_top_color = Color(0.24, 0.42, 0.74)
	sky_material.sky_horizon_color = Color(0.66, 0.74, 0.86)
	# Past the 180 m ground the camera sees under the horizon: ThreeNative's atmosphere is blue there, not grey.
	sky_material.ground_horizon_color = Color(0.36, 0.46, 0.70)
	sky_material.ground_bottom_color = Color(0.20, 0.30, 0.58)
	var sky := Sky.new()
	sky.sky_material = sky_material
	var env := Environment.new()
	env.background_mode = Environment.BG_SKY
	env.sky = sky
	env.ambient_light_source = Environment.AMBIENT_SOURCE_SKY
	env.reflected_light_source = Environment.REFLECTION_SOURCE_SKY
	env.tonemap_mode = Environment.TONE_MAPPER_FILMIC
	env.glow_enabled = true
	env.glow_hdr_threshold = 1.0
	env.ssao_enabled = true
	env.ssil_enabled = true
	var world := WorldEnvironment.new()
	world.environment = env
	var attributes := CameraAttributesPractical.new()
	attributes.auto_exposure_enabled = true
	world.camera_attributes = attributes
	add_child(world)

	var sun := DirectionalLight3D.new()
	sun.light_color = SUN_COLOR
	sun.light_energy = SUN_LUX / PI
	sun.shadow_enabled = true
	# Stress.ts's VirtualShadowNode clip extents are 16, 48 and 160 m at 2048² each. Godot 4 has no three-split
	# mode, so it draws four 2048² cascades in its 4096² atlas (16, 48, 96, 160 m): one more shadow pass than
	# ThreeNative, which the split shadow draw and triangle counts show.
	sun.directional_shadow_mode = DirectionalLight3D.SHADOW_PARALLEL_4_SPLITS
	sun.directional_shadow_max_distance = 160.0
	sun.directional_shadow_split_1 = 16.0 / 160.0
	sun.directional_shadow_split_2 = 48.0 / 160.0
	sun.directional_shadow_split_3 = 96.0 / 160.0
	add_child(sun)
	sun.look_at_from_position(SUN_DIRECTION.normalized() * 30.0, Vector3.ZERO, Vector3.UP)


func drop_bodies(first := false) -> void:
	for i in bodies.size():
		var pile := i % 6
		var at := Vector3(cos(pile) * 12.0 + random() * 3.0, 4.0 + (i / 6.0) * 0.7, sin(pile) * 12.0 + random() * 3.0)
		var body := bodies[i]
		if first:
			body.position = at
			continue
		var xf := body.global_transform
		xf.origin = at
		PhysicsServer3D.body_set_state(body.get_rid(), PhysicsServer3D.BODY_STATE_TRANSFORM, xf)
		PhysicsServer3D.body_set_state(body.get_rid(), PhysicsServer3D.BODY_STATE_LINEAR_VELOCITY, Vector3.ZERO)


func _process(dt: float) -> void:
	time += dt
	var clock := minf(time, freeze) if mode == "capture" else time
	var orbit := clock / ORBIT.seconds * PI * 2.0
	camera.position = Vector3(cos(orbit) * ORBIT.radius, ORBIT.height + sin(orbit * 2.0) * 4.0, sin(orbit) * ORBIT.radius)
	camera.look_at(Vector3(0, 2, 0))
	for walker in walkers:
		var angle: float = walker.phase + clock * walker.speed / walker.radius
		walker.holder.position = Vector3(cos(angle) * walker.radius, 0, sin(angle) * walker.radius)
		walker.holder.rotation.y = -angle
	since_drop += dt
	if since_drop > DROP_EVERY:
		since_drop = 0.0
		drop_bodies()
	var wall := (Time.get_ticks_msec() - wall_start) / 1000.0
	if mode == "measure":
		measure(wall)
	elif mode == "capture":
		capture(wall)


func measure(wall: float) -> void:
	if step == "settle" and wall >= settle:
		step = "profile"
		mark = wall
		rows.append("FrameTime,GameThreadTime,RenderThreadTime,GPUTime,CpuTime,MainDraws,ShadowDraws,MainPrims,ShadowPrims")
		RenderingServer.frame_post_draw.connect(sample)
	elif step == "profile" and wall >= mark + profile:
		RenderingServer.frame_post_draw.disconnect(sample)
		finish()


## One row per drawn frame. Godot runs physics, scripts and rendering in series on the main thread, so the CPU
## frame is the main-loop time before the draw (physics steps, then process) plus the renderer's own CPU time.
## Performance.TIME_PROCESS is a per-second maximum, so the main-loop time is stamped from the tree's signals.
func sample() -> void:
	var now := Time.get_ticks_usec()
	var vp := get_viewport().get_viewport_rid()
	var game := (pre_draw_usec - (physics_usec if physics_usec > 0 else process_usec)) / 1000.0
	var render := RenderingServer.viewport_get_measured_render_time_cpu(vp) + RenderingServer.get_frame_setup_time_cpu()
	var info := func(kind: int, what: int) -> int: return RenderingServer.viewport_get_render_info(vp, kind, what)
	if last_usec > 0:
		rows.append("%.4f,%.4f,%.4f,%.4f,%.4f,%d,%d,%d,%d" % [(now - last_usec) / 1000.0, game, render,
			RenderingServer.viewport_get_measured_render_time_gpu(vp), game + render,
			info.call(RenderingServer.VIEWPORT_RENDER_INFO_TYPE_VISIBLE, RenderingServer.VIEWPORT_RENDER_INFO_DRAW_CALLS_IN_FRAME),
			info.call(RenderingServer.VIEWPORT_RENDER_INFO_TYPE_SHADOW, RenderingServer.VIEWPORT_RENDER_INFO_DRAW_CALLS_IN_FRAME),
			info.call(RenderingServer.VIEWPORT_RENDER_INFO_TYPE_VISIBLE, RenderingServer.VIEWPORT_RENDER_INFO_PRIMITIVES_IN_FRAME),
			info.call(RenderingServer.VIEWPORT_RENDER_INFO_TYPE_SHADOW, RenderingServer.VIEWPORT_RENDER_INFO_PRIMITIVES_IN_FRAME)])
	last_usec = now
	physics_usec = 0


func capture(wall: float) -> void:
	if step == "settle" and time >= freeze:
		step = "hold"
		mark = wall
	elif step == "hold" and wall >= mark + 3.0:
		get_viewport().get_texture().get_image().save_png(out_path)
		finish()


func finish() -> void:
	step = "done"
	if mode == "measure":
		var csv := FileAccess.open(out_path, FileAccess.WRITE)
		csv.store_string("\n".join(rows) + "\n")
		csv.close()
		var meta := FileAccess.open(out_path.get_basename() + ".meta.json", FileAccess.WRITE)
		meta.store_string(JSON.stringify({"built": built, "randomState": state, "adapter": RenderingServer.get_video_adapter_name(),
			"godot": Engine.get_version_info().string, "viewport": "%dx%d" % [get_viewport().size.x, get_viewport().size.y]}, " "))
		meta.close()
	print("TNSTRESS done ", mode)
	get_tree().quit()
