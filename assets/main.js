(function () {
	var $ = function (s, c) { return (c || document).querySelector(s); };
	var $$ = function (s, c) { return [].slice.call((c || document).querySelectorAll(s)); };

	var t = $('.menu-toggle'), n = $('#nav');
	if (t && n) {
		t.addEventListener('click', function () {
			var s = n.classList.toggle('open');
			t.setAttribute('aria-expanded', s ? 'true' : 'false');
		});
		n.addEventListener('click', function (e) {
			if (e.target.tagName === 'A') { n.classList.remove('open'); t.setAttribute('aria-expanded', 'false'); }
		});
	}

	var links = $$('.main-nav a[href*="#"]'), map = {};
	links.forEach(function (a) { var id = a.getAttribute('href').split('#')[1]; if (id) map[id] = a; });
	if ('IntersectionObserver' in window) {
		var io = new IntersectionObserver(function (es) {
			es.forEach(function (e) {
				if (!e.isIntersecting) return;
				links.forEach(function (a) { a.removeAttribute('aria-current'); });
				if (map[e.target.id]) map[e.target.id].setAttribute('aria-current', 'true');
			});
		}, { rootMargin: '-45% 0px -50% 0px' });
		Object.keys(map).concat('top').forEach(function (id) { var s = document.getElementById(id); if (s) io.observe(s); });
	}

	var bar = $('.mbar');
	if (bar && 'IntersectionObserver' in window) {
		var seen = {};
		var hb = new IntersectionObserver(function (es) {
			es.forEach(function (e) { seen[e.target.id || 'foot'] = e.isIntersecting; });
			bar.classList.toggle('off', !!(seen.contact || seen.foot));
		});
		var c = document.getElementById('contact'), ft = $('.site-footer');
		if (c) hb.observe(c);
		if (ft) { ft.id = ft.id || 'foot'; hb.observe(ft); }
	}

	var f = $('#lead-form'), autoMsg = '';
	$$('[data-topic]').forEach(function (a) {
		a.addEventListener('click', function () {
			if (!f) return;
			if (f.elements.topic) f.elements.topic.value = a.dataset.topic;
			var m = f.elements.message;
			/* если человек уже сам что-то написал — не трогаем; иначе подставляем (или меняем) пометку об услуге */
			if (m.value && m.value !== autoMsg) return;
			autoMsg = a.dataset.note ? 'Интересует: ' + a.dataset.note : '';
			m.value = autoMsg;
		});
	});

	document.addEventListener('click', function (e) {
		var g = e.target.closest && e.target.closest('[data-goal]');
		if (g && window.ym && window.dlYm) window.ym(window.dlYm, 'reachGoal', g.dataset.goal);
	});

	if (!f) return;
	var ph = f.elements.phone;

	/* 10 цифр номера без кода страны. Понимает +7…, 8…, 7… */
	function digits(v) {
		var d = v.replace(/\D/g, '');
		if (/^\s*\+\s*7/.test(v) || /^[78]/.test(d)) d = d.slice(1);
		return d.slice(0, 10);
	}
	ph.addEventListener('input', function (e) {
		/* при стирании не переформатируем — иначе нельзя удалить скобку или дефис */
		if (e.inputType && e.inputType.indexOf('delete') === 0) return;
		var d = digits(ph.value);
		if (!d) { ph.value = /\d/.test(ph.value) ? '+7 (' : ph.value.replace(/[^+]/g, ''); return; }
		var s = '+7 (' + d.slice(0, 3);
		if (d.length >= 3) s += ') ' + d.slice(3, 6);
		if (d.length >= 6) s += '-' + d.slice(6, 8);
		if (d.length >= 8) s += '-' + d.slice(8, 10);
		ph.value = s;
	});

	function setErr(id, input, msg) {
		var e = $('#e-' + id);
		if (msg) { e.textContent = msg; e.hidden = false; if (input) input.setAttribute('aria-invalid', 'true'); }
		else { e.hidden = true; if (input) input.removeAttribute('aria-invalid'); }
		return !msg;
	}
	function validate() {
		var bad = [];
		if (!setErr('name', f.elements.name, f.elements.name.value.trim() ? '' : 'Укажите, как к вам обращаться.')) bad.push(f.elements.name);
		if (!setErr('phone', ph, digits(ph.value).length === 10 ? '' : 'Введите номер полностью, например +7 (912) 345-67-89.')) bad.push(ph);
		if (!setErr('consent', f.elements.consent, f.elements.consent.checked ? '' : 'Нужно согласие на обработку персональных данных.')) bad.push(f.elements.consent);
		if (bad.length) bad[0].focus();
		return !bad.length;
	}
	function done() {
		f.hidden = true;
		var s = $('#success'); s.hidden = false; s.focus();
		s.scrollIntoView({ block: 'center' });
	}
	f.addEventListener('submit', function (e) {
		e.preventDefault();
		var box = $('#form-error'); box.hidden = true;
		if (!validate()) return;
		if (f.dataset.demo) { done(); return; }
		var btn = f.querySelector('[type=submit]'); btn.disabled = true;
		var fd = new FormData(f); fd.append('ajax', '1');
		fetch(f.action, { method: 'POST', body: fd })
			.then(function (r) { return r.json(); })
			.then(function (j) {
				if (j.ok) { if (window.ym && window.dlYm) window.ym(window.dlYm, 'reachGoal', 'form'); done(); }
				else { btn.disabled = false; box.textContent = j.message || 'Не получилось отправить.'; box.hidden = false; box.scrollIntoView({ block: 'center' }); }
			})
			.catch(function () { btn.disabled = false; box.textContent = 'Нет связи с сервером. Позвоните нам, пожалуйста.'; box.hidden = false; });
	});
})();
/* Появление блоков при прокрутке */
(function () {
	var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
	/* в сетках — по очереди, остальное — целиком */
	var groups = '.srv-list,.pillars,.mosaic,.steps,.faq';
	document.querySelectorAll(groups).forEach(function (g) {
		Array.prototype.forEach.call(g.children, function (c, i) { c.setAttribute('data-reveal', ''); c.style.setProperty('--d', (Math.min(i, 5) * 80) + 'ms'); });
	});
	document.querySelectorAll('main .sec-head, main .split-head > *, main .srv-main, main .faq-head, main .contact-grid > *, main .process h3').forEach(function (el, i) {
		if (el.hasAttribute('data-reveal')) return;
		el.setAttribute('data-reveal', '');
		if (el.previousElementSibling && el.parentElement.matches('.split-head,.contact-grid')) el.style.setProperty('--d', '120ms');
	});
	var els = document.querySelectorAll('[data-reveal]');
	if (!reduce && 'IntersectionObserver' in window && els.length) {
		document.documentElement.classList.add('js-reveal');
		var io = new IntersectionObserver(function (en) {
			en.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); } });
		}, { rootMargin: '0px 0px -6% 0px' });
		els.forEach(function (el) { io.observe(el); });
	}
})();
