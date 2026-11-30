// render/stress.ts firePositions + fireMaterial, per particle: each loops on its own life `t`, rises
// 3.2 m, narrows from a 0.7 m ring, shrinks and cools from yellow to red. Emitter space (local_coords).
shader_type particles;

float rnd(uint index, float salt) {
	return fract(sin(float(index) * 7919.0 + salt * 78.233) * 43758.5453);
}

void process() {
	float t = fract(TIME * (rnd(INDEX, 1.0) * 0.5 + 0.45) + rnd(INDEX, 2.0));
	float angle = rnd(INDEX, 3.0) * TAU + t * 2.0;
	float radius = rnd(INDEX, 4.0) * 0.7 * (1.0 - t * 0.8);
	float heat = 1.0 - t;
	float size = heat * 0.35 + 0.08;
	TRANSFORM = mat4(vec4(size, 0.0, 0.0, 0.0), vec4(0.0, size, 0.0, 0.0), vec4(0.0, 0.0, size, 0.0),
		vec4(cos(angle) * radius, t * 3.2, sin(angle) * radius, 1.0));
	COLOR = vec4(vec3(1.0, heat * 0.7 + 0.15, heat * heat * 0.25) * heat * 0.9, 1.0);
	ACTIVE = true;
}
