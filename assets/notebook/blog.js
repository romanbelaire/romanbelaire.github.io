/* Blog: renders posts from both Substacks, using the data/blog.json file that
   scripts/fetch_blog.py builds on a schedule. Feed text is only ever inserted
   with textContent, and links must be https. */
(function () {

	var list = document.getElementById('blog-list');
	if (!list) return;

	var filterBar = document.querySelector('.blog-filter');
	var MAX_POSTS = 8;

	function el(tag, className, text) {
		var node = document.createElement(tag);
		if (className) node.className = className;
		if (text != null) node.textContent = text;
		return node;
	}

	function link(href, text, className) {
		var a = el('a', className, text);
		a.href = /^https:\/\//.test(href) ? href : '#';
		return a;
	}

	function formatDate(iso) {
		var d = new Date(iso);
		if (isNaN(d)) return '';
		return d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' });
	}

	function fail(sources) {
		list.textContent = '';
		var p = el('p', 'blog-status', 'Posts couldn’t be loaded just now. You can read them directly on ');
		var names = sources || { romanbelaire: { name: 'Roman Belaire', url: 'https://romanbelaire.substack.com' },
		                          takebackyourdata: { name: 'Take Back Your Data', url: 'https://takebackyourdata.substack.com' } };
		Object.keys(names).forEach(function (key, i, all) {
			p.appendChild(link(names[key].url, names[key].name));
			if (i < all.length - 2) p.appendChild(document.createTextNode(', '));
			else if (i === all.length - 2) p.appendChild(document.createTextNode(' and '));
		});
		p.appendChild(document.createTextNode('.'));
		list.appendChild(p);
	}

	function render(data) {
		var sources = data.sources || {};
		var posts = (data.posts || []).slice().sort(function (a, b) { return a.date < b.date ? 1 : -1; });
		if (!posts.length) return fail(sources);

		function draw(filterKey) {
			list.textContent = '';
			var shown = posts.filter(function (p) { return filterKey === 'all' || p.source === filterKey; }).slice(0, MAX_POSTS);

			shown.forEach(function (post) {
				var source = sources[post.source] || { name: post.source, url: post.link };
				var article = el('article', 'entry');

				var head = el('div', 'entry-head');
				var h3 = el('h3');
				h3.appendChild(link(post.link, post.title));
				head.appendChild(h3);
				head.appendChild(link(source.url, source.name, 'stamp'));
				article.appendChild(head);

				article.appendChild(el('p', 'post-meta', formatDate(post.date)));
				if (post.summary) article.appendChild(el('p', null, post.summary));
				list.appendChild(article);
			});

			var more = el('p', 'blog-more', 'More on ');
			var keys = filterKey === 'all' ? Object.keys(sources) : [filterKey];
			keys.forEach(function (key, i) {
				if (!sources[key]) return;
				if (i > 0) more.appendChild(document.createTextNode(' · '));
				more.appendChild(link(sources[key].url, sources[key].name));
			});
			list.appendChild(more);
		}

		// filter chips: All + one per source that has posts
		var present = Object.keys(sources).filter(function (key) {
			return posts.some(function (p) { return p.source === key; });
		});
		if (filterBar && present.length > 1) {
			var buttons = [];
			[['all', 'All']].concat(present.map(function (key) { return [key, sources[key].name]; })).forEach(function (pair) {
				var b = el('button', null, pair[1]);
				b.type = 'button';
				b.setAttribute('aria-pressed', pair[0] === 'all' ? 'true' : 'false');
				b.addEventListener('click', function () {
					buttons.forEach(function (other) { other.setAttribute('aria-pressed', other === b ? 'true' : 'false'); });
					draw(pair[0]);
				});
				buttons.push(b);
				filterBar.appendChild(b);
			});
			filterBar.hidden = false;
		}

		draw('all');
	}

	fetch(list.getAttribute('data-src'), { cache: 'no-cache' })
		.then(function (res) {
			if (!res.ok) throw new Error('HTTP ' + res.status);
			return res.json();
		})
		.then(render)
		.catch(function () { fail(); });

})();
