/* Field-notebook scrolling: the page stack is pinned while scroll position
   drives it. Each page first scrolls its own content (if taller than the
   page), pauses briefly, then lifts off the pile. Native scrolling throughout,
   so wheel, touch, keyboard and scrollbar all work. */
(function () {

	var links = [].slice.call(document.querySelectorAll('#sidebar nav a'));
	var linkFor = {};
	links.forEach(function (a) { linkFor[a.getAttribute('href').slice(1)] = a; });

	function setActive(id) {
		var target = linkFor[id];
		links.forEach(function (a) { a.classList.toggle('active', a === target); });

		// in the phone top bar the nav scrolls sideways: keep the active tab in view
		var list = target && target.closest('ul');
		if (list && list.scrollWidth > list.clientWidth) {
			var left = target.offsetLeft - (list.clientWidth - target.offsetWidth) / 2;
			list.scrollTo({ left: left, behavior: 'smooth' });
		}
	}

	var nb = document.getElementById('notebook');
	var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

	/* ---- Flat fallback: plain scroll-spy over the sheets ---- */
	if (!nb || reduceMotion) {
		if (!('IntersectionObserver' in window)) return;
		var io = new IntersectionObserver(function (entries) {
			entries.forEach(function (e) {
				if (e.isIntersecting) setActive(e.target.getAttribute('data-nav'));
			});
		}, { rootMargin: '-35% 0px -55% 0px' });
		[].forEach.call(document.querySelectorAll('.sheet[data-nav]'), function (el) { io.observe(el); });
		return;
	}

	/* ---- Notebook mode ---- */
	var root = document.documentElement;
	root.classList.add('notebook-on');

	var sidebar = document.getElementById('sidebar');
	var narrow = window.matchMedia('(max-width: 980px)');
	var sheets = [].slice.call(nb.querySelectorAll('.sheet'));
	var inners = sheets.map(function (s) { return s.querySelector('.sheet__scroll'); });
	var n = sheets.length;

	// first page on top of the pile
	sheets.forEach(function (sh, k) { sh.style.zIndex = n - k; });

	var over = [];     // how far each page's content overflows its frame
	var start = [];    // scroll offset where each page's budget begins
	var budget = [];   // overflow scroll + dwell + slide distance
	var total = 0, H = 0, pinStart = 0, slide = 0, dwell = 0;

	var cur = -1, activeId = null, liftState = [];
	var painted = sheets.map(function () {
		return { vis: '', transform: '', shade: '', cTransform: '', cOpacity: '' };
	});

	function clamp(v, a, b) { return Math.min(Math.max(v, a), b); }

	function setLift(k, v) {
		if (liftState[k] === v) return;
		liftState[k] = v;
		sheets[k].style.setProperty('--lift', v);
	}

	function paint(k, vis, transform, shade, cTransform, cOpacity) {
		var p = painted[k];
		var sheet = sheets[k];
		var content = inners[k];
		if (p.vis !== vis) {
			p.vis = vis;
			sheet.style.visibility = vis;
			var layer = vis === 'hidden' ? 'auto' : 'transform';
			sheet.style.willChange = layer;
			content.style.willChange = layer;
		}
		if (vis === 'hidden') return;
		if (p.transform !== transform) { p.transform = transform; sheet.style.transform = transform; }
		if (p.shade !== shade) { p.shade = shade; sheet.style.setProperty('--shade', shade); }
		if (p.cTransform !== cTransform) { p.cTransform = cTransform; content.style.transform = cTransform; }
		if (p.cOpacity !== cOpacity) { p.cOpacity = cOpacity; content.style.opacity = cOpacity; }
	}
	function scrollY() { return window.pageYOffset || document.documentElement.scrollTop || 0; }

	/* Where we are, as (page index, fraction of that page's budget). */
	function position() {
		if (!budget.length) return { i: 0, frac: 0 };
		var y = clamp(scrollY() - pinStart, 0, total);
		var i = 0;
		for (var j = 0; j < n; j++) if (start[j] <= y) i = j;
		return { i: i, frac: budget[i] ? (y - start[i]) / budget[i] : 0 };
	}

	function measure() {
		var before = position();

		var bar = narrow.matches ? sidebar.offsetHeight : 0;
		var stageH = window.innerHeight - bar;
		root.style.setProperty('--bar-h', bar + 'px');
		root.style.setProperty('--stage-h', stageH + 'px');

		H = sheets[0].clientHeight;
		slide = Math.max(320, H * 0.8);
		dwell = Math.max(60, H * 0.1);

		total = 0;
		for (var i = 0; i < n; i++) {
			over[i] = Math.max(0, inners[i].offsetHeight - sheets[i].clientHeight);
			budget[i] = over[i] + (i < n - 1 ? dwell + slide : 0);
			start[i] = total;
			total += budget[i];
		}

		nb.style.height = (total + stageH) + 'px';
		pinStart = nb.getBoundingClientRect().top + scrollY() - bar;

		// keep the reader on the same page/spot after a resize
		var y = pinStart + start[before.i] + before.frac * budget[before.i];
		if (Math.abs(y - scrollY()) > 1) window.scrollTo({ top: y, behavior: 'instant' });

		cur = -1;
		update();
	}

	function update() {
		ticking = false;
		if (!budget.length) return;

		var y = clamp(scrollY() - pinStart, 0, total);
		var i = 0;
		for (var j = 0; j < n; j++) if (start[j] <= y) i = j;

		var local = y - start[i];
		var o = over[i];
		var inner = Math.min(local, o);
		var s = i < n - 1 ? clamp((local - o - dwell) / slide, 0, 1) : 0;
		var se = s * s * (3 - 2 * s); // smoothstep

		for (var k = 0; k < n; k++) {
			if (k < i) {
				paint(k, 'hidden');
				continue;
			}

			if (k === i) {
				var dir = k % 2 ? 1 : -1;
				paint(
					k,
					'visible',
					'translate3d(' + (dir * se * 30).toFixed(1) + 'px,' + (-se * (H + 160)).toFixed(1) + 'px,0) ' +
						'rotate(' + (dir * se * 5).toFixed(2) + 'deg)',
					'0',
					'translate3d(0,' + (-inner).toFixed(1) + 'px,0)',
					'1'
				);
				setLift(k, '0.6');
				continue;
			}

			// pages beneath: depth falls from (k - i) toward 0 as the top page lifts off
			var depth = (k - i) - s;
			if (depth > 3.001) {
				paint(k, 'hidden');
				continue;
			}
			var shown = Math.min(depth, 3);
			paint(
				k,
				'visible',
				'translate3d(0,' + (shown * 6).toFixed(2) + 'px,0)',
				(Math.round(shown * 0.045 * 20) / 20).toFixed(2),
				'translate3d(0,0,0)',
				clamp((0.7 - depth) / 0.7, 0, 1).toFixed(2)
			);
			// shadow steps once instead of animating: re-blurring a page-sized shadow every frame is what lags
			setLift(k, depth < 0.5 ? '0.6' : '0.12');
		}

		// only the top page is interactive / focusable
		if (i !== cur) {
			cur = i;
			sheets.forEach(function (sh, idx) { sh.inert = idx !== i; });
		}

		var id = sheets[s > 0.5 ? Math.min(i + 1, n - 1) : i].getAttribute('data-nav');
		if (id !== activeId) {
			activeId = id;
			setActive(id);
		}
	}

	var ticking = false;
	function onScroll() {
		if (ticking) return;
		ticking = true;
		requestAnimationFrame(update);
	}

	var measuring = false;
	function scheduleMeasure() {
		if (measuring) return;
		measuring = true;
		requestAnimationFrame(function () { measuring = false; measure(); });
	}

	function goToPage(index, behavior) {
		window.scrollTo({ top: pinStart + start[index], behavior: behavior || 'smooth' });
	}

	/* Sidebar links jump to the matching page */
	links.forEach(function (a) {
		a.addEventListener('click', function (e) {
			var id = a.getAttribute('href').slice(1);
			var idx = -1;
			sheets.forEach(function (sh, k) { if (idx < 0 && sh.id === id) idx = k; });
			if (idx < 0) return;
			e.preventDefault();
			goToPage(idx);
			if (history.replaceState) history.replaceState(null, '', '#' + id);
		});
	});

	window.addEventListener('scroll', onScroll, { passive: true });
	window.addEventListener('resize', scheduleMeasure);
	window.addEventListener('load', scheduleMeasure);
	if (document.fonts && document.fonts.ready) document.fonts.ready.then(scheduleMeasure);
	if ('ResizeObserver' in window) {
		var ro = new ResizeObserver(scheduleMeasure);
		inners.forEach(function (el) { ro.observe(el); });
	}

	measure();

	// honour a #hash on load
	var hash = location.hash.slice(1);
	if (hash) {
		sheets.forEach(function (sh, k) {
			if (sh.id === hash) window.scrollTo({ top: pinStart + start[k], behavior: 'instant' });
		});
	}

	// dev helper for screenshots: ?debug exposes window.__nb.show(page, 0..1 of its budget)
	if (location.search.indexOf('debug') > -1) {
		window.__nb = {
			show: function (page, t) {
				window.scrollTo({ top: pinStart + start[page] + t * budget[page], behavior: 'instant' });
			},
			info: function () { return { over: over, budget: budget, start: start, total: total, H: H }; }
		};
	}

})();
