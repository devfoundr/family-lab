/* 3D-модель протеза: неподвижный холст под контентом.
   Модель стоит на первом экране, прячется за светлыми разделами и возвращается в сцену «Подход», где поворачивается при прокрутке.
   Позы задаются у разделов: data-m3d="x,y,масштаб,поворот,наклон,крен,прозрачность" (компьютер)
   и data-m3d-m="…" (телефон). x,y — смещение от центра экрана (-1…1), углы в градусах.
   Свой лёгкий просмотрщик на WebGL, без сторонних библиотек. */
(function () {
	var wrap = document.querySelector('[data-model3d]');
	if (!wrap) return;
	var canvas = wrap.querySelector('canvas');
	var root = document.documentElement;
	var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
	var mobileMQ = window.matchMedia('(max-width: 900px)');
	function fail() { root.classList.add('no-3d'); }
	/* при «уменьшить движение» модель только на первом экране, в 3D-сцене — статичная картинка */
	if (reduce) root.classList.add('m3d-static');
	var gl = canvas.getContext('webgl', { antialias: true, alpha: true, premultipliedAlpha: true, powerPreference: 'high-performance' });
	if (!gl || !gl.getExtension('OES_element_index_uint') || typeof DecompressionStream === 'undefined') { fail(); return; }

	var VS = 'attribute vec3 p;attribute vec3 n;uniform mat4 mvp;uniform mat4 mv;uniform vec2 off;varying vec3 vn;varying vec3 vp;' +
		'void main(){vec4 q=mv*vec4(p,1.);vp=q.xyz;vn=normalize(mat3(mv)*n);vec4 c=mvp*vec4(p,1.);c.xy+=off*c.w;gl_Position=c;}';
	/* мягкий студийный свет без контурной подсветки краёв */
	var FS = 'precision highp float;varying vec3 vn;varying vec3 vp;uniform vec3 col;uniform float spec;uniform float wrap;' +
		'void main(){vec3 V=normalize(-vp);float ln=length(vn);vec3 N=ln>1e-5?vn/ln:V;if(!gl_FrontFacing)N=-N;float nv=dot(N,V);if(nv<0.)N=normalize(N-2.*nv*V);' +
		'vec3 L1=normalize(vec3(.35,.8,.6));vec3 L2=normalize(vec3(-.45,.2,.85));nv=max(dot(N,V),0.);' +
		'float d1=max((dot(N,L1)+wrap)/(1.+wrap),0.);float d2=max((dot(N,L2)+wrap)/(1.+wrap),0.);' +
		'float s=pow(max(dot(N,normalize(L1+V)),0.),60.)*spec*smoothstep(.2,.65,nv);' +
		'float hemi=.5+.5*N.y;vec3 amb=mix(vec3(.13,.13,.14),vec3(.32,.31,.30),hemi);' +
		'vec3 c=col*(amb*1.2+d1*vec3(1.,.97,.93)*.85+d2*vec3(.9,.92,.95)*.35)+s*vec3(1.);' +
		'gl_FragColor=vec4(c,1.);}';
	function sh(t, s) { var o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); return o; }
	var prog = gl.createProgram();
	gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
	if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { fail(); return; }
	gl.useProgram(prog);
	var aP = gl.getAttribLocation(prog, 'p'), aN = gl.getAttribLocation(prog, 'n');
	var U = {}; ['mvp', 'mv', 'off', 'col', 'spec', 'wrap'].forEach(function (k) { U[k] = gl.getUniformLocation(prog, k); });
	var looks = {
		base: { col: [0.70, 0.30, 0.33], spec: 0.12, wrap: 0.3 },
		teeth: { col: [0.90, 0.87, 0.80], spec: 0.3, wrap: 0.45 }
	};
	var parts = [], ready = false, center = [0, 0, 0], radius = 1;

	function parse(buf) {
		var dv = new DataView(buf), o = 0, np = dv.getUint32(o, true); o += 4;
		var names = ['base', 'teeth'], lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
		for (var k = 0; k < np; k++) {
			var nv = dv.getUint32(o, true), nt = dv.getUint32(o + 4, true);
			var mn = [dv.getFloat32(o + 8, true), dv.getFloat32(o + 12, true), dv.getFloat32(o + 16, true)], sc = dv.getFloat32(o + 20, true);
			o += 24;
			var q = new Uint16Array(buf, o, nv * 3); o += nv * 6; if (o % 4) o += 4 - (o % 4);
			var idx = new Uint32Array(buf, o, nt * 3); o += nt * 12;
			/* координаты CAD: x — вправо, y — назад (к молярам), z — к жевательной поверхности → экран: x, z, -y */
			var pos = new Float32Array(nv * 3), i;
			for (i = 0; i < nv; i++) {
				var x = mn[0] + q[i * 3] / 65535 * sc, y = mn[1] + q[i * 3 + 1] / 65535 * sc, z = mn[2] + q[i * 3 + 2] / 65535 * sc;
				pos[i * 3] = x; pos[i * 3 + 1] = z; pos[i * 3 + 2] = -y;
				if (x < lo[0]) lo[0] = x; if (z < lo[1]) lo[1] = z; if (-y < lo[2]) lo[2] = -y;
				if (x > hi[0]) hi[0] = x; if (z > hi[1]) hi[1] = z; if (-y > hi[2]) hi[2] = -y;
			}
			var nor = new Float32Array(nv * 3);
			for (var t = 0; t < nt; t++) {
				var a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3;
				var ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
				var vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
				var nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
				nor[a] += nx; nor[a + 1] += ny; nor[a + 2] += nz; nor[b] += nx; nor[b + 1] += ny; nor[b + 2] += nz; nor[c] += nx; nor[c + 1] += ny; nor[c + 2] += nz;
			}
			for (i = 0; i < nv; i++) { var l = Math.hypot(nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2]); if (l < 1e-12) { nor[i * 3 + 1] = 1; continue; } nor[i * 3] /= l; nor[i * 3 + 1] /= l; nor[i * 3 + 2] /= l; }
			var pb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, pb); gl.bufferData(gl.ARRAY_BUFFER, pos, gl.STATIC_DRAW);
			var nb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, nb); gl.bufferData(gl.ARRAY_BUFFER, nor, gl.STATIC_DRAW);
			var ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
			parts.push({ look: looks[names[k]] || looks.teeth, pb: pb, nb: nb, ib: ib, n: nt * 3 });
		}
		center = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2];
		radius = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2;
	}

	/* матрицы 4x4 по столбцам */
	function mul(a, b) { var r = new Float32Array(16); for (var i = 0; i < 4; i++) for (var j = 0; j < 4; j++) { var s = 0; for (var k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k]; r[i * 4 + j] = s; } return r; }
	function persp(f, asp, n, fa) { var t = 1 / Math.tan(f / 2); return new Float32Array([t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (fa + n) / (n - fa), -1, 0, 0, 2 * fa * n / (n - fa), 0]); }
	function rotY(a) { var c = Math.cos(a), s = Math.sin(a); return new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]); }
	function rotX(a) { var c = Math.cos(a), s = Math.sin(a); return new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]); }
	function rotZ(a) { var c = Math.cos(a), s = Math.sin(a); return new Float32Array([c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); }
	function scl(k) { return new Float32Array([k, 0, 0, 0, 0, k, 0, 0, 0, 0, k, 0, 0, 0, 0, 1]); }
	function tr(x, y, z) { return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]); }

	/* позы по разделам */
	var anchors = [], seg = 0;
	function readAnchors() {
		var m = mobileMQ.matches, vh = window.innerHeight;
		anchors = [];
		document.querySelectorAll('[data-m3d]').forEach(function (el) {
			var raw = (m && el.getAttribute('data-m3d-m')) || el.getAttribute('data-m3d');
			var v = raw.split(',').map(Number);
			var r = el.getBoundingClientRect(), top = r.top + window.scrollY;
			/* раздел «в центре экрана» — тогда модель стоит в его позе */
			var at = Math.max(0, top + Math.min(r.height, vh) / 2 - vh / 2);
			if (el.hasAttribute('data-m3d-top')) at = Math.max(0, top - vh * 0.1);
			anchors.push({ at: at, pose: v });
		});
		anchors.sort(function (a, b) { return a.at - b.at; });
	}
	function smooth(t) { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); }
	function targetPose(sy) {
		if (!anchors.length) return [0.4, 0, 1, 0, 30, 0, 1];
		if (sy <= anchors[0].at) { seg = 0; return anchors[0].pose.slice(); }
		for (var i = 0; i < anchors.length - 1; i++) {
			var a = anchors[i], b = anchors[i + 1];
			if (sy < b.at) {
				/* в начале и в конце участка модель «держит» позу, посередине — перелетает */
				var t = smooth(((sy - a.at) / (b.at - a.at) - 0.18) / 0.64);
				seg = t < 0.5 ? i : i + 1;
				return a.pose.map(function (v, k) { return v + (b.pose[k] - v) * t; });
			}
		}
		seg = anchors.length - 1;
		return anchors[anchors.length - 1].pose.slice();
	}

	/* мышь, перетаскивание на первом экране */
	var mx = 0, my = 0, smx = 0, smy = 0, dragYaw = 0, dragPitch = 0, dragging = false, lx = 0, ly = 0, lt = 0, vYaw = 0, dragSeg = -1;
	window.addEventListener('pointermove', function (e) {
		if (e.pointerType === 'mouse') { mx = e.clientX / window.innerWidth * 2 - 1; my = e.clientY / window.innerHeight * 2 - 1; }
		if (dragging) {
			var dx = (e.clientX - lx) * 0.45, now = performance.now(), dtm = Math.max(8, now - lt);
			dragYaw += dx; dragPitch = Math.max(-40, Math.min(40, dragPitch + (e.clientY - ly) * 0.25));
			vYaw = vYaw * 0.5 + (dx / dtm * 1000) * 0.5; lx = e.clientX; ly = e.clientY; lt = now;
		}
	}, { passive: true });
	document.addEventListener('mouseleave', function () { mx = my = 0; });
	var grabs = document.querySelectorAll('.m3d-grab');
	if (grabs.length) {
		grabs.forEach(function (g) { g.addEventListener('pointerdown', function (e) { dragging = true; vYaw = 0; dragSeg = seg; lx = e.clientX; ly = e.clientY; lt = performance.now(); root.classList.add('m3d-grabbing'); }); });
		window.addEventListener('pointerup', function () { if (performance.now() - lt > 90) vYaw = 0; dragging = false; root.classList.remove('m3d-grabbing'); });
		window.addEventListener('pointercancel', function () { dragging = false; root.classList.remove('m3d-grabbing'); });
	}

	var cur = null, last = 0, clock = 0, running = false;
	function resize() {
		var dpr = Math.min(window.devicePixelRatio || 1, mobileMQ.matches ? 1.6 : 1.5);
		var w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
		if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
	}
	function frame(now) {
		if (!running) return;
		var dt = Math.min(0.05, (now - last) / 1000 || 0.016); last = now; clock += dt;
		var sy = window.scrollY, tp;
		if (reduce) { tp = anchors.length ? anchors[0].pose.slice() : [0.4, 0, 1, 0, 30, 0, 1]; tp[6] *= Math.max(0, 1 - sy / (window.innerHeight * 0.8)); }
		else {
			tp = targetPose(sy);
			tp[3] += Math.sin(clock * 0.45) * 7 + dragYaw;
			tp[4] += Math.sin(clock * 0.33) * 2.5 + dragPitch;
			tp[5] += Math.sin(clock * 0.27) * 1.5;
		}
		/* после отпускания модель докручивается по инерции и остаётся в новом положении */
		if (!dragging && vYaw) { dragYaw += vYaw * dt; vYaw *= Math.exp(-dt * 3.5); if (Math.abs(vYaw) < 1) vYaw = 0; }
		/* поворот, заданный рукой, держится, пока человек в этом разделе; при переходе к другому разделу плавно уходит */
		if (!dragging && seg !== dragSeg && (dragYaw || dragPitch)) {
			var fz = Math.exp(-dt * 2.2); dragYaw *= fz; dragPitch *= fz; vYaw = 0;
			if (Math.abs(dragYaw) < 0.2 && Math.abs(dragPitch) < 0.2) dragYaw = dragPitch = 0;
		}
		var km = 1 - Math.exp(-dt * 3); smx += (mx - smx) * km; smy += (my - smy) * km;
		if (!reduce) { tp[0] += smx * 0.025; tp[1] -= smy * 0.02; tp[3] += smx * 10; tp[4] += smy * 5; }
		if (!cur) cur = tp.slice();
		var k = 1 - Math.exp(-dt * 5.5);
		for (var i = 0; i < 7; i++) cur[i] += (tp[i] - cur[i]) * k;
		canvas.style.opacity = Math.max(0, Math.min(1, cur[6])).toFixed(3);
		resize();
		gl.viewport(0, 0, canvas.width, canvas.height);
		gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST);
		if (cur[6] > 0.01) {
			var asp = canvas.width / canvas.height, fov = 0.5, D = 10, half = D * Math.tan(fov / 2);
			var kk = 0.5 * Math.min(half, half * asp) / radius * cur[2];
			var d2r = Math.PI / 180;
			var model = mul(scl(kk), mul(rotZ(cur[5] * d2r), mul(rotX(cur[4] * d2r), mul(rotY(cur[3] * d2r), tr(-center[0], -center[1], -center[2])))));
			var mv = mul(tr(0, 0, -D), model);
			var mvp = mul(persp(fov, asp, 5, 15), mv);
			gl.uniformMatrix4fv(U.mvp, false, mvp); gl.uniformMatrix4fv(U.mv, false, mv); gl.uniform2f(U.off, cur[0], cur[1]);
			lastMVP = mvp;
			parts.forEach(function (pt, pi) {
				if (pt.look === looks.base) { gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(0.6, 1); } else gl.disable(gl.POLYGON_OFFSET_FILL);
				gl.uniform3fv(U.col, pt.look.col); gl.uniform1f(U.spec, pt.look.spec); gl.uniform1f(U.wrap, pt.look.wrap);
				gl.bindBuffer(gl.ARRAY_BUFFER, pt.pb); gl.enableVertexAttribArray(aP); gl.vertexAttribPointer(aP, 3, gl.FLOAT, false, 0, 0);
				gl.bindBuffer(gl.ARRAY_BUFFER, pt.nb); gl.enableVertexAttribArray(aN); gl.vertexAttribPointer(aN, 3, gl.FLOAT, false, 0, 0);
				gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, pt.ib); gl.drawElements(gl.TRIANGLES, pt.n, gl.UNSIGNED_INT, 0);
			});
		}
		updatePins(cur[6]);
		requestAnimationFrame(frame);
	}

	/* метки на зубах: точка в координатах модели → место на экране */
	var lastMVP = null;
	function project(p) {
		var m = lastMVP; if (!m) return null;
		var cx = m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], cy = m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], cw = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
		var nx = cx / cw + cur[0], ny = cy / cw + cur[1];
		return [(nx + 1) / 2 * canvas.clientWidth, (1 - ny) / 2 * canvas.clientHeight];
	}
	var pinStage = document.querySelector('[data-pins]'), pinSec = pinStage && pinStage.closest('section');
	var pinItems = pinStage ? [].slice.call(pinStage.querySelectorAll('[data-pin]')) : [];
	var pinDot = pinStage && pinStage.querySelector('.pin'), pinPath = pinStage && pinStage.querySelector('.pin-line path');
	var pinStep = -1;
	function updatePins(op) {
		if (!pinStage || !pinItems.length || !pinDot) return;
		var vh = window.innerHeight, sr = pinSec.getBoundingClientRect(), n = pinItems.length;
		var prog = -sr.top / vh, step = Math.max(0, Math.min(n - 1, Math.round(prog)));
		if (step !== pinStep) { pinStep = step; pinItems.forEach(function (it, i) { it.classList.toggle('is-active', i === step); }); }
		/* метка видна, только когда модель стоит в позе шага, а не перелетает */
		var d = Math.abs(prog - step), vis = (1 - smooth((d - 0.06) / 0.12)) * Math.max(0, Math.min(1, op));
		var pt = project(pinItems[step].getAttribute('data-pin').split(',').map(Number));
		if (!pt || vis < 0.01) { pinDot.style.opacity = 0; if (pinPath) pinPath.style.opacity = 0; return; }
		var st = pinStage.getBoundingClientRect(), x = pt[0] - st.left, y = pt[1] - st.top;
		pinDot.style.transform = 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px)';
		pinDot.style.opacity = vis.toFixed(3);
		if (pinPath && !mobileMQ.matches) {
			var ir = pinItems[step].getBoundingClientRect(), ix = ir.left - st.left - 18, iy = ir.top - st.top + ir.height / 2, ex = ix - 64;
			pinPath.setAttribute('d', ex > x + 10 ? 'M' + x.toFixed(1) + ' ' + y.toFixed(1) + 'L' + ex.toFixed(1) + ' ' + iy.toFixed(1) + 'L' + ix.toFixed(1) + ' ' + iy.toFixed(1) : 'M' + x.toFixed(1) + ' ' + y.toFixed(1) + 'L' + ix.toFixed(1) + ' ' + iy.toFixed(1));
			pinPath.style.opacity = vis.toFixed(3);
		}
	}
	function start() { if (!running && ready && !document.hidden) { running = true; last = performance.now(); requestAnimationFrame(frame); } }
	function stop() { running = false; }
	document.addEventListener('visibilitychange', function () { document.hidden ? stop() : start(); });
	var rt; function relayout() { clearTimeout(rt); rt = setTimeout(readAnchors, 120); }
	window.addEventListener('resize', relayout); window.addEventListener('load', readAnchors);
	if (mobileMQ.addEventListener) mobileMQ.addEventListener('change', readAnchors);
	if ('ResizeObserver' in window) new ResizeObserver(relayout).observe(document.body);

	/* модель сжата gzip — распаковываем в браузере */
	function gunzip(buf) {
		var u = new Uint8Array(buf, 0, 2);
		if (u[0] !== 0x1f || u[1] !== 0x8b) return Promise.resolve(buf);
		return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
	}
	fetch(wrap.getAttribute('data-src')).then(function (r) { if (!r.ok) throw 0; return r.arrayBuffer(); }).then(gunzip).then(function (b) {
		parse(b); readAnchors(); ready = true; root.classList.add('m3d-ready'); start();
	}).catch(fail);
	window.__model3d = { ready: function () { return ready; }, pose: function () { return cur; }, project: project };
})();
