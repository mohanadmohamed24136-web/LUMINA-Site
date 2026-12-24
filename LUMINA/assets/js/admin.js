/* LUMINA operations console.
 *
 * One screen per job: overview, orders, products, moderation, designers,
 * customers, feedback, revenue. Every number comes from an /api/admin route;
 * nothing on this page is invented. Where a figure cannot be computed the page
 * says so instead of printing a plausible one.
 */
(function () {
    'use strict';

    var API = window.location.origin.indexOf('localhost') !== -1
        ? 'http://localhost:3000/api'
        : window.location.origin + '/api';

    var VIEWS = ['overview', 'executive', 'orders', 'products', 'measurements', 'materials', 'suppliers', 'production', 'analytics', 'moderation', 'gallery', 'designers', 'customers', 'conversations', 'feedback', 'money', 'business', 'occasions'];
    // The sidebar calls the last screen "Revenue", so that is the name people put
    // in the URL. The view is keyed "money" internally: accept either name, and
    // keep the address bar on the one people expect.
    var VIEW_ALIASES = { revenue: 'money' };
    var VIEW_HASH = { money: 'revenue' };
    var ORDER_STATUSES = ['pending', 'processing', 'confirmed', 'shipped', 'delivered', 'cancelled'];
    var LOW_STOCK = 3;

    var state = {
        user: null,
        view: 'overview',
        errors: {},
        data: {},
        loadedAt: {},
        filters: {
            orders: { q: '', status: 'all', payment: 'all', sort: 'newest', page: 1, size: 12 },
            products: { q: '', status: 'all', stock: 'all', sort: 'newest', page: 1, size: 12 },
            designers: { q: '', sort: 'revenue', page: 1, size: 12 },
            customers: { q: '', role: 'all', page: 1, size: 12 },
            money: { q: '', type: 'all', payment: 'all', page: 1, size: 12 },
            feedback: { q: '', page: 1, size: 10 }
        }
    };

    /* ---------- small helpers ---------- */

    // A hash may name a view directly or by its display name. Unknown names
    // return null so the caller can fall back to the overview.
    function resolveView(name) {
        var view = String(name == null ? '' : name).replace(/^#/, '').trim().toLowerCase();
        if (!view) return null;
        if (VIEWS.indexOf(view) !== -1) return view;
        if (VIEW_ALIASES[view] && VIEWS.indexOf(VIEW_ALIASES[view]) !== -1) return VIEW_ALIASES[view];
        return null;
    }

    function hashFor(view) {
        return '#' + (VIEW_HASH[view] || view);
    }

    function esc(value) {
        return String(value == null ? '' : value)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }

    function money(value) {
        var n = Number(value || 0);
        // Egyptian pounds, the same shape the storefront prints.
        return 'EGP ' + n.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
    }

    function num(value) {
        return Number(value || 0).toLocaleString('en-US');
    }

    // The console builds most of its sentences in JavaScript, with numbers inside
    // them, so the language layer cannot translate them after the fact. They ask
    // here instead, and the Arabic reads as a sentence.
    function isAr() {
        return !!(window.LuminaI18n && LuminaI18n.getLang && LuminaI18n.getLang() === 'ar');
    }

    function t(en, ar) { return isAr() ? ar : en; }

    function countOf(n, enOne, enMany, arOne, arTwo, arMany) {
        var v = Number(n || 0);
        if (isAr()) return v + ' ' + (v === 1 ? arOne : (v === 2 ? arTwo : arMany));
        return v + ' ' + (v === 1 ? enOne : enMany);
    }

    var STATUS_AR = {
        pending: 'بانتظار الدفع', processing: 'قيد المعالجة', confirmed: 'مؤكد',
        shipped: 'تم الشحن', delivered: 'تم التوصيل', cancelled: 'ملغي',
        approved: 'معتمد', rejected: 'مرفوض', draft: 'مسودة'
    };

    function parseDate(value) {
        if (!value) return null;
        var d = new Date(String(value).replace(' ', 'T'));
        return isNaN(d.getTime()) ? null : d;
    }

    function dateLabel(value) {
        var d = parseDate(value);
        if (!d) return '—';
        return LuminaDate.dateLong(d);
    }

    function dateTimeLabel(value) {
        var d = parseDate(value);
        if (!d) return '—';
        return LuminaDate.dateLong(d) + ', ' + LuminaDate.time(d);
    }

    // The operator views are English whatever the site language is, so their dates are
    // English too: a month name in the middle of an English sentence reads as a bug.
    function operatorStamp(value) {
        var d = parseDate(value);
        if (!d) return '';
        try {
            return new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
        } catch (err) {
            return d.toISOString().slice(0, 16).replace('T', ' ');
        }
    }

    function ago(value) {
        var d = parseDate(value);
        if (!d) return '—';
        var secs = Math.round((Date.now() - d.getTime()) / 1000);
        if (secs < 60) return t('just now', 'الآن');
        var mins = Math.round(secs / 60);
        if (mins < 60) return isAr()
            ? (mins === 1 ? 'قبل دقيقة' : (mins === 2 ? 'قبل دقيقتين' : 'قبل ' + mins + ' دقيقة'))
            : mins + ' min ago';
        var hours = Math.round(mins / 60);
        if (hours < 24) return isAr()
            ? (hours === 1 ? 'قبل ساعة' : (hours === 2 ? 'قبل ساعتين' : 'قبل ' + hours + ' ساعات'))
            : hours + (hours === 1 ? ' hour ago' : ' hours ago');
        var days = Math.round(hours / 24);
        if (days < 30) return isAr()
            ? (days === 1 ? 'قبل يوم' : (days === 2 ? 'قبل يومين' : 'قبل ' + days + ' أيام'))
            : days + (days === 1 ? ' day ago' : ' days ago');
        return dateLabel(value);
    }

    function initials(name) {
        return String(name || '?').trim().split(/\s+/).slice(0, 2).map(function (w) { return w[0] || ''; }).join('').toUpperCase();
    }

    function icon(id, cls) {
        return '<svg class="' + (cls || '') + '" aria-hidden="true"><use href="#i-' + id + '"/></svg>';
    }

    function pill(kind, label) {
        return '<span class="adm-pill adm-pill--' + esc(kind) + '">' + esc(label) + '</span>';
    }

    function statusPill(status) {
        var s = String(status || 'unknown').toLowerCase();
        return pill(s, s.charAt(0).toUpperCase() + s.slice(1));
    }

    function testPill(simulated) {
        return Number(simulated) === 1 ? pill('test', 'Test order') : pill('neutral', 'Real order');
    }

    function $(sel, root) { return (root || document).querySelector(sel); }
    function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

    function debounce(fn, wait) {
        var t;
        return function () {
            var args = arguments, self = this;
            clearTimeout(t);
            t = setTimeout(function () { fn.apply(self, args); }, wait);
        };
    }

    /* ---------- API ---------- */

    function request(path, options) {
        var opts = options || {};
        return fetch(API + path, {
            method: opts.method || 'GET',
            credentials: 'include',
            headers: opts.body ? { 'Content-Type': 'application/json' } : undefined,
            body: opts.body ? JSON.stringify(opts.body) : undefined
        }).then(function (res) {
            if (res.status === 401) {
                LuminaReturn.signIn();
                throw new Error('Not signed in');
            }
            return res.text().then(function (text) {
                var body = null;
                try { body = text ? JSON.parse(text) : null; } catch (e) { body = null; }
                if (!res.ok) {
                    var message = (body && (body.error || body.message)) || ((window.LuminaI18n ? window.LuminaI18n.text('Request failed', 'فشل الطلب') : 'Request failed') + ' (' + res.status + ')');
                    var err = new Error(message);
                    err.status = res.status;
                    // The body travels with the error: a refusal can carry the next
                    // question (an unverified workshop asks to be acknowledged).
                    if (body && typeof body === 'object') {
                        Object.keys(body).forEach(function (key) {
                            if (key !== 'error' && key !== 'message') err[key] = body[key];
                        });
                    }
                    throw err;
                }
                return body;
            });
        });
    }

    // Production stages per piece. They sit under the order status, which the admin
    // still owns; this screen can set any of them, the designer can only go forward.
    var PRODUCTION_STAGES = ['in_production', 'quality_check', 'delivery'];
    // The partner rows as last read, so a dialog opened from the table has its data.
    var lastPartners = [];
    var STAGE_LABELS = { '': 'Not started', 'in_production': 'In production', 'quality_check': 'Quality check', 'delivery': 'Out for delivery' };
    var MANUAL_METHODS = [{ value: 'transfer', label: 'Bank transfer' }, { value: 'cash_on_delivery', label: 'Cash on delivery' }, { value: 'other', label: 'Other' }];

    function stageLabel(value) { return STAGE_LABELS[value || ''] || 'Not started'; }

    function setItemStage(itemId, value, selectEl) {
        return request('/admin/order-items/' + itemId + '/stage', { method: 'PUT', body: { stage: value || null } })
            .then(function () {
                toast('Production stage updated');
                // The passport is the record of the move that just happened, so it
                // is read again rather than left showing the history from before.
                if (currentDrawerOrderId) loadPassport(currentDrawerOrderId);
                return load('orders', true);
            })
            .catch(function (err) {
                toast(err.message || 'Could not update the stage', 'error');
                if (selectEl) selectEl.value = selectEl.getAttribute('data-current') || '';
            });
    }

    var DATA_SOURCES = {
        stats: '/admin/stats',
        orders: '/admin/orders',
        products: '/admin/products',
        measurements: '/admin/measurements',
        designers: '/admin/designers',
        users: '/admin/users',
        feedbacks: '/admin/feedbacks',
        finance: '/admin/finance',
        notifications: '/admin/notifications'
    };

    function load(key, force) {
        if (!force && state.data[key]) return Promise.resolve(state.data[key]);
        return request(DATA_SOURCES[key]).then(function (data) {
            state.data[key] = data;
            state.loadedAt[key] = Date.now();
            state.errors[key] = null;
            return data;
        }).catch(function (err) {
            // A failed read is remembered, not hidden behind a skeleton forever.
            state.errors[key] = err && err.message ? err.message : 'Request failed';
            throw err;
        });
    }

    function loadAll(force) {
        var keys = Object.keys(DATA_SOURCES);
        return Promise.all(keys.map(function (k) { return load(k, force).catch(function () { return null; }); }));
    }

    /* ---------- primitives: toast, modal, drawer ---------- */

    // The console's dialogs and drawers are marked data-no-i18n, because the dictionary
    // pass must not walk a form the operator is typing into. So their copy is translated
    // here, at the one place both of them are built, from the same phrase dictionary the
    // rest of the page uses. A sentence with no entry stays as written rather than
    // turning into half-Arabic.
    // A title with a value inside it.
    //
    // The dictionary matches whole strings, so a title built as a fragment plus an order
    // number, a designer's name or an address can never be a dictionary row: it would need
    // a row per value. The fragment is written in both languages here instead, and the
    // value is the same in both, so the title reads Arabic in Arabic and English in English
    // with the value untouched.
    function titled(english, arabic) {
        return window.LuminaI18n ? window.LuminaI18n.text(english, arabic) : english;
    }

    function arPhrase(text) {
        if (!isAr() || !text) return text;
        var dict = window.LUMINA_PHRASES || {};
        var raw = String(text);
        var hit = dict[raw.trim()];
        if (hit) return hit;
        if (raw.indexOf('<') === -1) return raw;
        var box = document.createElement('div');
        box.innerHTML = raw;
        var nodes = box.querySelectorAll('*');
        for (var i = 0; i < nodes.length; i++) {
            var el = nodes[i];
            for (var j = 0; j < el.childNodes.length; j++) {
                var node = el.childNodes[j];
                if (node.nodeType !== 3) continue;
                var key = node.nodeValue.trim();
                var t2 = dict[key];
                if (t2) {
                    var lead = (node.nodeValue.match(/^\s*/) || [''])[0];
                    var trail = (node.nodeValue.match(/\s*$/) || [''])[0];
                    node.nodeValue = lead + t2 + trail;
                }
            }
        }
        return box.innerHTML;
    }

    function toast(message, kind) {
        var host = $('#adm-toasts');
        var el = document.createElement('div');
        el.className = 'adm-toast adm-toast--' + (kind === 'err' ? 'err' : 'ok');
        el.innerHTML = icon(kind === 'err' ? 'alert' : 'check') + '<span>' + esc(arPhrase(message)) + '</span>';
        host.appendChild(el);
        setTimeout(function () {
            el.style.opacity = '0';
            el.style.transition = 'opacity 160ms ease';
            setTimeout(function () { el.remove(); }, 180);
        }, kind === 'err' ? 6000 : 3500);
    }

    var modal = {
        open: false,
        onClose: null,
        show: function (config) {
            $('#adm-modal-title').textContent = arPhrase(config.title || 'Confirm');
            $('#adm-modal-body').innerHTML = arPhrase(config.body || '');
            var foot = $('#adm-modal-foot');
            foot.innerHTML = '';
            (config.actions || []).forEach(function (action) {
                var btn = document.createElement('button');
                btn.className = 'adm-btn' + (action.kind ? ' adm-btn--' + action.kind : '');
                btn.textContent = arPhrase(action.label);
                btn.addEventListener('click', function () { action.onClick(btn); });
                foot.appendChild(btn);
            });
            if (config.dir) $('#adm-modal').setAttribute('dir', config.dir);
            else $('#adm-modal').removeAttribute('dir');
            $('#adm-modal').classList.add('is-open');
            $('#adm-scrim').classList.add('is-open');
            this.open = true;
            this.onClose = config.onClose || null;
            var first = foot.querySelector('.adm-btn--primary, .adm-btn--danger') || foot.querySelector('.adm-btn');
            if (first) first.focus();
        },
        close: function () {
            if (!this.open) return;
            $('#adm-modal').classList.remove('is-open');
            if (!drawer.open) $('#adm-scrim').classList.remove('is-open');
            this.open = false;
            var cb = this.onClose;
            this.onClose = null;
            if (cb) cb();
        }
    };

    function confirmDialog(config) {
        return new Promise(function (resolve) {
            modal.show({
                title: config.title,
                body: config.body,
                onClose: function () { resolve(false); },
                actions: [
                    { label: config.cancelLabel || 'Cancel', onClick: function () { modal.close(); } },
                    {
                        label: config.confirmLabel || 'Confirm',
                        kind: config.danger === false ? 'primary' : 'danger',
                        onClick: function (btn) {
                            btn.disabled = true;
                            btn.textContent = config.busyLabel || 'Working…';
                            Promise.resolve(config.onConfirm()).then(function () {
                                modal.onClose = null;
                                modal.close();
                                resolve(true);
                            }).catch(function (err) {
                                btn.disabled = false;
                                btn.textContent = config.confirmLabel || 'Confirm';
                                toast(err.message || 'That did not work', 'err');
                            });
                        }
                    }
                ]
            });
        });
    }

    var drawer = {
        open: false,
        show: function (config) {
            $('#adm-drawer-title').textContent = arPhrase(config.title || 'Details');
            $('#adm-drawer-sub').innerHTML = arPhrase(config.sub || '');
            $('#adm-drawer-body').innerHTML = arPhrase(config.body || '');
            var foot = $('#adm-drawer-foot');
            foot.innerHTML = '';
            (config.actions || []).forEach(function (action) {
                var btn = document.createElement('button');
                btn.className = 'adm-btn' + (action.kind ? ' adm-btn--' + action.kind : '');
                btn.innerHTML = (action.icon ? icon(action.icon) : '') + '<span>' + esc(arPhrase(action.label)) + '</span>';
                btn.addEventListener('click', function () { action.onClick(btn); });
                foot.appendChild(btn);
            });
            $('#adm-drawer').classList.add('is-open');
            $('#adm-drawer').setAttribute('aria-hidden', 'false');
            $('#adm-scrim').classList.add('is-open');
            this.open = true;
            var close = $('#adm-drawer-close');
            if (close) close.focus();
        },
        close: function () {
            if (!this.open) return;
            $('#adm-drawer').classList.remove('is-open');
            $('#adm-drawer').setAttribute('aria-hidden', 'true');
            if (!modal.open) $('#adm-scrim').classList.remove('is-open');
            this.open = false;
        }
    };

    function skeleton(rows) {
        var html = '<div class="adm-loading" aria-busy="true" aria-label="Loading">';
        for (var i = 0; i < (rows || 3); i++) html += '<div class="adm-skel"></div>';
        return html + '</div>';
    }

    function loadingOrError(keys, rows) {
        var failed = keys.filter(function (k) { return state.errors[k]; });
        if (!failed.length) return skeleton(rows);
        var detail = failed.map(function (k) { return DATA_SOURCES[k].replace('/admin/', '') + ': ' + state.errors[k]; }).join('; ');
        return errorState('Could not load this screen. ' + detail, true);
    }

    function errorState(message, retry) {
        return '<div class="adm-error">' + icon('alert') + '<span>' + esc(message) + '</span>' +
            (retry ? '<button class="adm-btn adm-btn--sm" data-retry="1">Try again</button>' : '') + '</div>';
    }

    function emptyState(title, text) {
        return '<div class="adm-empty">' + icon('box') +
            '<div class="adm-empty-title">' + esc(title) + '</div>' +
            '<div class="adm-empty-text">' + esc(text || '') + '</div></div>';
    }

    /* ---------- derived numbers ---------- */

    function ordersList() { return Array.isArray(state.data.orders) ? state.data.orders : []; }
    function productsList() { return Array.isArray(state.data.products) ? state.data.products : []; }
    function designersList() { return Array.isArray(state.data.designers) ? state.data.designers : []; }
    function usersList() { return Array.isArray(state.data.users) ? state.data.users : []; }
    function feedbackList() { return Array.isArray(state.data.feedbacks) ? state.data.feedbacks : []; }
    function financeData() { return state.data.finance || { transactions: [], stats: {} }; }

    var PAID = { confirmed: 1, shipped: 1, delivered: 1 };
    var OPEN = { pending: 1, processing: 1, confirmed: 1, shipped: 1 };

    function isPaid(order) { return !!PAID[String(order.status).toLowerCase()]; }
    // One answer everywhere in the console: a row is ours when the checkout was simulated
    // or when it was marked as a verification run, whichever evidence caught it.
    function isReal(order) {
        return Number(order.payment_simulated) !== 1 && Number(order.is_test_order) !== 1;
    }

    function revenueSummary() {
        var real = 0, simulated = 0, refunds = 0, realCount = 0, testCount = 0;
        ordersList().forEach(function (o) {
            if (!isPaid(o)) return;
            if (isReal(o)) { real += Number(o.total_amount || 0); realCount++; }
            else { simulated += Number(o.total_amount || 0); testCount++; }
        });
        financeData().transactions.forEach(function (t) {
            if (String(t.transaction_type) === 'refund') refunds += Number(t.amount || 0);
        });
        return { real: real, simulated: simulated, refunds: refunds, realOrders: realCount, testOrders: testCount };
    }

    function monthlyRevenue(months) {
        var buckets = [];
        var now = new Date();
        for (var i = (months || 6) - 1; i >= 0; i--) {
            var d = new Date(now.getFullYear(), now.getMonth() - i, 1);
            buckets.push({ key: d.getFullYear() + '-' + d.getMonth(), label: LuminaDate.monthShort(d), real: 0, simulated: 0 });
        }
        var index = {};
        buckets.forEach(function (b) { index[b.key] = b; });
        ordersList().forEach(function (o) {
            if (!isPaid(o)) return;
            var d = parseDate(o.created_at);
            if (!d) return;
            var bucket = index[d.getFullYear() + '-' + d.getMonth()];
            if (!bucket) return;
            if (isReal(o)) bucket.real += Number(o.total_amount || 0);
            else bucket.simulated += Number(o.total_amount || 0);
        });
        return buckets;
    }

    function orderItems(order) { return Array.isArray(order.items) ? order.items : []; }

    function designerStats() {
        var map = {};
        designersList().forEach(function (d) {
            map[String(d.email).toLowerCase()] = {
                id: d.id, name: d.username, email: d.email, tier: d.subscription_tier,
                phone: d.phone, bio: d.bio, address: d.address, today: d.productsUploadedToday,
                listings: 0, approved: 0, pending: 0, revenue: 0, sold: 0
            };
        });
        productsList().forEach(function (p) {
            var key = String(p.designerEmail || '').toLowerCase();
            var row = map[key];
            if (!row) return;
            row.listings++;
            if (p.status === 'approved') row.approved++;
            if (p.status === 'pending') row.pending++;
        });
        ordersList().forEach(function (o) {
            if (!isPaid(o) || !isReal(o)) return;
            orderItems(o).forEach(function (item) {
                var key = String(item.designerEmail || '').toLowerCase();
                var row = map[key];
                if (!row) return;
                row.revenue += Number(item.price || 0) * Number(item.quantity || 1);
                row.sold += Number(item.quantity || 1);
            });
        });
        return Object.keys(map).map(function (k) { return map[k]; });
    }

    // Orders keep the address they were placed with, so an order can outlive the
    // account it came from. The customer table matches users to orders by address and
    // used to skip an order whose address had no account, without saying so. Those
    // orders are counted here and shown above the table instead of disappearing.
    function orphanOrders() {
        var known = {};
        usersList().forEach(function (u) { known[String(u.email || '').toLowerCase()] = true; });
        var byEmail = {};
        ordersList().forEach(function (o) {
            var key = String(o.user_email || '').toLowerCase();
            if (!key || known[key]) return;
            if (!byEmail[key]) byEmail[key] = { email: o.user_email, orders: 0, spend: 0 };
            byEmail[key].orders++;
            if (isPaid(o) && isReal(o)) byEmail[key].spend += Number(o.total_amount || 0);
        });
        return Object.keys(byEmail).map(function (k) { return byEmail[k]; })
            .sort(function (a, b) { return b.orders - a.orders; });
    }

    function customerStats() {
        var map = {};
        usersList().forEach(function (u) {
            map[String(u.email).toLowerCase()] = {
                id: u.id, name: u.username, email: u.email, role: u.role, tier: u.subscription_tier,
                verified: Number(u.isVerified) === 1, orders: 0, spend: 0
            };
        });
        ordersList().forEach(function (o) {
            var row = map[String(o.user_email || '').toLowerCase()];
            if (!row) return;
            row.orders++;
            if (isPaid(o) && isReal(o)) row.spend += Number(o.total_amount || 0);
        });
        return Object.keys(map).map(function (k) { return map[k]; });
    }

    function lowStockProducts() {
        return productsList().filter(function (p) {
            return p.status === 'approved' && Number(p.quantity || 0) <= LOW_STOCK;
        });
    }

    function pendingProducts() {
        return productsList().filter(function (p) { return p.status === 'pending'; });
    }

    function unpaidOrders() {
        return ordersList().filter(function (o) { return String(o.status) === 'pending'; });
    }

    /* ---------- table, toolbar, pager, chart ---------- */

    function toolbar(view, config) {
        var f = state.filters[view];
        var html = '<div class="adm-toolbar">';
        html += '<label class="adm-search">' + icon('search') +
            '<input class="adm-input" type="search" name="search" data-search="' + view + '" placeholder="' +
            esc(config.placeholder || t('Search', 'ابحث')) + '" value="' + esc(f.q) + '" aria-label="' + esc(config.placeholder || t('Search', 'ابحث')) + '"></label>';
        (config.selects || []).forEach(function (sel) {
            html += '<select class="adm-select" data-filter="' + view + '" data-name="' + sel.name + '" aria-label="' + esc(sel.label) + '">';
            sel.options.forEach(function (opt) {
                html += '<option value="' + esc(opt.value) + '"' + (String(f[sel.name]) === String(opt.value) ? ' selected' : '') + '>' + esc(opt.label) + '</option>';
            });
            html += '</select>';
        });
        html += '<div class="adm-toolbar-right"><span class="adm-result-count">' + esc(config.countLabel || '') + '</span></div>';
        return html + '</div>';
    }

    function pager(view, page, pages, total, size) {
        if (!total) return '';
        var from = (page - 1) * size + 1;
        var to = Math.min(page * size, total);
        var html = '<div class="adm-pagination"><span class="adm-page-info">' + from + '–' + to + t(' of ', ' من ') + num(total) + '</span>';
        html += '<div class="adm-pagination-right">';
        html += '<button class="adm-btn adm-btn--sm adm-btn--icon" data-page="' + view + '" data-page-to="' + (page - 1) + '"' + (page <= 1 ? ' disabled' : '') + ' aria-label="' + t('Previous page', 'الصفحة السابقة') + '">' + icon('chevron-left') + '</button>';
        html += '<span class="adm-page-info">' + t('Page ', 'صفحة ') + page + ' / ' + pages + '</span>';
        html += '<button class="adm-btn adm-btn--sm adm-btn--icon" data-page="' + view + '" data-page-to="' + (page + 1) + '"' + (page >= pages ? ' disabled' : '') + ' aria-label="' + t('Next page', 'الصفحة التالية') + '">' + icon('chevron-right') + '</button>';
        return html + '</div></div>';
    }

    function table(head, rowsHtml, emptyHtml) {
        if (!rowsHtml) return emptyHtml || emptyState('Nothing here yet', '');
        return '<div class="adm-table-wrap"><table class="adm-table"><thead><tr>' + head + '</tr></thead><tbody>' + rowsHtml + '</tbody></table></div>';
    }

    function slice(rows, page, size) {
        var total = rows.length;
        var pages = Math.max(1, Math.ceil(total / size));
        var current = Math.min(Math.max(1, page), pages);
        return { rows: rows.slice((current - 1) * size, current * size), page: current, pages: pages, total: total };
    }

    function barChart(buckets, opts) {
        var options = opts || {};
        var width = 640, height = options.height || 180, padL = 44, padB = 26, padT = 12;
        var innerW = width - padL - 8, innerH = height - padB - padT;
        var peak = Math.max.apply(null, buckets.map(function (b) { return b.real + b.simulated; }));
        if (!peak) {
            return '<div class="adm-empty" style="padding:32px 12px">' + icon('trend') +
                '<div class="adm-empty-title">No paid orders in this period</div>' +
                '<div class="adm-empty-text">The chart fills in as orders are confirmed and paid.</div></div>';
        }
        var max = peak;
        var step = Math.pow(10, Math.floor(Math.log(max) / Math.LN10));
        var top = Math.ceil(max / step) * step;
        var barW = Math.min(48, (innerW / buckets.length) * 0.55);
        var svg = '<svg viewBox="0 0 ' + width + ' ' + height + '" role="img" aria-label="' + esc(options.label || 'Chart') + '">';
        [0, 0.5, 1].forEach(function (t) {
            var y = padT + innerH - innerH * t;
            svg += '<line class="adm-chart-grid" x1="' + padL + '" y1="' + y + '" x2="' + (width - 8) + '" y2="' + y + '"/>';
            svg += '<text class="adm-chart-label" x="' + (padL - 8) + '" y="' + (y + 3) + '" text-anchor="end">' + money(top * t).replace('.00', '') + '</text>';
        });
        buckets.forEach(function (b, i) {
            var cx = padL + (innerW / buckets.length) * (i + 0.5);
            var realH = (b.real / top) * innerH;
            var simH = (b.simulated / top) * innerH;
            var x = cx - barW / 2;
            if (realH > 0) {
                svg += '<rect class="adm-chart-bar" x="' + x + '" y="' + (padT + innerH - realH) + '" width="' + barW + '" height="' + realH + '" rx="2"><title>' + esc(b.label + ': ' + money(b.real) + ' real') + '</title></rect>';
            }
            if (simH > 0) {
                svg += '<rect class="adm-chart-bar adm-chart-bar--sim" x="' + x + '" y="' + (padT + innerH - realH - simH) + '" width="' + barW + '" height="' + simH + '" rx="2"><title>' + esc(b.label + ': ' + money(b.simulated) + ' test') + '</title></rect>';
            }
            if (realH <= 0 && simH <= 0) {
                svg += '<rect x="' + x + '" y="' + (padT + innerH - 2) + '" width="' + barW + '" height="2" rx="1" fill="#1e2329"/>';
            }
            svg += '<text class="adm-chart-label" x="' + cx + '" y="' + (height - 8) + '" text-anchor="middle">' + esc(b.label) + '</text>';
            if (b.real > 0) svg += '<text class="adm-chart-value" x="' + cx + '" y="' + (padT + innerH - realH - simH - 5) + '" text-anchor="middle">' + money(b.real).replace('.00', '') + '</text>';
        });
        return svg + '</svg>';
    }

    function statCard(config) {
        return '<div class="adm-stat' + (config.tone ? ' adm-stat--' + config.tone : '') + '">' +
            '<div class="adm-stat-top">' + icon(config.icon) + '<span class="adm-stat-label">' + esc(config.label) + '</span></div>' +
            '<div class="adm-stat-value">' + config.value + (config.unit ? '<small>' + esc(config.unit) + '</small>' : '') + '</div>' +
            (config.note ? '<div class="adm-stat-note">' + esc(config.note) + '</div>' : '') + '</div>';
    }

    /* ---------- overview ---------- */

    function renderOverview() {
        var host = $('#ov-body');
        if (!state.data.orders || !state.data.products) { host.innerHTML = loadingOrError(['orders', 'products'], 4); return; }
        var rev = revenueSummary();
        var pending = pendingProducts();
        var low = lowStockProducts();
        var unpaid = unpaidOrders();
        var openOrders = ordersList().filter(function (o) { return !!OPEN[String(o.status)]; });
        var months = monthlyRevenue(6);
        var recent = ordersList().slice().sort(function (a, b) {
            return (parseDate(b.created_at) || 0) - (parseDate(a.created_at) || 0);
        }).slice(0, 6);
        var notes = Array.isArray(state.data.notifications) ? state.data.notifications.slice(0, 6) : [];
        var unread = notes.filter(function (n) { return String(n.status) === 'unread'; }).length;

        var html = '<div class="adm-stats">';
        html += statCard({ icon: 'banknote', label: t('Revenue', 'الإيرادات'), value: money(rev.real), tone: 'gold', note: rev.simulated > 0 ? t(money(rev.simulated) + ' in test payments excluded', 'باستثناء ' + money(rev.simulated) + ' دفعات تجريبية') : t('No test payments recorded', 'لا توجد دفعات تجريبية مسجلة') });
        html += statCard({ icon: 'cart', label: t('Orders', 'الطلبات'), value: num(ordersList().length), note: t(openOrders.length + ' still open, ' + unpaid.length + ' unpaid', 'مفتوح: ' + openOrders.length + ' · غير مدفوع: ' + unpaid.length) });
        html += statCard({ icon: 'shield', label: t('Awaiting review', 'بانتظار المراجعة'), value: num(pending.length), tone: pending.length ? 'warn' : null, note: pending.length ? t('Oldest ', 'الأقدم ') + ago(pending[pending.length - 1] && pending[pending.length - 1].created_at) : t('Queue is clear', 'لا شيء في الانتظار') });
        html += statCard({ icon: 'box', label: t('Low stock', 'مخزون منخفض'), value: num(low.length), tone: low.length ? 'danger' : null, note: low.length ? t('Approved listings at ' + LOW_STOCK + ' pieces or fewer', 'إعلانات معتمدة بـ' + LOW_STOCK + ' قطع أو أقل') : t('Every listing has stock', 'كل إعلان متوفر') });
        html += '</div>';

        html += '<div class="adm-grid-2">';
        html += '<div class="adm-card"><div class="adm-card-head"><span class="adm-card-title">' + t('Revenue by month', 'الإيرادات شهريًا') + '</span><span class="adm-card-note">' + t('Last 6 months, paid orders only', 'آخر 6 أشهر، الطلبات المدفوعة فقط') + '</span></div>' +
            '<div class="adm-card-body adm-chart">' + barChart(months, { label: t('Revenue by month', 'الإيرادات شهريًا') }) + '</div>' +
            '<div class="adm-legend"><span><i style="background:rgba(0,229,255,0.55)"></i>' + t('Real payments', 'دفعات حقيقية') + '</span><span><i style="background:rgba(255,209,102,0.45)"></i>' + t('Test payments', 'دفعات تجريبية') + '</span></div></div>';

        var attention = '';
        attention += attentionRow('shield', t(pending.length + ' listing' + (pending.length === 1 ? '' : 's') + ' awaiting review', countOf(pending.length, 'listing', 'listings', 'إعلان', 'إعلانان', 'إعلانات') + ' بانتظار المراجعة'), 'moderation', pending.length);
        attention += attentionRow('cart', t(unpaid.length + ' order' + (unpaid.length === 1 ? '' : 's') + ' unpaid', countOf(unpaid.length, 'order', 'orders', 'طلب', 'طلبان', 'طلبات') + ' غير مدفوع'), 'orders', unpaid.length);
        attention += attentionRow('box', t(low.length + ' listing' + (low.length === 1 ? '' : 's') + ' at low stock', countOf(low.length, 'listing', 'listings', 'إعلان', 'إعلانان', 'إعلانات') + ' بمخزون منخفض'), 'products', low.length);
        if (!pending.length && !unpaid.length && !low.length) {
            attention = emptyState(t('Nothing needs attention', 'لا شيء يحتاج انتباهك'), t('No listings waiting, no unpaid orders, no low stock.', 'لا إعلانات في الانتظار، ولا طلبات غير مدفوعة، ولا مخزون منخفض.'));
        }
        html += '<div class="adm-card"><div class="adm-card-head"><span class="adm-card-title">' + t('Needs attention', 'يحتاج انتباهك') + '</span>' +
            (unread ? '<span class="adm-card-note">' + t(unread + ' unread notification' + (unread === 1 ? '' : 's'), countOf(unread, 'notification', 'notifications', 'إشعار', 'إشعاران', 'إشعارات') + ' غير مقروء') + '</span>' : '') + '</div>' +
            '<div class="adm-list">' + attention + '</div></div>';
        html += '</div>';

        html += '<div class="adm-grid-2" style="margin-top:12px">';
        html += '<div class="adm-card"><div class="adm-card-head"><span class="adm-card-title">' + t('Recent orders', 'أحدث الطلبات') + '</span><button class="adm-btn adm-btn--sm" data-goto="orders">All orders</button></div>';
        html += table('<th>Order</th><th>Customer</th><th class="adm-num">Total</th><th>Status</th><th>Placed</th>',
            recent.map(function (o) {
                return '<tr><td class="adm-cell-main">' + esc(o.order_id || ('#' + o.id)) + '</td>' +
                    '<td><div class="adm-cell-main">' + esc(o.shipping_name || o.user_email) + '</div><div class="adm-cell-sub">' + esc(o.user_email) + '</div></td>' +
                    '<td class="adm-num">' + money(o.total_amount) + '</td>' +
                    '<td>' + statusPill(o.status) + (Number(o.payment_simulated) === 1 ? ' ' + pill('test', 'Test') : '') + '</td>' +
                    '<td class="adm-nowrap">' + esc(ago(o.created_at)) + '</td></tr>';
            }).join(''), emptyState(t('No orders yet', 'لا توجد طلبات بعد'), t('Orders appear here the moment a customer checks out.', 'تظهر الطلبات هنا لحظة إتمام العميل للشراء.')));
        html += '</div>';

        html += '<div class="adm-card"><div class="adm-card-head"><span class="adm-card-title">' + t('Activity', 'النشاط') + '</span>' +
            (unread ? '<button class="adm-btn adm-btn--sm" data-action="read-notifications">Mark read</button>' : '') + '</div>' +
            '<div class="adm-list">' + (notes.length ? notes.map(function (n) {
                return '<div class="adm-list-item"><div class="adm-list-icon">' + icon(String(n.status) === 'unread' ? 'bell' : 'check') + '</div>' +
                    '<div class="adm-list-body"><div class="adm-list-title">' + esc(n.message || 'Notification') + '</div>' +
                    '<div class="adm-list-meta">' + esc(n.product_name || '') + (n.designer_email ? ' · ' + esc(n.designer_email) : '') + ' · ' + esc(ago(n.created_at)) + '</div></div></div>';
            }).join('') : emptyState('No activity recorded', 'Notifications from designers and the store will show up here.')) + '</div></div>';
        html += '</div>';

        host.innerHTML = html;
    }

    function attentionRow(ic, label, view, count) {
        return '<button class="adm-attention-row" data-goto="' + view + '" style="background:none;border:0;border-bottom:1px solid var(--line-soft);width:100%;text-align:left;color:inherit">' +
            '<span class="adm-list-icon">' + icon(ic) + '</span><span>' + esc(label) + '</span>' +
            '<span class="adm-attention-count">' + num(count) + '</span>' + icon('chevron-right') + '</button>';
    }

    /* ---------- orders ---------- */

    function filteredOrders() {
        var f = state.filters.orders;
        var q = f.q.trim().toLowerCase();
        var rows = ordersList().filter(function (o) {
            if (f.status !== 'all' && String(o.status) !== f.status) return false;
            if (f.payment === 'real' && !isReal(o)) return false;
            if (f.payment === 'test' && isReal(o)) return false;
            if (!q) return true;
            var hay = [o.order_id, o.user_email, o.shipping_name, o.shipping_phone].join(' ').toLowerCase();
            return hay.indexOf(q) !== -1;
        });
        rows.sort(function (a, b) {
            if (f.sort === 'oldest') return (parseDate(a.created_at) || 0) - (parseDate(b.created_at) || 0);
            if (f.sort === 'amount-desc') return Number(b.total_amount) - Number(a.total_amount);
            if (f.sort === 'amount-asc') return Number(a.total_amount) - Number(b.total_amount);
            return (parseDate(b.created_at) || 0) - (parseDate(a.created_at) || 0);
        });
        return rows;
    }

    window.__luminaSetStage = setItemStage;

    function renderOrders() {
        var host = $('#orders-body');
        if (!state.data.orders) { host.innerHTML = loadingOrError(['orders'], 3); return; }
        var f = state.filters.orders;
        var rows = filteredOrders();
        var page = slice(rows, f.page, f.size);

        var html = '<div class="adm-card">';
        html += toolbar('orders', {
            placeholder: t('Order id, customer or phone', 'رقم الطلب، أو العميل، أو الهاتف'),
            countLabel: countOf(rows.length, 'order', 'orders', 'طلب', 'طلبان', 'طلبات'),
            selects: [
                { name: 'status', label: t('Status', 'الحالة'), options: [{ value: 'all', label: t('All statuses', 'كل الحالات') }].concat(ORDER_STATUSES.map(function (s) { return { value: s, label: t(s.charAt(0).toUpperCase() + s.slice(1), STATUS_AR[s] || s) }; })) },
                { name: 'payment', label: t('Payment', 'الدفع'), options: [{ value: 'all', label: t('All payments', 'كل المدفوعات') }, { value: 'real', label: t('Real only', 'الحقيقية فقط') }, { value: 'test', label: t('Test only', 'التجريبية فقط') }] },
                { name: 'sort', label: t('Sort', 'الترتيب'), options: [{ value: 'newest', label: t('Newest first', 'الأحدث أولًا') }, { value: 'oldest', label: t('Oldest first', 'الأقدم أولًا') }, { value: 'amount-desc', label: t('Highest total', 'الأعلى إجمالًا') }, { value: 'amount-asc', label: t('Lowest total', 'الأقل إجمالًا') }] }
            ]
        });
        html += table('<th>Order</th><th>Customer</th><th class="adm-num">Items</th><th class="adm-num">Total</th><th>Payment</th><th>Status</th><th>Placed</th><th class="adm-num">Actions</th>',
            page.rows.map(function (o) {
                return '<tr>' +
                    '<td class="adm-cell-main adm-nowrap">' + esc(o.order_id || ('#' + o.id)) + '</td>' +
                    '<td><div class="adm-cell-main">' + esc(o.shipping_name || '—') + '</div><div class="adm-cell-sub">' + esc(o.user_email) + '</div></td>' +
                    '<td class="adm-num">' + num(orderItems(o).reduce(function (n, i) { return n + Number(i.quantity || 1); }, 0)) + '</td>' +
                    '<td class="adm-num">' + money(o.total_amount) + '</td>' +
                    '<td>' + testPill(isReal(o) ? 0 : 1) + '</td>' +
                    '<td>' + statusPill(o.status) + '</td>' +
                    '<td class="adm-nowrap"><div class="adm-cell-main">' + esc(ago(o.created_at)) + '</div><div class="adm-cell-sub">' + esc(dateLabel(o.created_at)) + '</div></td>' +
                    '<td><div class="adm-actions"><button class="adm-btn adm-btn--sm" data-order="' + esc(o.id) + '">' + icon('eye') + 'Open</button></div></td>' +
                    '</tr>';
            }).join(''),
            ordersList().length ? emptyState('No orders match', 'Try clearing the search or the filters.')
                : emptyState(t('No orders yet', 'لا توجد طلبات بعد'), t('Orders appear here the moment a customer checks out.', 'تظهر الطلبات هنا لحظة إتمام العميل للشراء.')));
        html += pager('orders', page.page, page.pages, page.total, f.size);
        host.innerHTML = html + '</div>';
    }

    var currentDrawerOrderId = null;

    function openOrderDrawer(orderId) {
        var order = ordersList().filter(function (o) { return String(o.id) === String(orderId); })[0];
        if (!order) return;
        currentDrawerOrderId = order.id;
        var items = orderItems(order);
        var body = '<div class="adm-section-title">Shipping</div><dl class="adm-def">' +
            '<dt>Customer</dt><dd>' + esc(order.shipping_name || '—') + '</dd>' +
            '<dt>Account</dt><dd>' + esc(order.user_email || '—') + '</dd>' +
            '<dt>Phone</dt><dd>' + esc(order.shipping_phone || '—') + '</dd>' +
            '<dt>Address</dt><dd>' + esc(order.shipping_address || '—') + '</dd>' +
            '<dt>Placed</dt><dd>' + esc(dateTimeLabel(order.created_at)) + '</dd>' +
            '<dt>Payment</dt><dd>' + testPill(isReal(order) ? 0 : 1) + ' <span class="adm-hint">' + esc(order.payment_method || '') + '</span></dd>' +
            (Number(order.is_test_order) === 1
                ? '<dt>Marked as test</dt><dd><div class="adm-cell-sub">' + esc(order.test_order_reason || 'reason not recorded') + '</div></dd>'
                : '') +
            '<dt>Status</dt><dd>' + statusPill(order.status) + '</dd>' +
            (Number(order.payment_manual) === 1
                ? '<dt>Manual payment</dt><dd>' + esc(manualLabel(order.payment_method)) +
                  (order.payment_reference ? ' · ref ' + esc(order.payment_reference) : '') +
                  '<div class="adm-hint">Recorded by ' + esc(order.payment_recorded_by || '—') + (order.payment_recorded_at ? ' on ' + esc(dateTimeLabel(order.payment_recorded_at)) : '') + '</div>' +
                  (order.payment_note ? '<div class="adm-hint">' + esc(order.payment_note) + '</div>' : '') +
                  '</dd>'
                : '') +
            '<dt>Workshop</dt><dd>' + (order.workshop_name ? esc(order.workshop_name) : '<span class="adm-hint">Not set</span>') +
            (order.workshop_note ? '<div class="adm-hint">' + esc(order.workshop_note) + '</div>' : '') + '</dd>' +
            (order.customer_note ? '<dt>Customer note</dt><dd>' + esc(order.customer_note) + '</dd>' : '') +
            '</dl>';
        body += '<div id="order-passport"><div class="adm-hint">Loading the passport…</div></div>';
        body += '<div id="order-money"><div class="adm-hint">Loading the split…</div></div>';
        body += '<div class="adm-section-title">Items</div>';
        if (items.length) {
            body += '<div class="adm-items">' + items.map(function (item) {
                var stageOptions = '<option value="">Not started</option>' + PRODUCTION_STAGES.map(function (s) {
                    return '<option value="' + s + '"' + (String(item.production_stage || '') === s ? ' selected' : '') + '>' + STAGE_LABELS[s] + '</option>';
                }).join('');
                return '<div class="adm-item-row"><div><div class="adm-cell-main">' + esc(item.product_name) + '</div>' +
                    '<div class="adm-cell-sub">' + esc(item.architect || '') + (item.selected_size ? ' · size ' + esc(item.selected_size) : '') + (item.selected_color ? ' · ' + esc(item.selected_color) : '') + '</div>' +
                    '<div class="adm-cell-sub" style="margin-top:6px"><select class="adm-select" data-current="' + esc(item.production_stage || '') + '" onchange="window.__luminaSetStage(' + Number(item.id) + ', this.value, this)">' + stageOptions + '</select></div></div>' +
                    '<div class="adm-num">' + Number(item.quantity || 1) + ' × ' + money(item.price) + '</div></div>';
            }).join('') + '</div>';
            body += '<div class="adm-total-row"><span>Order total</span><span>' + money(order.total_amount) + '</span></div>';
        } else {
            body += emptyState('No line items', 'This order has no stored items.');
        }

        drawer.show({
            title: titled('Order ' + (order.order_id || '#' + order.id), 'الطلب ' + (order.order_id || '#' + order.id)),
            sub: esc(order.shipping_name || order.user_email || ''),
            body: body,
            actions: [
                { label: Number(order.payment_manual) === 1 ? 'Edit payment' : 'Record payment', icon: 'banknote', onClick: function () { openManualPaymentDialog(order); } },
                { label: 'Workshop', icon: 'box', onClick: function () { openWorkshopDialog(order); } },
                { label: 'Change status', icon: 'pencil', onClick: function () { openOrderStatusDialog(order); } },
                { label: 'Cancel order', icon: 'x', kind: 'danger', onClick: function () { confirmCancelOrder(order); } }
            ]
        });
        // The request block is appended to the passport card, so it has to wait for
        // the passport to finish rendering or it would be replaced by it.
        loadPassport(order.id)
            .then(function () { return loadCancelRequest(order.id); })
            .then(function () { loadAssignment(order.id); })
            .then(function () { loadMoney(order.id); })
            .then(function () { loadRecommendations(order.id); })
            .then(function () { loadQualityRecords(order.id); });
    }

    // Who is making this order. Nothing is auto-assigned: the admin picks a workshop
    // from the records, and the pick is stored with who made it and when. An
    // unverified workshop can be attached, but not silently: the console asks first
    // and the acknowledgement is kept on the record.
    // The money on an order: what the customer paid, what the workshop charges, what
    // the designer is owed and what LUMINA keeps. The making cost is recorded here,
    // per piece, because the split cannot be computed without it and nothing on the
    // order carried it. A piece with no cost shows no share rather than a guess.
    function loadMoney(orderId) {
        var host = document.getElementById('order-money');
        if (!host) return Promise.resolve();
        return request('/admin/orders/' + orderId + '/money').then(function (data) {
            var target = document.getElementById('order-money');
            if (!target) return;
            var split = data.split;
            var feePerPiece = Math.round(split.fee_per_piece || 0);
            var rows = split.lines.map(function (line) {
                var makingCell = line.making === null
                    ? '<input class="adm-input" style="width:110px;display:inline-block" type="number" step="0.01" min="0" placeholder="' +
                      esc(t('not recorded', 'غير مسجّل')) + '" data-making-cost="' + esc(line.item_id) + '" value="">'
                    : money(line.making) + ' <button class="adm-btn adm-btn--sm adm-btn--icon" data-making-edit="' + esc(line.item_id) + '" title="' + esc(t('Change', 'تغيير')) + '">' + icon('pencil') + '</button>';
                return '<tr>' +
                    '<td class="adm-cell-main">' + esc(line.product_name || '—') + (line.quantity > 1 ? ' ×' + line.quantity : '') + '</td>' +
                    '<td class="adm-num">' + money(line.sale) + '</td>' +
                    '<td class="adm-num">' + makingCell + '</td>' +
                    '<td class="adm-num">' + (line.designer_fee === null ? '—' : money(line.designer_fee)) + '</td>' +
                    '<td class="adm-num">' + (line.lumina_margin === null ? '—' : money(line.lumina_margin)) + '</td>' +
                    '</tr>';
            }).join('');
            var totals = split.totals;
            var note = t(
                'The designer fee is ' + feePerPiece + ' EGP per piece, a flat royalty and not a share of the sale.',
                'حصة المصمم هي ' + feePerPiece + ' جنيهًا عن كل قطعة، مقابل تصميم ثابت وليست نسبة من سعر البيع.'
            );
            if (split.fee_is_launch_rate) {
                note += ' ' + t('This is a launch rate, reviewed after the first ten orders.', 'هذا سعر إطلاق، ويُراجع بعد أول عشرة طلبات.');
            }
            var pending = totals.lines_without_making_cost
                ? '<div class="adm-hint" style="margin-top:6px">' + esc(t(
                    totals.lines_without_making_cost + ' piece(s) have no making cost recorded, so LUMINA\'s margin on them is not known. The designer fee is still counted.',
                    totals.lines_without_making_cost + ' قطعة بلا تكلفة تنفيذ مسجّلة، فهامش LUMINA عليها غير معروف. حصة المصمم محتسبة.'
                )) + '</div>'
                : '';
            target.innerHTML = '<div class="adm-card" style="margin-top:12px"><div class="adm-section-title">' + esc(t('The money on this order', 'المال في هذا الطلب')) + '</div>' +
                '<div class="adm-hint" style="margin-bottom:8px">' + esc(note) + '</div>' +
                '<div class="adm-table-wrap"><table class="adm-table"><thead><tr>' +
                '<th>' + esc(t('Piece', 'القطعة')) + '</th><th class="adm-num">' + esc(t('Sale', 'البيع')) + '</th><th class="adm-num">' + esc(t('Making cost', 'تكلفة التنفيذ')) + '</th><th class="adm-num">' + esc(t('Designer fee', 'حصة المصمم')) + '</th><th class="adm-num">' + esc(t('LUMINA margin', 'هامش LUMINA')) + '</th>' +
                '</tr></thead><tbody>' + rows + '</tbody></table></div>' +
                '<div class="adm-total-row"><span>' + esc(t('Sale', 'البيع')) + '</span><span>' + money(totals.sale) + '</span></div>' +
                '<div class="adm-total-row"><span>' + esc(t('Making cost', 'تكلفة التنفيذ')) + '</span><span>' + money(totals.making) + '</span></div>' +
                '<div class="adm-total-row"><span>' + esc(t('Designer fee', 'حصة المصمم')) + '</span><span>' + money(totals.designer_fee) + '</span></div>' +
                '<div class="adm-total-row"><span>' + esc(t('LUMINA margin', 'هامش LUMINA')) + '</span><span>' + money(totals.lumina_margin) + '</span></div>' +
                pending + '</div>';
            target.querySelectorAll('[data-making-cost]').forEach(function (input) {
                input.addEventListener('change', function () { saveMakingCost(orderId, input); });
            });
            target.querySelectorAll('[data-making-edit]').forEach(function (button) {
                button.addEventListener('click', function () {
                    var id = button.getAttribute('data-making-edit');
                    var cell = button.parentNode;
                    cell.innerHTML = '<input class="adm-input" style="width:110px;display:inline-block" type="number" step="0.01" min="0" data-making-cost="' + esc(id) + '">';
                    var input = cell.querySelector('[data-making-cost]');
                    input.focus();
                    input.addEventListener('change', function () { saveMakingCost(orderId, input); });
                });
            });
        }).catch(function (err) {
            var target = document.getElementById('order-money');
            if (target) target.innerHTML = '<div class="adm-card" style="margin-top:12px"><div class="adm-hint">' + esc(err.message) + '</div></div>';
        });
    }

    function saveMakingCost(orderId, input) {
        var itemId = input.getAttribute('data-making-cost');
        var raw = input.value;
        return request('/admin/orders/' + orderId + '/items/' + itemId + '/making-cost', {
            method: 'PUT',
            body: { making_cost: raw === '' ? null : Number(raw) }
        }).then(function () {
            toast(t('Making cost recorded', 'سُجّلت تكلفة التنفيذ'));
            return loadMoney(orderId);
        }).catch(function (err) {
            toast(err.message, 'error');
        });
    }

    function loadAssignment(orderId) {
        var host = document.getElementById('order-passport');
        if (!host) return Promise.resolve();
        return Promise.all([request('/admin/orders/' + orderId + '/assignment'), request('/admin/production-partners')])
            .then(function (results) {
                var current = results[0] && results[0].current;
                var partners = (results[1] && results[1].partners) || [];
                var target = document.getElementById('order-passport');
                if (!target) return;
                var block = document.createElement('div');
                block.className = 'adm-card';
                block.style.marginTop = '12px';
                var options = partners.map(function (p) {
                    return '<option value="' + p.id + '">' + esc(p.business_name) + ' — ' + esc(p.verification_state) + '</option>';
                }).join('');
                var now = current
                    ? '<div class="adm-cell-sub">Being made by <strong>' + esc(current.business_name) + '</strong> · assigned by ' +
                      esc(current.assigned_by) + ' on ' + esc(dateTimeLabel(current.assigned_at)) +
                      (current.unverified_ack ? ' · <span style="color:#c9a227">attached while ' + esc(current.partner_state_at_assignment) + '</span>' : '') + '</div>'
                    : '<div class="adm-cell-sub">No workshop assigned yet.</div>';
                block.innerHTML = '<div class="adm-section-title">Production workshop</div>' + now +
                    '<div class="adm-field" style="margin-top:8px"><label class="adm-label" for="assign-partner">Assign a workshop</label>' +
                    '<select class="adm-input" id="assign-partner">' + (options || '<option value="">No workshops on record</option>') + '</select></div>' +
                    '<div class="adm-actions" style="margin-top:8px">' +
                    '<button class="adm-btn adm-btn--primary adm-btn--sm" data-assign-order="' + orderId + '">Assign</button>' +
                    '</div>';
                target.appendChild(block);
            })
            .catch(function () { /* the drawer still works without this block */ });
    }

    // What the console suggests for this piece, why, and what it does not know. The
    // suggestion never assigns: the select and the Assign button are the only way a piece
    // moves, and the admin presses it.
    function loadRecommendations(orderId) {
        var order = ordersList().filter(function (o) { return String(o.id) === String(orderId); })[0];
        if (!order) return Promise.resolve();
        var items = orderItems(order);
        if (!items.length) return Promise.resolve();
        return Promise.all(items.map(function (item) {
            return request('/admin/production/recommend/' + item.id)
                .then(function (data) { return { item: item, data: data }; })
                .catch(function () { return { item: item, data: null }; });
        })).then(function (results) {
            var target = document.getElementById('order-passport');
            if (!target) return;
            var block = document.createElement('div');
            block.className = 'adm-card';
            block.style.marginTop = '12px';
            var html = '<div class="adm-section-title">Suggested workshops</div>' +
                '<div class="adm-hint">Ranked on what is recorded: garment match, area, verification, and completed pieces where any exist. Nothing is assigned from here.</div>';
            results.forEach(function (r) {
                html += '<div class="adm-cell-main" style="margin-top:10px">' + esc(r.item.product_name) + '</div>';
                if (!r.data) {
                    html += '<div class="adm-cell-sub">Could not read the suggestions for this piece, so none are shown.</div>';
                    return;
                }
                var piece = r.data.piece || {};
                html += '<div class="adm-cell-sub">Garment type: ' + esc(piece.garment_type || 'not recorded') + ' (' + esc(piece.garment_type_source || 'source not recorded') + ')</div>';
                var list = r.data.recommendations || [];
                if (!list.length) {
                    html += '<div class="adm-cell-sub" style="margin-top:4px">No suggestion to make. ' + esc(r.data.note || '') + '</div>';
                } else {
                    html += '<ol style="margin:6px 0 0 18px;padding:0">' + list.map(function (p) {
                        return '<li class="adm-cell-sub" style="margin-bottom:6px">' +
                            '<strong>' + esc(p.name) + '</strong> · ' + Number(p.score) + ' point(s) · ' +
                            '<button class="adm-btn adm-btn--sm" data-pick-partner="' + Number(p.partner_id) + '">Choose below</button>' +
                            '<div>' + esc((p.reasons || []).join(' · ') || 'No reason recorded') + '</div>' +
                            (p.caveat ? '<div class="adm-hint">' + esc(p.caveat) + '</div>' : '') +
                            '</li>';
                    }).join('') + '</ol>';
                    html += '<div class="adm-hint" style="margin-top:6px">' + esc(r.data.note || '') + '</div>';
                }
                if (r.data.caveat) html += '<div class="adm-hint">' + esc(r.data.caveat) + '</div>';
            });
            block.innerHTML = html;
            target.appendChild(block);
            Array.prototype.forEach.call(block.querySelectorAll('[data-pick-partner]'), function (btn) {
                btn.addEventListener('click', function () {
                    var select = document.getElementById('assign-partner');
                    var wanted = btn.getAttribute('data-pick-partner');
                    if (!select) { toast('The workshop list is not open on this drawer', 'err'); return; }
                    select.value = wanted;
                    if (select.value !== wanted) { toast('That workshop is not in the list above', 'err'); return; }
                    toast('Chosen in the workshop list above. Press Assign to record it.');
                });
            });
        }).catch(function () { /* the drawer still works without suggestions */ });
    }

    // The quality record for each piece in this order: every line names the row behind it,
    // and a line with nothing behind it is missing, not pending.
    function loadQualityRecords(orderId) {
        var order = ordersList().filter(function (o) { return String(o.id) === String(orderId); })[0];
        if (!order) return Promise.resolve();
        var items = orderItems(order);
        if (!items.length) return Promise.resolve();
        return Promise.all(items.map(function (item) {
            return request('/quality/order-items/' + item.id)
                .then(function (data) { return { item: item, passport: data && data.passport }; })
                .catch(function () { return { item: item, passport: null }; });
        })).then(function (results) {
            var target = document.getElementById('order-passport');
            if (!target) return;
            var block = document.createElement('div');
            block.className = 'adm-card';
            block.style.marginTop = '12px';
            var html = '<div class="adm-section-title">Quality record</div>' +
                '<div class="adm-hint">Every line comes from a row. A line with no row behind it is listed as missing, not as pending.</div>';
            results.forEach(function (r) {
                var passport = r.passport;
                html += '<div class="adm-cell-main" style="margin-top:10px">' + esc(r.item.product_name) +
                    ' <span class="adm-hint">piece ' + Number(r.item.id) + '</span></div>';
                if (!passport) {
                    html += '<div class="adm-cell-sub">Could not read the quality record for this piece.</div>';
                    return;
                }
                var record = passport.record || { lines: [], missing: [], complete: false };
                var lines = record.lines || [];
                html += '<div class="adm-cell-sub">' + (record.complete
                    ? 'Complete: every line has a row behind it.'
                    : record.missing.length + ' of ' + lines.length + ' lines missing.') + '</div>';
                html += lines.map(function (line) {
                    return '<div class="adm-cell-sub" style="margin-top:3px">' + (line.present ? '\u2713 ' : '\u2717 ') +
                        esc(line.label) + ': ' + esc(line.evidence) + '</div>';
                }).join('');
            });
            block.innerHTML = html;
            target.appendChild(block);
        }).catch(function () { /* the record adds to the drawer and never blocks it */ });
    }

    function assignPartner(orderId, partnerId, acknowledge) {
        return request('/admin/orders/' + orderId + '/assignment', {
            method: 'POST',
            body: { partner_id: Number(partnerId), acknowledge_unverified: !!acknowledge }
        });
    }

    function runAssignment(orderId, partnerId) {
        var select = document.getElementById('assign-partner');
        var id = partnerId || (select ? select.value : '');
        if (!id) { toast('Choose a workshop first', 'err'); return; }
        assignPartner(orderId, id, false).then(function () {
            toast('Workshop assigned and recorded');
            drawer.close();
            openOrderDrawer(orderId);
        }).catch(function (err) {
            if (err && err.needs_acknowledgement) {
                confirmDialog({
                    title: 'This workshop is not verified',
                    body: '<p>' + esc(err.message) + '</p><p class="adm-hint">Confirming records that you attached an unverified workshop, with your name and the time.</p>',
                    confirmLabel: 'Attach anyway',
                    danger: false,
                    onConfirm: function () { return assignPartner(orderId, id, true); }
                }).then(function (ok) {
                    if (!ok) return;
                    toast('Workshop assigned, with the unverified state on the record');
                    drawer.close();
                    openOrderDrawer(orderId);
                });
                return;
            }
            toast((err && err.message) || 'Could not assign the workshop', 'err');
        });
    }

    // A customer's cancellation request, with the two buttons that decide it. The
    // order only changes when the admin confirms, and the record then names the
    // customer as the party who asked.
    function loadCancelRequest(orderId) {
        var host = document.getElementById('order-passport');
        if (!host) return;
        request('/admin/cancel-requests').then(function (data) {
            var mine = (data.requests || []).filter(function (r) { return String(r.order_id) === String(orderId); })[0];
            if (!mine) return;
            var target = document.getElementById('order-passport');
            if (!target) return;
            var block = document.createElement('div');
            block.className = 'adm-card';
            block.style.marginTop = '12px';
            block.innerHTML = '<div class="adm-section-title">Cancellation requested</div>' +
                '<div class="adm-cell-sub">Asked by ' + esc(mine.user_email) + ' on ' + esc(dateTimeLabel(mine.created_at)) + '</div>' +
                '<div class="adm-cell-sub" style="margin-top:4px">' + esc(mine.reason) + '</div>' +
                '<div class="adm-actions" style="margin-top:8px">' +
                '<button class="adm-btn adm-btn--primary adm-btn--sm" data-cancel-approve="' + mine.id + '">Confirm cancellation</button>' +
                '<button class="adm-btn adm-btn--sm" data-cancel-decline="' + mine.id + '">Decline</button>' +
                '</div>';
            target.appendChild(block);
            var approve = block.querySelector('[data-cancel-approve]');
            var decline = block.querySelector('[data-cancel-decline]');
            if (approve) approve.addEventListener('click', function () { decideCancel(mine.id, 'approve'); });
            if (decline) decline.addEventListener('click', function () { decideCancel(mine.id, 'decline'); });
        }).catch(function () { /* the queue is a convenience, not the drawer's job */ });
    }

    function decideCancel(requestId, decision) {
        var note = decision === 'decline' ? (window.prompt('Why is it staying open? The customer sees this.', '') || '') : '';
        request('/admin/cancel-requests/' + requestId + '/decide', { method: 'POST', body: { decision: decision, note: note } })
            .then(function () {
                toast(decision === 'approve' ? 'Order cancelled at the customer request' : 'Request declined');
                drawer.close();
                return refreshData(['orders', 'stats', 'finance']).then(function () { render(state.view); });
            })
            .catch(function (err) { toast(err.message || 'Could not decide the request', 'error'); });
    }

    // The agreement behind the order, the moves it has been through, and the
    // cancellation if there is one. Read from the order's own passport route.
    function loadPassport(orderId) {
        var host = document.getElementById('order-passport');
        if (!host) return Promise.resolve();
        return request('/orders/' + orderId + '/passport').then(function (data) {
            var target = document.getElementById('order-passport');
            if (!target) return;
            target.innerHTML = passportHtml(data);
        }).catch(function (err) {
            var target = document.getElementById('order-passport');
            if (target) target.innerHTML = '<div class="adm-section-title">Agreement</div><div class="adm-hint">' + esc(err.message || 'The passport could not be read') + '</div>';
        });
    }

    function passportHtml(data) {
        var rows = (data.agreements || []).map(function (a) {
            var bits = [];
            if (a.specification) bits.push('spec v' + a.specification.version);
            if (a.measurement) bits.push('sheet v' + a.measurement.version);
            return '<div class="adm-item-row"><div><div class="adm-cell-main">' + esc(a.design_name) + '</div>' +
                '<div class="adm-cell-sub">' + (bits.length ? esc(bits.join(' · ')) : 'Stock piece, no sheet') + '</div>' +
                '<div class="adm-cell-sub">Agreed ' + esc(dateTimeLabel(a.agreed_at)) + '</div></div>' +
                '<div class="adm-num">' + Number(a.quantity || 1) + ' × ' + money(a.unit_price) + '</div></div>';
        }).join('');
        var stages = (data.stages || []).map(function (s) {
            // A note that is not a move (the customer asking to cancel) has the same
            // stage on both sides; printing "Confirmed → Confirmed" reads like a fault.
            var move = String(s.from_label) === String(s.to_label)
                ? esc(s.to_label)
                : esc(s.from_label) + ' → ' + esc(s.to_label);
            return '<div class="adm-cell-sub">' + esc(dateTimeLabel(s.at)) + ' · ' + move +
                (s.actor ? ' · ' + esc(s.actor) : '') + (s.note ? ' · ' + esc(s.note) : '') + '</div>';
        }).join('');
        var cancel = data.cancellation
            ? '<div class="adm-cell-sub" style="margin-top:6px">Cancelled at <strong>' + esc(data.cancellation.stage_label) + '</strong> · asked by ' +
              esc(data.cancellation.requested_by) + '<div class="adm-hint">' + esc(data.cancellation.reason) + '</div></div>'
            : '';
        return '<div class="adm-section-title">Agreement</div>' +
            (rows || '<div class="adm-hint">No agreement recorded on this order.</div>') +
            '<div class="adm-section-title">Stage history</div>' +
            (stages || '<div class="adm-hint">No stage changes yet.</div>') + cancel;
    }

    function manualLabel(value) {
        var found = MANUAL_METHODS.filter(function (m) { return m.value === value; })[0];
        return found ? found.label : (value || 'Manual');
    }

    function openManualPaymentDialog(order) {
        var body = '<div class="adm-field"><label class="adm-label" for="manual-method">Method</label>' +
            '<select class="adm-select" id="manual-method">' + MANUAL_METHODS.map(function (m) {
                return '<option value="' + m.value + '"' + (String(order.payment_method || '') === m.value ? ' selected' : '') + '>' + m.label + '</option>';
            }).join('') + '</select></div>' +
            '<div class="adm-field"><label class="adm-label" for="manual-reference">Reference</label>' +
            '<input class="adm-input" id="manual-reference" placeholder="Transfer reference, receipt number" value="' + esc(order.payment_reference || '') + '"></div>' +
            '<div class="adm-field"><label class="adm-label" for="manual-note">Note</label>' +
            '<textarea class="adm-input" id="manual-note" rows="3" placeholder="Anything worth remembering about this payment">' + esc(order.payment_note || '') + '</textarea></div>' +
            '<p class="adm-hint">This records money taken outside a gateway. The order is marked paid, counts as revenue, and stays separate from test payments.</p>';
        modal.show({
            title: titled('Record payment · ' + (order.order_id || '#' + order.id), 'سجّل دفعة · ' + (order.order_id || '#' + order.id)),
            body: body,
            actions: [
                { label: 'Cancel', onClick: function () { modal.close(); } },
                {
                    label: 'Record payment', kind: 'primary',
                    onClick: function (btn) {
                        btn.disabled = true;
                        request('/admin/orders/' + order.id + '/manual-payment', {
                            method: 'PUT',
                            body: {
                                method: $('#manual-method').value,
                                reference: $('#manual-reference').value,
                                note: $('#manual-note').value
                            }
                        }).then(function () {
                            modal.close();
                            toast('Payment recorded');
                            return load('orders', true).then(function () { render(state.view); });
                        }).catch(function (err) {
                            btn.disabled = false;
                            toast(err.message || 'Could not record the payment', 'error');
                        });
                    }
                }
            ]
        });
    }

    function openWorkshopDialog(order) {
        var body = '<div class="adm-field"><label class="adm-label" for="workshop-name">Workshop</label>' +
            '<input class="adm-input" id="workshop-name" placeholder="Workshop or atelier name" value="' + esc(order.workshop_name || '') + '"></div>' +
            '<div class="adm-field"><label class="adm-label" for="workshop-note">Note</label>' +
            '<textarea class="adm-input" id="workshop-note" rows="3" placeholder="Anything the customer and the designer should know">' + esc(order.workshop_note || '') + '</textarea></div>';
        modal.show({
            title: titled('Workshop · ' + (order.order_id || '#' + order.id), 'الورشة · ' + (order.order_id || '#' + order.id)),
            body: body,
            actions: [
                { label: 'Cancel', onClick: function () { modal.close(); } },
                {
                    label: 'Save workshop', kind: 'primary',
                    onClick: function (btn) {
                        btn.disabled = true;
                        request('/admin/orders/' + order.id + '/workshop', {
                            method: 'PUT',
                            body: { name: $('#workshop-name').value, note: $('#workshop-note').value }
                        }).then(function () {
                            modal.close();
                            toast('Workshop saved');
                            return load('orders', true).then(function () { render(state.view); });
                        }).catch(function (err) {
                            btn.disabled = false;
                            toast(err.message || 'Could not save the workshop', 'error');
                        });
                    }
                }
            ]
        });
    }

    function openOrderStatusDialog(order) {
        var body = '<div class="adm-field"><label class="adm-label" for="order-status-select">New status</label>' +
            '<select class="adm-select" id="order-status-select">' + ORDER_STATUSES.map(function (s) {
                return '<option value="' + s + '"' + (String(order.status) === s ? ' selected' : '') + '>' + s.charAt(0).toUpperCase() + s.slice(1) + '</option>';
            }).join('') + '</select>' +
            '<p class="adm-hint" style="margin-top:8px">Only a paid order counts as revenue. Moving an order to Cancelled puts its pieces back on sale.</p></div>';
        modal.show({
            title: titled('Order ' + (order.order_id || '#' + order.id), 'الطلب ' + (order.order_id || '#' + order.id)),
            body: body,
            actions: [
                { label: 'Cancel', onClick: function () { modal.close(); } },
                {
                    label: 'Save status', kind: 'primary',
                    onClick: function (btn) {
                        var next = $('#order-status-select').value;
                        if (next === String(order.status)) { modal.close(); return; }
                        btn.disabled = true;
                        request('/admin/orders/' + order.id + '/status', { method: 'PUT', body: { status: next } })
                            .then(function () {
                                modal.onClose = null;
                                modal.close();
                                drawer.close();
                                toast('Order ' + (order.order_id || order.id) + ' is now ' + next);
                                return refreshData(['orders', 'stats', 'finance']);
                            })
                            .then(function () { render(state.view); })
                            .catch(function (err) {
                                btn.disabled = false;
                                toast(err.message, 'err');
                            });
                    }
                }
            ]
        });
    }

    function confirmCancelOrder(order) {
        confirmDialog({
            title: 'Cancel this order?',
            body: '<p>Order <strong>' + esc(order.order_id || order.id) + '</strong> for <strong>' + money(order.total_amount) + '</strong> will be marked cancelled, and its pieces go back on sale.</p>' +
                '<div class="adm-field"><label class="adm-label" for="cancel-reason">Why is it being cancelled? <span class="adm-hint">required, kept on the record</span></label>' +
                '<textarea class="adm-input" id="cancel-reason" rows="2" placeholder="Customer changed their mind, fabric unavailable, duplicate order…"></textarea></div>' +
                '<div class="adm-field"><label class="adm-label" for="cancel-asked-by">Who asked for it? <span class="adm-hint">leave empty if you are the one asking</span></label>' +
                '<input class="adm-input" id="cancel-asked-by" type="text" placeholder="customer@email.com"></div>' +
                '<p class="adm-hint" style="margin-top:8px">The stage the order had reached is recorded with it. The order stays in the record as cancelled.</p>',
            confirmLabel: 'Cancel order',
            busyLabel: 'Cancelling…',
            onConfirm: function () {
                var reasonEl = document.getElementById('cancel-reason');
                var askedEl = document.getElementById('cancel-asked-by');
                var reason = reasonEl ? reasonEl.value.trim() : '';
                if (reason.length < 3) {
                    return Promise.reject(new Error('Write why the order is being cancelled.'));
                }
                return request('/admin/orders/' + order.id + '/status', { method: 'PUT', body: { status: 'cancelled', reason: reason, requested_by: askedEl ? askedEl.value.trim() : '' } })
                    .then(function () {
                        toast('Order ' + (order.order_id || order.id) + ' cancelled');
                        return refreshData(['orders', 'stats', 'finance']);
                    })
                    .then(function () { drawer.close(); render(state.view); });
            }
        });
    }

    /* ---------- products ---------- */

    function filteredProducts() {
        var f = state.filters.products;
        var q = f.q.trim().toLowerCase();
        var rows = productsList().filter(function (p) {
            if (f.status !== 'all' && String(p.status) !== f.status) return false;
            var qty = Number(p.quantity || 0);
            if (f.stock === 'in' && qty > LOW_STOCK) return false;
            if (f.stock === 'low' && !(qty > 0 && qty <= LOW_STOCK)) return false;
            if (f.stock === 'out' && qty > 0) return false;
            if (!q) return true;
            return [p.name, p.architect, p.designerEmail].join(' ').toLowerCase().indexOf(q) !== -1;
        });
        rows.sort(function (a, b) {
            if (f.sort === 'price-desc') return Number(b.price) - Number(a.price);
            if (f.sort === 'price-asc') return Number(a.price) - Number(b.price);
            if (f.sort === 'stock-asc') return Number(a.quantity || 0) - Number(b.quantity || 0);
            if (f.sort === 'name') return String(a.name).localeCompare(String(b.name));
            return Number(b.id) - Number(a.id);
        });
        return rows;
    }

    function productRow(p) {
        var qty = Number(p.quantity || 0);
        var stockTone = qty === 0 ? 'danger' : (qty <= LOW_STOCK ? 'warn' : 'neutral');
        return '<tr>' +
            '<td><div class="adm-product-cell">' +
            (p.img ? '<img class="adm-thumb" src="' + esc(p.img) + '" alt="" loading="lazy" onerror="this.onerror=null;this.src=&quot;assets/img/product-placeholder.svg&quot;">' : '<div class="adm-thumb adm-thumb--empty">' + icon('box') + '</div>') +
            '<div><div class="adm-cell-main" title="' + esc(p.name) + '">' + esc(p.name) + '</div>' +
            '<div class="adm-cell-sub">' + esc(p.architect || p.designerEmail || '') + ' · #' + esc(p.id) + '</div></div></div></td>' +
            '<td class="adm-num">' + money(p.price) + '</td>' +
            '<td class="adm-num">' + pill(stockTone, qty === 0 ? 'Sold out' : qty + ' left') + '</td>' +
            '<td>' + statusPill(p.status) + '</td>' +
            '<td class="adm-nowrap">' + esc(dateLabel(p.created_at)) + '</td>' +
            '<td><div class="adm-actions">' +
            '<button class="adm-btn adm-btn--sm" data-rename="' + esc(p.id) + '" title="Edit the name and description">' + icon('pencil') + 'Edit</button>' +
            (String(p.status) === 'pending'
                ? '<button class="adm-btn adm-btn--sm" data-product-status="' + esc(p.id) + '" data-status="approved" title="Approve">' + icon('check') + '</button>' +
                  '<button class="adm-btn adm-btn--sm" data-product-status="' + esc(p.id) + '" data-status="rejected" title="Reject">' + icon('x') + '</button>'
                : '') +
            // A live listing can be taken off the storefront, and put back later,
            // without deleting the designer's work.
            (String(p.status) === 'approved'
                ? '<button class="adm-btn adm-btn--sm" data-product-status="' + esc(p.id) + '" data-status="rejected" title="Take off the storefront">' + icon('x') + 'Unpublish</button>'
                : '') +
            (String(p.status) === 'rejected'
                ? '<button class="adm-btn adm-btn--sm" data-product-status="' + esc(p.id) + '" data-status="approved" title="Put back on the storefront">' + icon('check') + 'Publish</button>'
                : '') +
            '<button class="adm-btn adm-btn--sm adm-btn--danger adm-btn--icon" data-delete-product="' + esc(p.id) + '" title="Delete">' + icon('trash') + '</button>' +
            '</div></td></tr>';
    }

    function renderProducts() {
        var host = $('#products-body');
        if (!state.data.products) { host.innerHTML = loadingOrError(['products'], 3); return; }
        var f = state.filters.products;
        var rows = filteredProducts();
        var page = slice(rows, f.page, f.size);

        var html = '<div class="adm-card">';
        html += toolbar('products', {
            placeholder: t('Name, designer or id', 'الاسم، أو المصمم، أو المعرّف'),
            countLabel: countOf(rows.length, 'listing', 'listings', 'إعلان', 'إعلانان', 'إعلانات'),
            selects: [
                { name: 'status', label: t('Status', 'الحالة'), options: [{ value: 'all', label: t('All statuses', 'كل الحالات') }, { value: 'approved', label: t('Approved', 'معتمد') }, { value: 'pending', label: t('Pending', 'بانتظار') }, { value: 'rejected', label: t('Rejected', 'مرفوض') }] },
                { name: 'stock', label: 'Stock', options: [{ value: 'all', label: 'Any stock' }, { value: 'in', label: 'In stock' }, { value: 'low', label: 'Low stock' }, { value: 'out', label: 'Sold out' }] },
                { name: 'sort', label: t('Sort', 'الترتيب'), options: [{ value: 'newest', label: t('Newest first', 'الأحدث أولًا') }, { value: 'name', label: t('Name A–Z', 'الاسم أ–ي') }, { value: 'price-desc', label: t('Highest price', 'الأعلى سعرًا') }, { value: 'price-asc', label: t('Lowest price', 'الأقل سعرًا') }, { value: 'stock-asc', label: t('Lowest stock', 'الأقل مخزونًا') }] }
            ]
        });
        html += table('<th>Product</th><th class="adm-num">Price</th><th class="adm-num">Stock</th><th>Status</th><th>Listed</th><th class="adm-num">Actions</th>',
            page.rows.map(productRow).join(''),
            productsList().length ? emptyState('No listings match', 'Try a different search or filter.')
                : emptyState('No listings yet', 'A listing appears here once a designer submits one.'));
        html += pager('products', page.page, page.pages, page.total, f.size);
        host.innerHTML = html + '</div>';
    }

    function openRenameDialog(productId) {
        var product = productsList().filter(function (p) { return String(p.id) === String(productId); })[0];
        if (!product) return;
        // Name and description together: the storefront shows both, and a listing whose
        // description is still the designer's placeholder is worth fixing in one place.
        var body = '<div class="adm-field"><label class="adm-label" for="rename-input">Listing name</label>' +
            '<input class="adm-input" id="rename-input" maxlength="120" value="' + esc(product.name) + '" autocomplete="off">' +
            '<p class="adm-hint">Up to 120 characters. This is the title customers see on the storefront.</p></div>' +
            '<div class="adm-field"><label class="adm-label" for="rename-description">Description</label>' +
            '<textarea class="adm-input" id="rename-description" rows="5" maxlength="2000">' + esc(product.description || '') + '</textarea>' +
            '<p class="adm-hint">What the piece is, in the words a customer uses. At least 20 characters, up to 2000.</p>' +
            '<p class="adm-hint" id="rename-error" style="color:var(--red);display:none"></p></div>';
        modal.show({
            title: titled('Edit listing #' + product.id, 'تعديل الإعلان #' + product.id),
            body: body,
            actions: [
                { label: 'Cancel', onClick: function () { modal.close(); } },
                {
                    label: 'Save', kind: 'primary',
                    onClick: function (btn) {
                        var input = $('#rename-input');
                        var descInput = $('#rename-description');
                        var name = input.value.trim();
                        var description = descInput ? descInput.value.trim() : '';
                        var error = $('#rename-error');
                        if (!name) { error.textContent = 'A name is required.'; error.style.display = 'block'; input.focus(); return; }
                        if (description.length > 0 && description.length < 20) {
                            error.textContent = 'A description needs at least 20 characters, or leave it empty to keep the current one.';
                            error.style.display = 'block';
                            descInput.focus();
                            return;
                        }
                        btn.disabled = true;
                        btn.textContent = 'Saving…';
                        var payload = { name: name };
                        if (description.length >= 20) payload.description = description;
                        request('/products/' + product.id, { method: 'PUT', body: payload })
                            .then(function (updated) {
                                modal.onClose = null;
                                modal.close();
                                toast('Saved “' + (updated && updated.name ? updated.name : name) + '”');
                                return refreshData(['products']);
                            })
                            .then(function () { render(state.view); })
                            .catch(function (err) {
                                btn.disabled = false;
                                btn.textContent = 'Save';
                                error.textContent = err.message;
                                error.style.display = 'block';
                            });
                    }
                }
            ]
        });
        setTimeout(function () { var input = $('#rename-input'); if (input) { input.focus(); input.setSelectionRange(0, input.value.length); } }, 30);
    }

    function setProductStatus(productId, status) {
        var product = productsList().filter(function (p) { return String(p.id) === String(productId); })[0];
        var current = product ? String(product.status) : '';
        var label = status === 'approved'
            ? (current === 'rejected' ? 'Publish' : 'Approve')
            : (current === 'approved' ? 'Unpublish' : 'Reject');
        // The verb and the question are two translated fragments; the listing itself is
        // named in the body, so there is no value in this title.
        var labelAr = { 'Approve': 'اعتمد', 'Publish': 'انشر', 'Unpublish': 'أخفِ', 'Reject': 'ارفض' }[label] || label;
        confirmDialog({
            title: titled(label + ' this listing?', labelAr + ' هذا الإعلان؟'),
            body: '<p><strong>' + esc(product ? product.name : '#' + productId) + '</strong> will be marked <strong>' + status + '</strong>.</p>' +
                (status === 'rejected' ? '<p style="margin-top:8px">The listing disappears from the storefront. The designer keeps it in their portal, and you can publish it again from here.</p>' : ''),
            confirmLabel: label,
            danger: status !== 'approved',
            onConfirm: function () {
                return request('/admin/products/' + productId + '/status', { method: 'PUT', body: { status: status } })
                    .then(function () {
                        toast('Listing ' + status);
                        return refreshData(['products', 'stats']);
                    })
                    .then(function () { render(state.view); });
            }
        });
    }

    function deleteProduct(productId) {
        var product = productsList().filter(function (p) { return String(p.id) === String(productId); })[0];
        confirmDialog({
            title: 'Delete this listing?',
            body: '<p><strong>' + esc(product ? product.name : '#' + productId) + '</strong> is removed from the database, along with its reviews and cart entries.</p>' +
                '<p style="margin-top:8px">This cannot be undone.</p>',
            confirmLabel: 'Delete listing',
            busyLabel: 'Deleting…',
            onConfirm: function () {
                return request('/products/' + productId, { method: 'DELETE' })
                    .then(function () {
                        toast('Listing deleted');
                        return refreshData(['products', 'stats', 'feedbacks']);
                    })
                    .then(function () { render(state.view); });
            }
        });
    }

    /* ---------- moderation ---------- */

    function renderModeration() {
        var host = $('#moderation-body');
        if (!state.data.products) { host.innerHTML = loadingOrError(['products'], 3); return; }
        var pending = pendingProducts().sort(function (a, b) {
            return (parseDate(a.created_at) || 0) - (parseDate(b.created_at) || 0);
        });
        var html = '<div class="adm-note" style="margin-bottom:12px">' + icon('info') +
            '<span>' + (pending.length ? pending.length + ' listing' + (pending.length === 1 ? '' : 's') + ' waiting, oldest first.' : 'Nothing is waiting for review right now.') + '</span></div>';
        if (!pending.length) {
            html += '<div class="adm-card">' + emptyState('Queue is clear', 'New listings from designers land here for approval.') + '</div>';
            host.innerHTML = html;
            return;
        }
        html += '<div class="adm-queue">' + pending.map(function (p) {
            return '<article class="adm-queue-card">' +
                '<div class="adm-queue-media">' +
                (p.img ? '<img class="adm-queue-img" src="' + esc(p.img) + '" alt="" loading="lazy" onerror="this.onerror=null;this.src=&quot;assets/img/product-placeholder.svg&quot;">' : '<div class="adm-queue-img adm-thumb--empty">' + icon('box') + '</div>') +
                '<div><div class="adm-queue-name">' + esc(p.name) + '</div>' +
                '<div class="adm-queue-meta">' + esc(p.architect || p.designerEmail) + '</div>' +
                '<div class="adm-queue-meta">' + money(p.price) + ' · ' + Number(p.quantity || 0) + ' piece' + (Number(p.quantity || 0) === 1 ? '' : 's') + '</div>' +
                '<div class="adm-queue-meta">Submitted ' + esc(ago(p.created_at)) + '</div></div></div>' +
                '<div class="adm-queue-foot">' +
                '<button class="adm-btn adm-btn--sm" data-rename="' + esc(p.id) + '">' + icon('pencil') + 'Rename</button>' +
                '<button class="adm-btn adm-btn--sm adm-btn--danger" data-product-status="' + esc(p.id) + '" data-status="rejected">' + icon('x') + 'Reject</button>' +
                '<button class="adm-btn adm-btn--sm adm-btn--primary" data-product-status="' + esc(p.id) + '" data-status="approved">' + icon('check') + 'Approve</button>' +
                '</div></article>';
        }).join('') + '</div>';
        host.innerHTML = html;
    }

    /* ---------- finished-pieces gallery ---------- */

    // A piece can be shown only when the customer said yes and it is approved here.
    // Approving is refused by the server while the customer has not said yes.
    function renderGallery() {
        var host = $('#gallery-body');
        if (!host) return;
        host.innerHTML = '<div class="adm-card"><div class="adm-card-body adm-muted">Loading pieces…</div></div>';
        request('/admin/gallery').then(function (rows) {
            if (!Array.isArray(rows) || !rows.length) {
                host.innerHTML = '<div class="adm-card">' + emptyState('No delivered pieces yet', 'A piece appears here after a customer answers yes to showing a delivered order.') + '</div>';
                return;
            }
            var ready = rows.filter(function (g) { return g.consent === 'yes' && g.review === 'pending'; }).length;
            var html = '<div class="adm-note" style="margin-bottom:12px">' + icon('info') + '<span>' +
                (ready ? ready + ' piece' + (ready === 1 ? '' : 's') + ' the customer agreed to show, waiting for your approval.' : 'Nothing is waiting for approval.') + '</span></div>';
            html += '<div class="adm-card">' + table('<th>Piece</th><th>Designer</th><th>Ordered</th><th>Customer said</th><th>Review</th><th class="adm-num">Actions</th>',
                rows.map(function (g) {
                    var said = g.consent === 'yes' ? pill('approved', 'Yes') : (g.consent === 'no' ? pill('neutral', 'No') : pill('pending', 'Not asked'));
                    var review = g.review === 'approved' ? pill('approved', 'Shown') : (g.review === 'rejected' ? pill('neutral', 'Not shown') : pill('pending', 'Waiting'));
                    var actions = '';
                    if (g.consent === 'yes' && g.review !== 'approved') actions += '<button class="adm-btn adm-btn--sm adm-btn--primary" data-gallery-review="' + esc(g.id) + '" data-review="approved">' + icon('check') + 'Show</button>';
                    if (g.review === 'approved') actions += '<button class="adm-btn adm-btn--sm" data-gallery-review="' + esc(g.id) + '" data-review="rejected">' + icon('x') + 'Hide</button>';
                    if (g.consent === 'yes' && g.review === 'pending') actions += '<button class="adm-btn adm-btn--sm adm-btn--danger" data-gallery-review="' + esc(g.id) + '" data-review="rejected">' + icon('x') + 'Reject</button>';
                    return '<tr><td class="adm-cell-main">' + esc(g.name) + ' <span class="adm-cell-sub">#' + esc(g.id) + '</span></td><td>' + esc(g.designer_name || '') + '</td><td class="adm-cell-sub">' + esc(g.delivered_at ? LuminaDate.dateLong(g.delivered_at) : '') + '</td><td>' + said + '</td><td>' + review + '</td><td class="adm-num">' + (actions || (g.consent === 'yes' ? '—' : '<span class="adm-cell-sub">Waiting for the customer</span>')) + '</td></tr>';
                }).join('')) + '</div>';
            host.innerHTML = html;
        }).catch(function (err) {
            host.innerHTML = '<div class="adm-card"><div class="adm-card-body adm-muted">' + esc(err.message || 'Could not load the gallery.') + '</div></div>';
        });
    }

    /* ---------- designers ---------- */

    function renderDesigners() {
        var host = $('#designers-body');
        if (!state.data.designers) { host.innerHTML = loadingOrError(['designers'], 3); return; }
        var f = state.filters.designers;
        var q = f.q.trim().toLowerCase();
        var rows = designerStats().filter(function (d) {
            if (!q) return true;
            return [d.name, d.email, d.phone].join(' ').toLowerCase().indexOf(q) !== -1;
        });
        rows.sort(function (a, b) {
            if (f.sort === 'listings') return b.listings - a.listings;
            if (f.sort === 'name') return String(a.name).localeCompare(String(b.name));
            if (f.sort === 'sold') return b.sold - a.sold;
            return b.revenue - a.revenue;
        });
        var page = slice(rows, f.page, f.size);
        var totalRevenue = rows.reduce(function (n, d) { return n + d.revenue; }, 0);

        var html = '<div class="adm-stats" style="grid-template-columns:repeat(3,minmax(0,1fr))">' +
            statCard({ icon: 'palette', label: 'Designers', value: num(rows.length), note: rows.filter(function (d) { return d.pending > 0; }).length + ' with listings in review' }) +
            statCard({ icon: 'box', label: 'Listings', value: num(rows.reduce(function (n, d) { return n + d.listings; }, 0)), note: rows.reduce(function (n, d) { return n + d.approved; }, 0) + ' approved' }) +
            statCard({ icon: 'banknote', label: 'Designer revenue', value: money(totalRevenue), tone: 'gold', note: 'Paid, real orders only' }) +
            '</div>';

        html += '<div class="adm-card">';
        html += toolbar('designers', {
            placeholder: t('Name, email or phone', 'الاسم، أو البريد، أو الهاتف'),
            countLabel: countOf(rows.length, 'designer', 'designers', 'مصمم', 'مصممان', 'مصممون'),
            selects: [{ name: 'sort', label: t('Sort', 'الترتيب'), options: [{ value: 'revenue', label: 'Highest revenue' }, { value: 'sold', label: 'Most pieces sold' }, { value: 'listings', label: 'Most listings' }, { value: 'name', label: t('Name A–Z', 'الاسم أ–ي') }] }]
        });
        html += table('<th>Designer</th><th>Tier</th><th class="adm-num">Listings</th><th class="adm-num">In review</th><th class="adm-num">Pieces sold</th><th class="adm-num">Revenue</th><th class="adm-num">Actions</th>',
            page.rows.map(function (d) {
                return '<tr>' +
                    '<td><div class="adm-product-cell"><div class="adm-avatar">' + esc(initials(d.name)) + '</div>' +
                    '<div><div class="adm-cell-main">' + esc(d.name) + '</div><div class="adm-cell-sub">' + esc(d.email) + '</div></div></div></td>' +
                    '<td>' + pill(d.tier === 'pro' || d.tier === 'elite' ? 'confirmed' : 'neutral', d.tier || 'free') + '</td>' +
                    '<td class="adm-num">' + num(d.listings) + '</td>' +
                    '<td class="adm-num">' + (d.pending ? '<span style="color:var(--amber)">' + num(d.pending) + '</span>' : '0') + '</td>' +
                    '<td class="adm-num">' + num(d.sold) + '</td>' +
                    '<td class="adm-num">' + money(d.revenue) + '</td>' +
                    '<td><div class="adm-actions"><button class="adm-btn adm-btn--sm" data-designer="' + esc(d.email) + '">' + icon('eye') + 'Open</button>' +
                        '<button class="adm-btn adm-btn--sm" data-verify-designer="' + esc(d.email) + '">' + icon('badge') + 'Verification</button>' +
                        '<button class="adm-btn adm-btn--sm" data-message-designer="' + esc(d.id) + '" data-name="' + esc(d.username || '') + '">' + icon('chat') + 'Message</button></div></td>' +
                    '</tr>';
            }).join(''),
            emptyState('No designers yet', 'Designer accounts appear here once they sign up.'));
        html += pager('designers', page.page, page.pages, page.total, f.size);
        host.innerHTML = html + '</div>';
    }

    function openDesignerDrawer(email) {
        var d = designerStats().filter(function (x) { return String(x.email).toLowerCase() === String(email).toLowerCase(); })[0];
        if (!d) return;
        var listings = productsList().filter(function (p) { return String(p.designerEmail).toLowerCase() === String(email).toLowerCase(); });
        var soldItems = [];
        ordersList().forEach(function (o) {
            if (!isPaid(o) || !isReal(o)) return;
            orderItems(o).forEach(function (item) {
                if (String(item.designerEmail).toLowerCase() === String(email).toLowerCase()) {
                    soldItems.push({ order: o, item: item });
                }
            });
        });
        var body = '<dl class="adm-def">' +
            '<dt>Email</dt><dd>' + esc(d.email) + '</dd>' +
            '<dt>Phone</dt><dd>' + esc(d.phone || '—') + '</dd>' +
            '<dt>Address</dt><dd>' + esc(d.address || '—') + '</dd>' +
            '<dt>Tier</dt><dd>' + esc(d.tier || 'free') + '</dd>' +
            '<dt>Revenue</dt><dd>' + money(d.revenue) + ' <span class="adm-hint">from ' + num(d.sold) + ' paid piece' + (d.sold === 1 ? '' : 's') + '</span></dd>' +
            '<dt>Listings</dt><dd>' + num(d.listings) + ' total · ' + num(d.approved) + ' approved · ' + num(d.pending) + ' in review</dd>' +
            '</dl>';
        if (d.bio) body += '<div class="adm-section-title">Bio</div><p class="adm-hint">' + esc(d.bio) + '</p>';
        body += '<div class="adm-section-title">Listings</div>';
        body += listings.length ? '<div class="adm-items">' + listings.map(function (p) {
            return '<div class="adm-item-row"><div><div class="adm-cell-main">' + esc(p.name) + '</div>' +
                '<div class="adm-cell-sub">' + money(p.price) + ' · ' + Number(p.quantity || 0) + ' left</div></div>' +
                '<div class="adm-num">' + statusPill(p.status) + '</div></div>';
        }).join('') + '</div>' : emptyState('No listings', 'This designer has not listed anything yet.');
        body += '<div class="adm-section-title">Paid sales</div>';
        body += soldItems.length ? '<div class="adm-items">' + soldItems.map(function (s) {
            return '<div class="adm-item-row"><div><div class="adm-cell-main">' + esc(s.item.product_name) + '</div>' +
                '<div class="adm-cell-sub">' + esc(s.order.order_id || '#' + s.order.id) + ' · ' + esc(dateLabel(s.order.created_at)) + '</div></div>' +
                '<div class="adm-num">' + money(Number(s.item.price) * Number(s.item.quantity || 1)) + '</div></div>';
        }).join('') + '</div>' : emptyState('No paid sales', 'Nothing sold through a real payment yet.');

        drawer.show({
            title: d.name,
            sub: esc(d.email),
            body: body,
            actions: [{ label: 'View their listings', icon: 'box', onClick: function () { drawer.close(); navigate('products', { q: d.email }); } }]
        });
    }

    /* ---------- measurements ---------- */

    // Sheets waiting for a decision. Clearing one is what lets its pieces into
    // production, so it is the only action with no note attached.
    function reviewSheet(id, decision, note) {
        return request('/admin/measurements/' + id + '/review', { method: 'PUT', body: { decision: decision, note: note || '' } })
            .then(function () {
                toast(decision === 'clear' ? 'Sheet cleared, its pieces can be cut' : 'Sheet marked ' + decision);
                return load('measurements', true);
            })
            .then(function () { render(state.view); })
            .catch(function (err) { toast(err.message || 'Could not save the review', 'error'); });
    }

    // What this customer's numbers have done over time, which moves are unusual and the
    // rule each one broke, what is missing or impossible, and what a re-measure would ask
    // about. Nothing is sent from here: the button fills the review, the admin presses it.
    function openFitHistory(sheetId) {
        modal.show({
            title: 'Fit history',
            body: '<div id="fit-history-body"><div class="adm-muted">Reading the versions…</div></div>',
            actions: [{ label: 'Close', onClick: function () { modal.close(); } }]
        });
        request('/admin/fit-intel/sheet/' + sheetId).then(function (data) {
            var host = document.getElementById('fit-history-body');
            if (!host) return;
            var sheet = data.sheet || {};
            var history = data.history || {};
            var html = '<div class="adm-cell-main">' + esc(sheet.garment_label || sheet.garment_type || 'garment') + ' · ' + esc(sheet.user_email || '') + '</div>' +
                '<div class="adm-hint">Version ' + Number(sheet.version || 1) + ' · ' + Number(history.version_count || 0) +
                ' version(s) on record · status ' + esc(sheet.status || 'unknown') + '</div>' +
                '<div class="adm-hint">' + esc(history.note || '') + '</div>';

            if ((data.fields || []).length) {
                html += '<div class="adm-section-title" style="margin-top:12px">Each number, and where it came from</div>' +
                    data.fields.map(function (field) {
                        return '<div class="adm-cell-sub" style="margin-bottom:4px">' + esc(field.label) + ': ' +
                            (field.value === null || field.value === undefined ? '—' : field.value + ' cm') +
                            ' · ' + esc(field.provenance) + '</div>';
                    }).join('');
            }

            html += '<div class="adm-section-title" style="margin-top:12px">The numbers over time</div>' +
                ((history.fields || []).map(function (field) {
                    var moves = (field.changes || []).length
                        ? field.changes.map(function (c) {
                            return c.delta === 0 ? 'unchanged at v' + c.to_version : (c.delta > 0 ? '+' : '') + c.delta + ' cm at v' + c.to_version;
                        }).join(', ')
                        : 'no change recorded';
                    return '<div class="adm-cell-sub">' + esc(field.label) + ': ' +
                        (field.latest === null || field.latest === undefined ? 'not recorded' : field.latest + ' cm') +
                        ' <span class="adm-hint">(' + esc(moves) + ')</span></div>';
                }).join('') || '<div class="adm-cell-sub">No numbers on this sheet.</div>');
            if ((history.extra_fields || []).length) {
                html += '<div class="adm-hint">Also on the sheet, not defined for this garment: ' +
                    esc(history.extra_fields.map(function (f) { return f.key; }).join(', ')) + '</div>';
            }

            html += '<div class="adm-section-title" style="margin-top:12px">Unusual changes</div>';
            html += (data.flags || []).length
                ? data.flags.map(function (flag) {
                    return '<div class="adm-cell-sub">' + pill(flag.severity === 'high' ? 'pending' : 'neutral', flag.kind.replace(/_/g, ' ')) + ' ' + esc(flag.reason) + '</div>';
                }).join('')
                : '<div class="adm-cell-sub">Nothing is unusual by the rule this record uses: a circumference moving more than 4 cm or a length more than 3 cm between versions, or a number that goes up and comes back down.</div>';

            html += '<div class="adm-section-title" style="margin-top:12px">Missing or impossible</div>';
            html += (data.problems || []).length
                ? data.problems.map(function (problem) {
                    return '<div class="adm-cell-sub">' + pill(problem.kind === 'missing' ? 'neutral' : 'pending', problem.kind.replace(/_/g, ' ')) + ' ' + esc(problem.reason) + '</div>';
                }).join('')
                : '<div class="adm-cell-sub">Every number this garment needs is present, in range, and possible next to the others.</div>';

            var feedback = data.feedback || {};
            html += '<div class="adm-section-title" style="margin-top:12px">What the delivered pieces said</div>' +
                '<div class="adm-cell-sub">' + esc(feedback.summary || '') + '</div>' +
                ((feedback.rows || []).map(function (row) {
                    return '<div class="adm-cell-sub" style="margin-top:4px">' +
                        esc((row.sentences || []).join(' ')) + '</div>';
                }).join(''));

            var remeasure = data.remeasure || {};
            html += '<div class="adm-section-title" style="margin-top:12px">Re-measure</div>' +
                '<div class="adm-cell-sub">' + esc(remeasure.note || '') + '</div>';
            if (remeasure.needed) {
                html += '<div class="adm-actions" style="margin-top:8px">' +
                    '<button class="adm-btn adm-btn--primary adm-btn--sm" data-fit-remeasure="' + Number(sheetId) + '">Ask for a re-measure of these</button>' +
                    '</div>';
            }
            if (data.caveat) html += '<div class="adm-hint" style="margin-top:8px">' + esc(data.caveat) + '</div>';
            host.innerHTML = html;
            var btn = host.querySelector('[data-fit-remeasure]');
            if (btn) {
                btn.addEventListener('click', function () { askRemeasureFromHistory(Number(sheetId), remeasure); });
            }
        }).catch(function (err) {
            var host = document.getElementById('fit-history-body');
            if (host) host.innerHTML = '<div class="adm-muted">' + esc(err.message || 'The fit history could not be read') + '</div>';
        });
    }

    // The suggestion fills the same review request the recheck loop already reads, and the
    // customer is only shown the fields named here.
    function askRemeasureFromHistory(sheetId, remeasure) {
        request('/admin/measurements/' + sheetId + '/review', {
            method: 'PUT',
            body: { decision: 're_measure', note: remeasure.customer_note || remeasure.note || '', fields: remeasure.fields || [] }
        }).then(function () {
            toast('Re-measure requested for ' + (remeasure.fields || []).join(', '));
            modal.close();
            return load('measurements', true);
        }).then(function () { render(state.view); })
            .catch(function (err) { toast(err.message || 'Could not request the re-measure', 'err'); });
    }

    // The fit history in one line, so the reviewer sees whether the numbers moved or went
    // missing before opening anything. The History button holds the reasons.
    function fitLine(fit) {
        if (!fit) return '';
        var bits = [];
        bits.push(fit.versions === 1 ? '1 version on record' : fit.versions + ' versions on record');
        if (fit.flagged) bits.push(fit.flagged === 1 ? '1 unusual change' : fit.flagged + ' unusual changes');
        else bits.push('nothing unusual');
        if (fit.problems) bits.push(fit.problems === 1 ? '1 number missing or impossible' : fit.problems + ' numbers missing or impossible');
        else bits.push('every number present');
        var line = '<div class="adm-cell-sub">' + esc(bits.join(' · ')) + '</div>';
        if (fit.remeasure_needed) {
            line += '<div class="adm-cell-sub">' + pill('pending', 're-measure suggested') +
                ' <span class="adm-hint">' + esc((fit.remeasure_fields || []).join(', ')) + '</span></div>';
        }
        if (fit.feedback_summary) line += '<div class="adm-cell-sub">' + esc(fit.feedback_summary) + '</div>';
        return line;
    }

    function renderMeasurements() {
        var host = $('#measurements-body');
        if (!state.data.measurements) { host.innerHTML = loadingOrError(['measurements'], 3); return; }
        var sheets = state.data.measurements.sheets || [];
        var html = '<div class="adm-card">';
        if (sheets.length === 0) {
            html += '<div class="adm-empty">No sheets waiting. A sheet appears here as soon as a customer submits one.</div>';
        } else {
            html += table('<th>Customer</th><th>Garment</th><th>Method</th><th>Waiting</th><th>Estimator</th><th class="adm-num">Actions</th>',
                sheets.map(function (sheet) {
                    var values = sheet.values || {};
                    // What the customer sees, shown to the reviewer: each number with
                    // the status it carries and the reason behind it, so the decision
                    // is made on the same facts.
                    var conf = (sheet.confidence && sheet.confidence.fields) || [];
                    var numbers = conf.length
                        ? conf.map(function (f) {
                            return esc(f.label_en) + ' ' + (f.value === null || f.value === undefined ? '—' : esc(String(f.value)))
                                + ' <span class="adm-cell-sub">' + esc(f.status_en) + '</span>';
                        }).join(' · ')
                        : Object.keys(values).map(function (k) { return k + ' ' + values[k]; }).join(' · ');
                    var toCheck = conf.filter(function (f) { return f.status === 'needs_confirmation' || f.status === 'recheck_recommended'; });
                    var confReasons = toCheck.map(function (f) {
                        return '<div class="adm-cell-sub">' + esc(f.label_en) + ': ' + esc(f.reason_en || '') + '</div>';
                    }).join('');
                    var riskPill = toCheck.length > 0 ? pill('pending', toCheck.length + ' to check')
                        : (sheet.risk === 'flagged' ? pill('pending', 'check ' + (sheet.questions || []).length)
                            : (sheet.risk === 'no-photos' ? pill('neutral', 'no photos') : pill('approved', 'quiet')));
                    var questions = (sheet.questions || []).map(function (q) {
                        return '<div class="adm-cell-sub">' + esc(q.field) + ': read ' + esc(String(q.estimate)) + ', entered ' + esc(String(q.entered)) + '</div>';
                    }).join('');
                    var contested = (sheet.contested || []).length ? '<div class="adm-cell-sub">Customer is sure about: ' + esc((sheet.contested || []).join(', ')) + '</div>' : '';
                    return '<tr>' +
                        '<td><div class="adm-cell-main">' + esc(sheet.username || sheet.user_email) + '</div><div class="adm-cell-sub">' + esc(sheet.user_email) + '</div></td>' +
                        '<td>' + esc(sheet.garment_type) + '<div class="adm-cell-sub">' + numbers + '</div>' + confReasons + fitLine(sheet.fit) + '</td>' +
                        '<td class="adm-hint">' + esc(sheet.method) + '</td>' +
                        '<td class="adm-hint">' + num(sheet.waiting_minutes) + ' min</td>' +
                        '<td>' + riskPill + questions + contested + '</td>' +
                        '<td><div class="adm-actions">' +
                        '<button class="adm-btn adm-btn--primary" data-sheet-clear="' + sheet.id + '">Clear</button>' +
                        '<button class="adm-btn" data-sheet-flag="' + sheet.id + '">Flag</button>' +
                        '<button class="adm-btn" data-sheet-hold="' + sheet.id + '">Hold</button>' +
                        '<button class="adm-btn" data-fit-history="' + sheet.id + '">History</button>' +
                        '<button class="adm-btn adm-btn--danger" data-sheet-delete="' + sheet.id + '">Delete</button>' +
                        '</div></td>' +
                        '</tr>';
                }).join(''));
        }
        html += '</div>';
        host.innerHTML = html;
    }

    /* ---------- customers ---------- */

    function renderCustomers() {
        var host = $('#customers-body');
        if (!state.data.users) { host.innerHTML = loadingOrError(['users'], 3); return; }
        var f = state.filters.customers;
        var q = f.q.trim().toLowerCase();
        var rows = customerStats().filter(function (u) {
            if (f.role !== 'all' && String(u.role) !== f.role) return false;
            if (!q) return true;
            return [u.name, u.email].join(' ').toLowerCase().indexOf(q) !== -1;
        });
        rows.sort(function (a, b) {
            if (f.sort === 'orders') return b.orders - a.orders;
            if (f.sort === 'name') return String(a.name).localeCompare(String(b.name));
            return b.spend - a.spend;
        });
        var page = slice(rows, f.page, f.size);

        var orphans = orphanOrders();
        var orphanCount = orphans.reduce(function (sum, o) { return sum + o.orders; }, 0);
        var orphanValue = orphans.reduce(function (sum, o) { return sum + o.spend; }, 0);
        var html = '';
        if (orphanCount > 0) {
            html += '<div class="adm-card"><div class="adm-hint">' +
                num(orphanCount) + ' order' + (orphanCount === 1 ? '' : 's') + ' from ' + orphans.length +
                ' address' + (orphans.length === 1 ? '' : 'es') + ' with no account: ' + money(orphanValue) +
                ' of paid value. They are not in the list below because there is no account to show them against, and they are not hidden either. ' +
                orphans.slice(0, 5).map(function (o) { return esc(o.email) + ' (' + num(o.orders) + ')'; }).join(', ') +
                (orphans.length > 5 ? ', and ' + (orphans.length - 5) + ' more' : '') +
                '.</div></div>';
        }
        html += '<div class="adm-card">';
        html += toolbar('customers', {
            placeholder: t('Name or email', 'الاسم أو البريد'),
            countLabel: countOf(rows.length, 'account', 'accounts', 'حساب', 'حسابان', 'حسابات'),
            selects: [
                { name: 'role', label: 'Role', options: [{ value: 'all', label: 'All roles' }, { value: 'user', label: 'Customers' }, { value: 'designer', label: 'Designers' }] },
                { name: 'sort', label: t('Sort', 'الترتيب'), options: [{ value: 'spend', label: 'Highest spend' }, { value: 'orders', label: 'Most orders' }, { value: 'name', label: t('Name A–Z', 'الاسم أ–ي') }] }
            ]
        });
        html += table('<th>Account</th><th>Role</th><th>Tier</th><th>Verified</th><th class="adm-num">Orders</th><th class="adm-num">Spend</th><th class="adm-num">Actions</th>',
            page.rows.map(function (u) {
                return '<tr>' +
                    '<td><div class="adm-product-cell"><div class="adm-avatar">' + esc(initials(u.name)) + '</div>' +
                    '<div><div class="adm-cell-main">' + esc(u.name) + '</div><div class="adm-cell-sub">' + esc(u.email) + '</div></div></div></td>' +
                    '<td>' + pill(u.role === 'designer' ? 'processing' : 'neutral', u.role) + '</td>' +
                    '<td class="adm-hint">' + esc(u.tier || 'free') + '</td>' +
                    '<td>' + (u.verified ? pill('approved', 'Verified') : pill('pending', 'Unverified')) + '</td>' +
                    '<td class="adm-num">' + num(u.orders) + '</td>' +
                    '<td class="adm-num">' + money(u.spend) + '</td>' +
                    '<td><div class="adm-actions">' +
                    (u.verified ? '' : '<button class="adm-btn adm-btn--sm adm-btn--icon" data-verify-user="' + esc(u.id) + '" title="Mark verified">' + icon('shield') + '</button>') +
                    '<button class="adm-btn adm-btn--sm adm-btn--danger adm-btn--icon" data-delete-user="' + esc(u.id) + '" title="Delete account">' + icon('trash') + '</button></div></td>' +
                    '</tr>';
            }).join(''),
            usersList().length ? emptyState('No accounts match', 'Try a different search.')
                : emptyState('No accounts yet', 'Customers and designers appear here when they sign up.'));
        html += pager('customers', page.page, page.pages, page.total, f.size);
        host.innerHTML = html + '</div>';
    }

    // Marks an account verified when its verification mail never arrived. It flips
    // the flag only: no password reset, no sign-in on the account's behalf. The
    // backend records which admin did it.
    function verifyUser(userId) {
        var user = customerStats().filter(function (u) { return String(u.id) === String(userId); })[0];
        confirmDialog({
            title: 'Mark this account verified?',
            body: '<p>' + titled('<strong>' + esc(user ? user.name : '#' + userId) + '</strong> (' + esc(user ? user.email : '') + ') will be able to sign in with its own password.', '<strong>' + esc(user ? user.name : '#' + userId) + '</strong> (' + esc(user ? user.email : '') + ') سيتمكن من تسجيل الدخول بكلمة المرور الخاصة به.') + '</p>' +
                '<p style="margin-top:8px">This only flips the verified flag. It does not reset the password and does not sign anyone in. Use it when the verification email never arrived.</p>',
            confirmLabel: 'Mark verified',
            busyLabel: 'Marking…',
            onConfirm: function () {
                return request('/admin/users/' + userId + '/verify', { method: 'PUT' })
                    .then(function () { toast('Account marked verified'); return refreshData(['users', 'stats']); })
                    .then(function () { render(state.view); });
            }
        });
    }

    function deleteUser(userId) {
        var user = customerStats().filter(function (u) { return String(u.id) === String(userId); })[0];
        confirmDialog({
            title: 'Delete this account?',
            body: '<p><strong>' + esc(user ? user.name : '#' + userId) + '</strong> (' + esc(user ? user.email : '') + ') will be removed from the users table. This cannot be undone from this screen.</p>' +
                '<p style="margin-top:8px">Their past orders stay in the record. Administrator accounts cannot be deleted here.</p>',
            confirmLabel: 'Delete account',
            busyLabel: 'Deleting…',
            onConfirm: function () {
                return request('/admin/users/' + userId, { method: 'DELETE' })
                    .then(function () { toast('Account deleted'); return refreshData(['users', 'stats']); })
                    .then(function () { render(state.view); });
            }
        });
    }

    /* ---------- feedback ---------- */

    /* ---------- materials ---------- */

    // The fabric library: what LUMINA can cut from, what it costs, and whether it can
    // be had right now. The price and the availability are separate on purpose.
    var materialCache = null;

    function loadMaterials(force) {
        if (materialCache && !force) return Promise.resolve(materialCache);
        return request('/admin/materials').then(function (data) {
            materialCache = data.materials || [];
            return materialCache;
        });
    }

    function renderMaterials() {
        var host = $('#materials-body');
        if (!host) return;
        host.innerHTML = '<div class="adm-card"><div class="adm-card-body adm-muted">Loading the library…</div></div>';
        loadMaterials(true).then(function (rows) {
            var html = '<div class="adm-card">';
            if (!rows.length) {
                html += '<div class="adm-empty">No materials yet. Add the first fabric and it becomes available to designers.</div>';
            } else {
                html += table('<th>Material</th><th>Category</th><th>Supplier</th><th>Price</th><th>Seen</th><th>Minimum</th><th>Suits</th><th>Availability</th><th class="adm-num">Actions</th>',
                    rows.map(function (m) {
                        var availability = AVAILABILITY.map(function (state) {
                            return '<option value="' + state.value + '"' + (m.availability === state.value ? ' selected' : '') + '>' + state.label + '</option>';
                        }).join('');
                        var facts = [];
                        if (m.composition) facts.push(esc(m.composition));
                        if (m.gsm) facts.push(m.gsm + ' gsm');
                        if (m.colours && m.colours.length) facts.push(m.colours.join(', '));
                        return '<tr>' +
                            '<td><div class="adm-cell-main">' + esc(m.name) + '</div>' +
                            '<div class="adm-cell-sub">' + (facts.length ? facts.join(' · ') : 'Composition and weight not recorded') + '</div></td>' +
                            '<td class="adm-hint">' + esc(m.category) + '</td>' +
                            '<td class="adm-hint">' + esc(m.supplier || '—') + '</td>' +
                            '<td>' + esc(m.price_label) + (m.quote_only ? '<div class="adm-cell-sub">no number published</div>' : '') + '</td>' +
                            '<td class="adm-hint">' + esc(m.price_seen_on || '—') + '</td>' +
                            '<td class="adm-hint">' + esc(m.minimum_order || '—') + '</td>' +
                            '<td class="adm-hint">' + esc((m.suitable_garments || []).join(', ') || 'none set') + '</td>' +
                            '<td><select class="adm-select" data-material-availability="' + m.id + '">' + availability + '</select>' +
                            (m.availability_changed_by ? '<div class="adm-cell-sub">' + esc(m.availability_changed_by) + '</div>' : '') + '</td>' +
                            '<td><div class="adm-actions"><button class="adm-btn adm-btn--sm" data-material-edit="' + m.id + '">Edit</button>' +
                            '<button class="adm-btn adm-btn--sm adm-btn--danger adm-btn--icon" data-material-delete="' + m.id + '" title="Delete material">' + icon('trash') + '</button></div></td>' +
                            '</tr>';
                    }).join(''));
            }
            html += '</div>';
            host.innerHTML = html;
            $$('[data-material-availability]').forEach(function (select) {
                select.addEventListener('change', function () {
                    var id = select.getAttribute('data-material-availability');
                    request('/admin/materials/' + id + '/availability', { method: 'PUT', body: { availability: select.value } })
                        .then(function () { toast('Availability updated'); materialCache = null; renderMaterials(); })
                        .catch(function (err) { toast(err.message || 'Could not change the availability', 'error'); });
                });
            });
            $$('[data-material-delete]').forEach(function (button) {
                button.addEventListener('click', function () {
                    var id = button.getAttribute('data-material-delete');
                    var found = rows.filter(function (m) { return String(m.id) === String(id); })[0];
                    if (!found) return;
                    confirmDialog({
                        title: 'Delete this material?',
                        body: '<p><strong>' + esc(found.name) + '</strong> will be removed from the library, so designers can no longer pick it. Any order that already agreed on it keeps the name on its record.</p>',
                        confirmLabel: 'Delete material',
                        onConfirm: function () {
                            return request('/admin/materials/' + id, { method: 'DELETE' }).then(function () {
                                toast('Material deleted');
                                materialCache = null;
                                renderMaterials();
                            });
                        }
                    });
                });
            });
            $$('[data-material-edit]').forEach(function (button) {
                button.addEventListener('click', function () {
                    var id = button.getAttribute('data-material-edit');
                    var found = rows.filter(function (m) { return String(m.id) === String(id); })[0];
                    if (found) openMaterialDialog(found);
                });
            });
        }).catch(function (err) {
            host.innerHTML = '<div class="adm-card"><div class="adm-card-body adm-muted">' + esc(err.message || 'The library could not be read') + '</div></div>';
        });
    }

    function openMaterialDialog(material) {
        var m = material || { category: 'knit', availability: 'available', price_currency: 'EGP', suitable_garments: [] };
        var isNew = !material;
        var garmentBoxes = GARMENT_CHOICES.map(function (g) {
            var checked = (m.suitable_garments || []).indexOf(g.value) !== -1 ? ' checked' : '';
            return '<label class="adm-check"><input type="checkbox" data-garment value="' + g.value + '"' + checked + '> ' + g.label + '</label>';
        }).join('');
        var body =
            '<div class="adm-field"><label class="adm-label" for="mat-name">Name</label><input class="adm-input" id="mat-name" value="' + esc(m.name || '') + '" placeholder="Cotton lycra single"></div>' +
            '<div class="adm-field"><label class="adm-label" for="mat-category">Category</label><select class="adm-select" id="mat-category">' +
                MATERIAL_CATEGORIES.map(function (c) { return '<option value="' + c + '"' + (m.category === c ? ' selected' : '') + '>' + c + '</option>'; }).join('') + '</select></div>' +
            '<div class="adm-field"><label class="adm-label" for="mat-composition">Composition</label><input class="adm-input" id="mat-composition" value="' + esc(m.composition || '') + '" placeholder="95% cotton, 5% elastane"></div>' +
            '<div class="adm-field"><label class="adm-label" for="mat-gsm">Weight in gsm</label><input class="adm-input" id="mat-gsm" type="number" min="1" max="2000" value="' + (m.gsm || '') + '" placeholder="180"></div>' +
            '<div class="adm-field"><label class="adm-label" for="mat-colours">Colours <span class="adm-hint">comma separated</span></label><input class="adm-input" id="mat-colours" value="' + esc((m.colours || []).join(', ')) + '" placeholder="Black, White, Sand"></div>' +
            '<div class="adm-field"><label class="adm-label" for="mat-supplier">Supplier</label><input class="adm-input" id="mat-supplier" value="' + esc(m.supplier || '') + '" placeholder="Texly"></div>' +
            '<div class="adm-field"><label class="adm-check"><input type="checkbox" id="mat-quote-only"' + (m.quote_only ? ' checked' : '') + '> Quote only, no published price</label></div>' +
            '<div class="adm-field"><label class="adm-label" for="mat-price">Price seen</label><input class="adm-input" id="mat-price" type="number" step="0.01" min="0" value="' + (m.price_amount === null || m.price_amount === undefined ? '' : m.price_amount) + '" placeholder="142.70"></div>' +
            '<div class="adm-field"><label class="adm-label" for="mat-unit">Price is for</label><select class="adm-select" id="mat-unit">' +
                MATERIAL_UNITS.map(function (u) { return '<option value="' + u.value + '"' + (m.price_unit === u.value ? ' selected' : '') + '>' + u.label + '</option>'; }).join('') + '</select></div>' +
            '<div class="adm-field"><label class="adm-label" for="mat-seen">Date the price was seen</label><input class="adm-input" id="mat-seen" type="date" value="' + esc(m.price_seen_on || '') + '"></div>' +
            '<div class="adm-field"><label class="adm-label" for="mat-source">Where it was seen</label><input class="adm-input" id="mat-source" value="' + esc(m.price_source || '') + '" placeholder="Supplier quote, 13 Dec 2026"></div>' +
            '<div class="adm-field"><label class="adm-label" for="mat-minimum">Minimum order</label><input class="adm-input" id="mat-minimum" value="' + esc(m.minimum_order || '') + '" placeholder="25 kg roll"></div>' +
            '<div class="adm-field"><label class="adm-label">Suits these garments</label><div class="adm-checks">' + garmentBoxes + '</div></div>' +
            '<div class="adm-field"><label class="adm-label" for="mat-care">Care notes</label><input class="adm-input" id="mat-care" value="' + esc(m.care_notes || '') + '" placeholder="Machine wash 30, iron inside out"></div>' +
            '<div class="adm-field"><label class="adm-label" for="mat-notes">Notes</label><textarea class="adm-input" id="mat-notes" rows="2">' + esc(m.notes || '') + '</textarea></div>' +
            '<p class="adm-hint">A material is either priced with the day it was seen, or marked quote only. It is never both.</p>';

        modal.show({
            title: isNew ? 'Add a material' : titled('Edit ' + (m.name || 'material'), 'تعديل ' + (m.name || 'مادة')),
            body: body,
            actions: [
                { label: 'Cancel', onClick: function () { modal.close(); } },
                {
                    label: isNew ? 'Add material' : 'Save',
                    kind: 'primary',
                    onClick: function (btn) {
                        var payload = {
                            name: $('#mat-name').value,
                            category: $('#mat-category').value,
                            composition: $('#mat-composition').value,
                            gsm: $('#mat-gsm').value,
                            colours: $('#mat-colours').value,
                            supplier: $('#mat-supplier').value,
                            quote_only: $('#mat-quote-only').checked,
                            price_amount: $('#mat-price').value,
                            price_unit: $('#mat-unit').value,
                            price_seen_on: $('#mat-seen').value,
                            price_source: $('#mat-source').value,
                            minimum_order: $('#mat-minimum').value,
                            availability: m.availability || 'available',
                            suitable_garments: $$('[data-garment]').filter(function (box) { return box.checked; }).map(function (box) { return box.value; }),
                            care_notes: $('#mat-care').value,
                            notes: $('#mat-notes').value
                        };
                        btn.disabled = true;
                        var call = isNew
                            ? request('/admin/materials', { method: 'POST', body: payload })
                            : request('/admin/materials/' + m.id, { method: 'PUT', body: payload });
                        call.then(function () {
                            toast(isNew ? 'Material added' : 'Material saved');
                            materialCache = null;
                            modal.onClose = null;
                            modal.close();
                            renderMaterials();
                        }).catch(function (err) {
                            btn.disabled = false;
                            toast(err.message || 'Could not save the material', 'error');
                        });
                    }
                }
            ]
        });
    }

    var MATERIAL_CATEGORIES = ['knit', 'woven', 'denim', 'lining', 'trim', 'other'];
    var MATERIAL_UNITS = [{ value: 'per_metre', label: 'per metre' }, { value: 'per_kg', label: 'per kg' }];
    var AVAILABILITY = [{ value: 'available', label: 'Available' }, { value: 'low', label: 'Low stock' }, { value: 'out', label: 'Out of stock' }, { value: 'sourcing', label: 'Sourcing' }];
    var GARMENT_CHOICES = [{ value: 'tshirt', label: 'T-shirt' }, { value: 'shirt', label: 'Shirt' }, { value: 'trousers', label: 'Trousers' }, { value: 'dress', label: 'Dress' }];

    function renderFeedback() {
        var host = $('#feedback-body');
        if (!state.data.feedbacks) { host.innerHTML = loadingOrError(['feedbacks'], 3); return; }
        var f = state.filters.feedback;
        var q = f.q.trim().toLowerCase();
        var rows = feedbackList().filter(function (fb) {
            if (!q) return true;
            return [fb.user_name, fb.user_email, fb.product_name, fb.comment].join(' ').toLowerCase().indexOf(q) !== -1;
        });
        rows.sort(function (a, b) {
            if (f.sort === 'rating-desc') return Number(b.rating) - Number(a.rating);
            if (f.sort === 'rating-asc') return Number(a.rating) - Number(b.rating);
            return (parseDate(b.created_at) || 0) - (parseDate(a.created_at) || 0);
        });
        var page = slice(rows, f.page, f.size);
        var average = rows.length ? rows.reduce(function (n, r) { return n + Number(r.rating || 0); }, 0) / rows.length : 0;

        var html = '<div class="adm-stats" style="grid-template-columns:repeat(3,minmax(0,1fr))">' +
            statCard({ icon: 'star', label: 'Reviews', value: num(rows.length), note: 'Across all products' }) +
            statCard({ icon: 'trend', label: 'Average rating', value: rows.length ? average.toFixed(1) : '—', unit: rows.length ? '/ 5' : '', tone: 'gold', note: rows.length ? 'From ' + rows.length + ' reviews' : 'No reviews yet' }) +
            statCard({ icon: 'alert', label: 'Two stars or fewer', value: num(rows.filter(function (r) { return Number(r.rating) <= 2; }).length), tone: 'warn', note: 'Worth a personal reply' }) +
            '</div>';

        html += '<div class="adm-card">';
        html += toolbar('feedback', {
            placeholder: t('Customer, product or comment', 'العميل، أو المنتج، أو التعليق'),
            countLabel: countOf(rows.length, 'review', 'reviews', 'تقييم', 'تقييمان', 'تقييمات'),
            selects: [{ name: 'sort', label: t('Sort', 'الترتيب'), options: [{ value: 'newest', label: t('Newest first', 'الأحدث أولًا') }, { value: 'rating-desc', label: t('Highest rating', 'الأعلى تقييمًا') }, { value: 'rating-asc', label: t('Lowest rating', 'الأقل تقييمًا') }] }]
        });
        html += table('<th>Rating</th><th>Product</th><th>Comment</th><th>Customer</th><th>Left</th><th class="adm-num">Actions</th>',
            page.rows.map(function (fb) {
                var stars = '';
                for (var i = 1; i <= 5; i++) stars += i <= Number(fb.rating) ? '★' : '☆';
                return '<tr>' +
                    '<td class="adm-nowrap"><span class="adm-stars" aria-label="' + esc(fb.rating) + ' out of 5">' + stars + '</span></td>' +
                    '<td><div class="adm-cell-main">' + esc(fb.product_name || '—') + '</div><div class="adm-cell-sub">#' + esc(fb.product_id || '—') + '</div></td>' +
                    '<td style="max-width:420px">' + esc(fb.comment || '') + '</td>' +
                    '<td><div class="adm-cell-main">' + esc(fb.user_name || 'Anonymous') + '</div><div class="adm-cell-sub">' + esc(fb.user_email || '') + '</div></td>' +
                    '<td class="adm-nowrap">' + esc(ago(fb.created_at)) + '</td>' +
                    '<td><div class="adm-actions"><button class="adm-btn adm-btn--sm adm-btn--danger adm-btn--icon" data-delete-feedback="' + esc(fb.id) + '" title="Delete review">' + icon('trash') + '</button></div></td>' +
                    '</tr>';
            }).join(''),
            feedbackList().length ? emptyState('No reviews match', 'Try a different search.')
                : emptyState('No reviews yet', 'Feedback left on a product shows up here.'));
        html += pager('feedback', page.page, page.pages, page.total, f.size);
        host.innerHTML = html + '</div>';
    }

    function deleteFeedback(id) {
        confirmDialog({
            title: 'Delete this review?',
            body: '<p>The review is removed from the product page for good.</p>',
            confirmLabel: 'Delete review',
            onConfirm: function () {
                return request('/admin/feedbacks/' + id, { method: 'DELETE' })
                    .then(function () { toast('Review deleted'); return refreshData(['feedbacks']); })
                    .then(function () { render(state.view); });
            }
        });
    }

    /* ---------- money ---------- */

    function renderMoney() {
        var host = $('#money-body');
        if (!state.data.finance || !state.data.orders) { host.innerHTML = loadingOrError(['finance', 'orders'], 4); return; }
        var f = state.filters.money;
        var finance = financeData();
        var rev = revenueSummary();
        var tx = (finance.transactions || []).slice();
        var q = f.q.trim().toLowerCase();
        var rows = tx.filter(function (t) {
            if (f.type !== 'all' && String(t.transaction_type) !== f.type) return false;
            if (f.payment === 'real' && Number(t.payment_simulated) === 1) return false;
            if (f.payment === 'test' && Number(t.payment_simulated) !== 1) return false;
            if (!q) return true;
            return [t.user_email, t.payment_method, t.transaction_type, t.id].join(' ').toLowerCase().indexOf(q) !== -1;
        });
        rows.sort(function (a, b) {
            if (f.sort === 'amount-desc') return Number(b.amount) - Number(a.amount);
            if (f.sort === 'amount-asc') return Number(a.amount) - Number(b.amount);
            return (parseDate(b.created_at) || 0) - (parseDate(a.created_at) || 0);
        });
        var page = slice(rows, f.page, f.size);
        var refunds = tx.filter(function (t) { return String(t.transaction_type) === 'refund'; });

        var html = '<div class="adm-stats">' +
            statCard({ icon: 'banknote', label: 'Revenue', value: money(rev.real), tone: 'gold', note: 'Paid orders with a real payment' }) +
            statCard({ icon: 'trend', label: 'Test payments', value: money(rev.simulated), note: rev.testOrders + ' order' + (rev.testOrders === 1 ? '' : 's') + ', never counted as revenue' }) +
            statCard({ icon: 'cart', label: 'Paid orders', value: num(rev.realOrders), note: 'Confirmed, shipped or delivered' }) +
            statCard({ icon: 'alert', label: 'Refunds recorded', value: money(rev.refunds), tone: refunds.length ? 'warn' : null, note: refunds.length + ' refund entr' + (refunds.length === 1 ? 'y' : 'ies') + ' in the ledger' }) +
            '</div>';

        html += '<div class="adm-grid-2"><div class="adm-card"><div class="adm-card-head"><span class="adm-card-title">Revenue by month</span><span class="adm-card-note">Paid orders only</span></div>' +
            '<div class="adm-card-body adm-chart">' + barChart(monthlyRevenue(6), { label: 'Revenue by month', height: 200 }) + '</div>' +
            '<div class="adm-legend"><span><i style="background:rgba(0,229,255,0.55)"></i>' + t('Real payments', 'دفعات حقيقية') + '</span><span><i style="background:rgba(255,209,102,0.45)"></i>' + t('Test payments', 'دفعات تجريبية') + '</span></div></div>';
        html += '<div class="adm-card"><div class="adm-card-head"><span class="adm-card-title">How these numbers are built</span></div><div class="adm-card-body" style="display:grid;gap:10px">' +
            '<p class="adm-hint">Revenue counts an order only once it is <strong>confirmed</strong>, <strong>shipped</strong> or <strong>delivered</strong>, and only when the payment is real.</p>' +
            '<p class="adm-hint">A simulated test payment is stored so the checkout can be walked end to end. It is reported on its own line and excluded from every revenue figure on this page.</p>' +
            '<p class="adm-hint">Refunds are read from the ledger. The store records a refund entry when an order is cancelled; it is not netted off the revenue total here.</p>' +
            '<p class="adm-hint">' + (finance.stats && Number(finance.stats.total_transactions) ? 'Ledger totals from the API: ' + money(finance.stats.total_revenue) + ' across ' + num(finance.stats.total_transactions) + ' real transactions, plus ' + money(finance.stats.simulated_total) + ' in ' + num(finance.stats.simulated_transactions) + ' test transactions.' : 'The ledger has no transactions recorded yet.') + '</p>' +
            '</div></div></div>';

        html += '<div class="adm-card" style="margin-top:12px">';
        html += toolbar('money', {
            placeholder: t('Customer, method or id', 'العميل، أو طريقة الدفع، أو المعرّف'),
            countLabel: countOf(rows.length, 'transaction', 'transactions', 'معاملة', 'معاملتان', 'معاملات'),
            selects: [
                { name: 'type', label: 'Type', options: [{ value: 'all', label: 'All types' }, { value: 'payment', label: 'Payments' }, { value: 'refund', label: 'Refunds' }] },
                { name: 'payment', label: t('Payment', 'الدفع'), options: [{ value: 'all', label: 'Real and test' }, { value: 'real', label: t('Real only', 'الحقيقية فقط') }, { value: 'test', label: t('Test only', 'التجريبية فقط') }] },
                { name: 'sort', label: t('Sort', 'الترتيب'), options: [{ value: 'newest', label: t('Newest first', 'الأحدث أولًا') }, { value: 'amount-desc', label: t('Highest amount', 'الأعلى مبلغًا') }, { value: 'amount-asc', label: t('Lowest amount', 'الأقل مبلغًا') }] }
            ]
        });
        html += table('<th>Reference</th><th>Customer</th><th>Type</th><th>Method</th><th class="adm-num">Amount</th><th>Payment</th><th>Date</th>',
            page.rows.map(function (t) {
                return '<tr>' +
                    '<td class="adm-cell-main adm-nowrap">#' + esc(t.id) + '</td>' +
                    '<td>' + esc(t.user_email || '—') + '</td>' +
                    '<td>' + pill(String(t.transaction_type) === 'refund' ? 'cancelled' : 'confirmed', String(t.transaction_type || 'payment')) + '</td>' +
                    '<td class="adm-hint">' + esc(t.payment_method || '—') + '</td>' +
                    '<td class="adm-num">' + money(t.amount) + '</td>' +
                    '<td>' + testPill(isReal(t) ? 0 : 1) + '</td>' +
                    '<td class="adm-nowrap">' + esc(dateTimeLabel(t.created_at)) + '</td>' +
                    '</tr>';
            }).join(''),
            (finance.transactions || []).length ? emptyState('No transactions match', 'Try clearing the search or the filters.')
                : emptyState('No transactions yet', 'The ledger fills up as customers pay.'));
        html += pager('money', page.page, page.pages, page.total, f.size);
        host.innerHTML = html + '</div>';
    }

    /* ---------- data refresh, routing, render ---------- */

    function refreshData(keys) {
        var list = keys && keys.length ? keys : Object.keys(DATA_SOURCES);
        return Promise.all(list.map(function (k) { return load(k, true).catch(function () { return null; }); }))
            .then(updateChrome);
    }

    function updateChrome() {
        // The badge is work waiting on us: an order of our own is not work, so it never counts.
        var open = ordersList().filter(function (o) { return !!OPEN[String(o.status)] && isReal(o); }).length;
        var pending = pendingProducts().length;
        setCount('orders', open);
        setCount('pending', pending);
        var stamp = state.loadedAt.orders || state.loadedAt.products;
        var el = $('#adm-updated');
        if (el) el.textContent = stamp ? t('Updated ', 'محدّث ') + LuminaDate.time(stamp) : '';
    }

    function setCount(name, value) {
        var el = document.querySelector('[data-count="' + name + '"]');
        if (!el) return;
        el.textContent = value > 0 ? value : '';
        el.hidden = !(value > 0);
    }

    // LUMINA for Business, seen from the operator's side. A bulk request that only the
    // customer can see is a hole: this screen is where a quotation is issued, a sample
    // recorded as sent, and a delivery batch written down.
    function renderBusiness() {
        var host = $('#business-body');
        if (!host) return;
        host.innerHTML = '<div class="adm-card"><div class="adm-card-body adm-muted">Reading the bulk requests…</div></div>';
        request('/admin/business/requests').then(function (data) {
            var rows = (data && data.requests) || [];
            var html = '<div class="adm-card">';
            html += '<div class="adm-card-head"><div><div class="adm-section-title">Bulk requests</div>' +
                '<div class="adm-hint">Every request a company has placed, with the state it is actually in. A quotation is issued here, not by hand in the database.</div></div>' +
                '<button class="adm-btn" data-biz-refresh="1">Refresh</button></div>';
            html += table('<th>Company</th><th>Request</th><th>Deadline</th><th>Stage</th><th>Quotation</th><th>Sample</th><th>Delivery</th><th class="adm-num">Actions</th>',
                rows.map(function (r) {
                    var quote = r.quotation
                        ? '<div class="adm-cell-main">' + money(r.quotation.total_amount) + '</div><div class="adm-cell-sub">' + esc(r.quotation.status || '') + (r.quotation.unit_price ? ' · ' + money(r.quotation.unit_price) + ' a unit' : '') + '</div>'
                        : '<span class="adm-hint">not sent</span>';
                    var sample = r.sample_state
                        ? '<div class="adm-cell-main">' + esc(r.sample_state.state || '') + '</div><div class="adm-cell-sub">' + esc(r.sample_state.label || '') + '</div>'
                        : '<span class="adm-hint">none</span>';
                    var codeLines = (r.batches || []).filter(function (b) { return b.unit_codes && b.unit_codes.count; }).map(function (b) {
                        return '<div class="adm-cell-sub">batch ' + Number(b.batch_number) + ': ' + Number(b.unit_codes.count) + ' codes, ' + esc(b.unit_codes.first) + ' to ' + esc(b.unit_codes.last) + '</div>';
                    }).join('');
                    var batch = r.batch_state
                        ? '<div class="adm-cell-main">' + Number(r.batch_state.delivered || 0) + ' of ' + Number(r.batch_state.ordered || 0) + '</div><div class="adm-cell-sub">' + Number(r.batch_state.remaining || 0) + ' to go · ' + Number(r.units_recorded || 0) + ' unit codes</div>' + codeLines
                        : '<span class="adm-hint">none</span>';
                    return '<tr>' +
                        '<td><div class="adm-cell-main">' + esc(r.company_name || 'unknown company') + '</div><div class="adm-cell-sub">' + esc(r.owner_email || '') + '</div></td>' +
                        '<td><div class="adm-cell-main">' + esc(r.code || ('#' + r.id)) + '</div><div class="adm-cell-sub">' + esc(r.garment_type || '') + ' · ' + Number(r.quantity || 0) + ' units</div></td>' +
                        '<td>' + esc(r.deadline || 'not set') + '</td>' +
                        '<td>' + pill(r.stage === 'delivered' ? 'confirmed' : (r.stage && r.stage.indexOf('waiting') === 0 ? 'pending' : 'neutral'), r.stage || 'unknown') + '</td>' +
                        '<td>' + quote + '</td>' +
                        '<td>' + sample + '</td>' +
                        '<td>' + batch + '</td>' +
                        '<td class="adm-num"><div class="adm-actions">' +
                        '<button class="adm-btn adm-btn--sm" data-biz-quote="' + r.id + '" data-biz-code="' + esc(r.code || '') + '" data-biz-qty="' + Number(r.quantity || 0) + '">Quotation</button>' +
                        '<button class="adm-btn adm-btn--sm" data-biz-sample="' + r.id + '">Sample sent</button>' +
                        '<button class="adm-btn adm-btn--sm" data-biz-batch="' + r.id + '" data-biz-qty="' + Number(r.quantity || 0) + '">Delivery</button>' +
                        '</div></td></tr>';
                }).join(''),
                emptyState('No bulk requests yet', 'A company profile and a request appear here the moment one is submitted.'));
            html += '</div>';
            host.innerHTML = html;
        }).catch(function (err) {
            host.innerHTML = '<div class="adm-card"><div class="adm-card-body adm-muted">' + esc(err.message || 'The bulk requests could not be read') + '</div></div>';
        });
    }

    function openBusinessQuotation(id, code, quantity) {
        modal.show({
            dir: 'ltr',
            title: titled('Issue a quotation · ' + (code || ('#' + id)), 'إصدار عرض سعر · ' + (code || ('#' + id))),
            body: '<div class="adm-field"><label class="adm-label" for="bq-total">Total for the request, in EGP</label>' +
                '<input class="adm-input" id="bq-total" inputmode="decimal" placeholder="' + (quantity ? String(quantity * 200) : '0') + '"></div>' +
                '<div class="adm-field"><label class="adm-label" for="bq-unit">Unit price, in EGP</label>' +
                '<input class="adm-input" id="bq-unit" inputmode="decimal" placeholder="left empty it is the total divided by the units"></div>' +
                '<div class="adm-field"><label class="adm-label" for="bq-note">What it covers</label>' +
                '<textarea class="adm-input" id="bq-note" rows="3"></textarea></div>' +
                '<p class="adm-hint">The company accepts it from their own page. Nothing is charged here.</p>',
            actions: [
                { label: 'Cancel', onClick: function () { modal.close(); } },
                { label: 'Send the quotation', kind: 'primary', onClick: function (btn) {
                    var total = Number($('#bq-total').value);
                    if (!Number.isFinite(total) || total <= 0) { toast('A quotation needs a total above zero', 'err'); return; }
                    var body = { total_amount: total, note: $('#bq-note').value };
                    var unit = Number($('#bq-unit').value);
                    if (Number.isFinite(unit) && unit > 0) body.unit_price = unit;
                    btn.disabled = true;
                    request('/admin/business/requests/' + id + '/quotation', { method: 'POST', body: body })
                        .then(function () { modal.close(); toast('Quotation sent', 'ok'); renderBusiness(); })
                        .catch(function (err) { btn.disabled = false; toast(err.message || 'The quotation was not sent', 'err'); });
                } }
            ]
        });
    }

    function openBusinessSample(id) {
        modal.show({
            dir: 'ltr',
            title: 'Record the sample as sent',
            body: '<div class="adm-field"><label class="adm-label" for="bs-note">What was sent</label>' +
                '<textarea class="adm-input" id="bs-note" rows="3" placeholder="the piece, the fabric, anything the company should look at"></textarea></div>' +
                '<p class="adm-hint">The company approves or asks for changes from their own page. This records that the sample went out; it does not decide for them.</p>',
            actions: [
                { label: 'Cancel', onClick: function () { modal.close(); } },
                { label: 'Record it', kind: 'primary', onClick: function (btn) {
                    btn.disabled = true;
                    request('/admin/business/requests/' + id + '/sample-sent', { method: 'POST', body: { note: $('#bs-note').value } })
                        .then(function () { modal.close(); toast('Sample recorded', 'ok'); renderBusiness(); })
                        .catch(function (err) { btn.disabled = false; toast(err.message || 'The sample was not recorded', 'err'); });
                } }
            ]
        });
    }

    function openBusinessBatch(id, quantity) {
        modal.show({
            dir: 'ltr',
            title: 'Record a delivery batch',
            body: '<div class="adm-field"><label class="adm-label" for="bb-units">Units in this batch</label>' +
                '<input class="adm-input" id="bb-units" inputmode="numeric" placeholder="' + (quantity ? String(quantity) : '0') + '"></div>' +
                '<div class="adm-field"><label class="adm-label" for="bb-note">Note</label>' +
                '<input class="adm-input" id="bb-note" placeholder="courier, day, anything worth keeping"></div>' +
                '<p class="adm-hint">A batch is refused until the company has approved the sample. That is the rule the product promises, not a preference.</p>',
            actions: [
                { label: 'Cancel', onClick: function () { modal.close(); } },
                { label: 'Record the batch', kind: 'primary', onClick: function (btn) {
                    var units = Number($('#bb-units').value);
                    if (!Number.isFinite(units) || units <= 0) { toast('A batch needs a number of units', 'err'); return; }
                    btn.disabled = true;
                    request('/admin/business/requests/' + id + '/batches', { method: 'POST', body: { units: units, note: $('#bb-note').value } })
                        .then(function () { modal.close(); toast('Batch recorded', 'ok'); renderBusiness(); })
                        .catch(function (err) { btn.disabled = false; toast(err.message || 'The batch was not recorded', 'err'); });
                } }
            ]
        });
    }

    // Occasion groups, seen from the operator's side. LUMINA makes the pieces, so the
    // numbers are here; what is not here is anything a member did not give for this:
    // there are no body photos in the product at all.
    function renderOccasions() {
        var host = $('#occasions-body');
        if (!host) return;
        host.innerHTML = '<div class="adm-card"><div class="adm-card-body adm-muted">Reading the groups…</div></div>';
        request('/admin/occasions').then(function (data) {
            var groups = (data && data.groups) || [];
            var html = '<div class="adm-card">';
            html += '<div class="adm-card-head"><div><div class="adm-section-title">Occasion groups</div>' +
                '<div class="adm-hint">Each group with its organiser, how far its members have got, its quotation, and the numbers LUMINA cuts from.</div></div>' +
                '<button class="adm-btn" data-occ-refresh="1">Refresh</button></div>';
            html += table('<th>Group</th><th>Organiser</th><th>Stage</th><th>Members</th><th>Quotation</th><th>Deadline</th><th class="adm-num">Actions</th>',
                groups.map(function (g) {
                    return '<tr>' +
                        '<td><div class="adm-cell-main">' + esc(g.title) + '</div><div class="adm-cell-sub">' + esc(g.code || '') + (g.occasion ? ' · ' + esc(g.occasion) : '') + '</div></td>' +
                        '<td>' + esc(g.organiser_email || 'unknown') + '</td>' +
                        '<td>' + pill(g.stage === 'ready' ? 'confirmed' : 'neutral', g.stage || 'unknown') + '</td>' +
                        '<td><div class="adm-cell-main">' + Number(g.member_count || 0) + ' members</div><div class="adm-cell-sub">' + Number(g.measured_count || 0) + ' measured · ' + Number(g.approved_count || 0) + ' approved</div></td>' +
                        '<td>' + (g.quotation ? money(g.quotation.total_amount) : '<span class="adm-hint">not issued</span>') + '</td>' +
                        '<td>' + esc(g.deadline || 'not set') + '<div class="adm-cell-sub">' + esc((g.deadline_state && g.deadline_state.label) || '') + '</div></td>' +
                        '<td class="adm-num"><button class="adm-btn adm-btn--sm" data-occ-open="' + g.id + '">Open</button></td></tr>';
                }).join(''),
                emptyState('No occasion groups yet', 'A group appears here as soon as a customer starts one.'));
            html += '</div>';
            host.innerHTML = html;
            state.data.occasions = groups;
        }).catch(function (err) {
            host.innerHTML = '<div class="adm-card"><div class="adm-card-body adm-muted">' + esc(err.message || 'The groups could not be read') + '</div></div>';
        });
    }

    var OCCASION_FIELDS = ['height', 'bust', 'waist', 'hips', 'shoulder', 'sleeve', 'inseam', 'neck'];
    var OCCASION_STAGES = ['open', 'in production', 'delivered', 'closed'];

    function reloadOccasions(thenOpen) {
        return request('/admin/occasions').then(function (data) {
            state.data.occasions = (data && data.groups) || [];
            renderOccasions();
            if (thenOpen) openOccasionGroup(thenOpen);
        });
    }

    function occasionCheckLine(check) {
        var when = check.checked_at ? operatorStamp(check.checked_at) : '';
        if (check.kind === 'verified') {
            return '<div class="adm-cell-sub">numbers verified by ' + esc(check.checked_by) + ' · ' + esc(when) + (check.note ? ' · ' + esc(check.note) : '') + '</div>';
        }
        var before = Object.keys(check.before || {}).map(function (k) { return k + ' ' + check.before[k]; }).join(', ');
        var after = Object.keys(check.after || {}).map(function (k) { return k + ' ' + check.after[k]; }).join(', ');
        return '<div class="adm-cell-sub">corrected by ' + esc(check.checked_by) + ' · ' + esc(when) + ' · was: ' + esc(before || 'nothing') + ' · now: ' + esc(after || 'nothing') + (check.note ? ' · reason: ' + esc(check.note) : '') + '</div>';
    }

    function openOccasionGroup(id) {
        var group = ((state.data.occasions || []).filter(function (g) { return Number(g.id) === Number(id); })[0]) || null;
        if (!group) { toast('That group is not in the list any more', 'err'); return; }
        var cancelled = group.status === 'cancelled';
        var rows = (group.members || []).map(function (m) {
            var numbers = m.measurements || {};
            var keys = OCCASION_FIELDS.filter(function (k) { return numbers[k] !== undefined && numbers[k] !== null; });
            var line = keys.length
                ? keys.map(function (k) { return esc(k) + ' ' + esc(numbers[k]); }).join(' · ')
                : '<span class="adm-hint">no numbers yet</span>';
            var checks = (m.checks || []).slice(0, 3).map(occasionCheckLine).join('');
            var buttons = m.measured && !cancelled
                ? '<div class="adm-actions" style="margin-top:6px">' +
                    '<button class="adm-btn adm-btn--sm" data-occ-verify="' + esc(m.email) + '" data-occ-group="' + Number(group.id) + '">Verify numbers</button>' +
                    '<button class="adm-btn adm-btn--sm" data-occ-correct="' + esc(m.email) + '" data-occ-group="' + Number(group.id) + '">Correct</button>' +
                    '</div>'
                : '';
            return '<div style="border-top:1px solid rgba(255,255,255,.08);padding:10px 0">' +
                '<div class="adm-cell-main">' + esc(m.email) + '</div>' +
                '<div class="adm-cell-sub">' + esc(m.role || '') + (m.joined ? ' · joined' : ' · invited') + '</div>' +
                '<div style="margin:6px 0">' + (m.measured ? pill('confirmed', 'measured') : pill('pending', 'not measured')) + ' ' + (m.approved ? pill('confirmed', 'approved') : pill('pending', 'not approved')) + '</div>' +
                '<div class="adm-cell-sub" style="white-space:normal">' + line + '</div>' +
                checks + buttons + '</div>';
        }).join('');
        var statusLine = 'status ' + esc(group.status || 'open') +
            (group.status_updated_by ? ' · set by ' + esc(group.status_updated_by) + ' ' + esc(group.status_updated_at ? operatorStamp(group.status_updated_at) : '') : '') +
            (cancelled ? ' · cancelled by ' + esc(group.cancelled_by || '') + (group.cancellation_note ? ' · ' + esc(group.cancellation_note) : '') : '');
        var quoteLine = group.quotation
            ? money(group.quotation.total_amount) + ' for ' + Number(group.quotation.participant_count || 0) + ' people · issued by ' + esc(group.quotation.issued_by || '') + (group.quotation.note ? ' · ' + esc(group.quotation.note) : '')
            : 'not quoted yet';
        var actions = [{ label: 'Close', onClick: function () { modal.close(); } }];
        if (!cancelled) {
            actions.unshift({ label: 'Cancel group', kind: 'danger', onClick: function () { openOccasionCancel(group.id); } });
            actions.unshift({ label: 'Issue quotation', onClick: function () { openOccasionQuotation(group.id); } });
            actions.unshift({ label: 'Set stage', onClick: function () { openOccasionStage(group.id); } });
        }
        modal.show({
            dir: 'ltr',
            title: group.title + ' · ' + (group.code || ''),
            body: '<div class="adm-hint">Organiser ' + esc(group.organiser_email || '') + ' · stage ' + esc(group.stage || '') + (group.design_direction ? ' · direction: ' + esc(group.design_direction) : '') + '</div>' +
                '<div class="adm-cell-sub" style="margin-top:4px">' + statusLine + '</div>' +
                '<div class="adm-cell-sub">Quotation: ' + quoteLine + '</div>' +
                '<div class="adm-cell-sub">Deadline: ' + esc(group.deadline || 'not set') + ' · ' + esc((group.deadline_state && group.deadline_state.label) || '') + '</div>' +
                (rows || emptyState('No members yet', '')) +
                '<p class="adm-hint">The numbers are here because LUMINA cuts from them. They are never shown to another member of the group. A correction is recorded with the numbers before and after, who made it and when, and the member can read that record.</p>',
            actions: actions
        });
    }

    function openOccasionStage(id) {
        var group = ((state.data.occasions || []).filter(function (g) { return Number(g.id) === Number(id); })[0]) || {};
        var options = OCCASION_STAGES.map(function (s) {
            return '<option value="' + s + '"' + (s === (group.status || 'open') ? ' selected' : '') + '>' + s + '</option>';
        }).join('');
        modal.show({
            dir: 'ltr',
            title: 'Set the stage',
            body: '<div class="adm-field"><label class="adm-label" for="occ-stage">Where the group actually is</label>' +
                '<select class="adm-input" id="occ-stage">' + options + '</select></div>' +
                '<p class="adm-hint">This is the operator\'s record of the work. It does not change what the members see about their own numbers.</p>',
            actions: [
                { label: 'Back', onClick: function () { openOccasionGroup(id); } },
                { label: 'Save', kind: 'primary', onClick: function (btn) {
                    btn.disabled = true;
                    request('/admin/occasions/' + id + '/status', { method: 'POST', body: { status: $('#occ-stage').value } })
                        .then(function () { modal.close(); toast('Stage set', 'ok'); reloadOccasions(id); })
                        .catch(function (err) { btn.disabled = false; toast(err.message || 'The stage was not set', 'err'); });
                } }
            ]
        });
    }

    function openOccasionQuotation(id) {
        var group = ((state.data.occasions || []).filter(function (g) { return Number(g.id) === Number(id); })[0]) || {};
        var current = group.quotation ? Number(group.quotation.total_amount) : '';
        modal.show({
            dir: 'ltr',
            title: 'Issue the group quotation',
            body: '<div class="adm-field"><label class="adm-label" for="occ-total">Total for the group, in EGP</label>' +
                '<input class="adm-input" id="occ-total" inputmode="decimal" value="' + (current || '') + '"></div>' +
                '<div class="adm-field"><label class="adm-label" for="occ-note">What it covers</label>' +
                '<input class="adm-input" id="occ-note" value="' + esc((group.quotation && group.quotation.note) || '') + '"></div>' +
                '<p class="adm-hint">One quotation for the whole group, split evenly across the ' + Number(group.member_count || 0) + ' people in it. The organiser accepts it from their own page.</p>',
            actions: [
                { label: 'Back', onClick: function () { openOccasionGroup(id); } },
                { label: 'Issue it', kind: 'primary', onClick: function (btn) {
                    var total = Number($('#occ-total').value);
                    if (!Number.isFinite(total) || total <= 0) { toast('A quotation needs a total above zero', 'err'); return; }
                    btn.disabled = true;
                    request('/admin/occasions/' + id + '/quotation', { method: 'POST', body: { total_amount: total, note: $('#occ-note').value } })
                        .then(function () { modal.close(); toast('Quotation issued', 'ok'); reloadOccasions(id); })
                        .catch(function (err) { btn.disabled = false; toast(err.message || 'The quotation was not issued', 'err'); });
                } }
            ]
        });
    }

    function openOccasionCancel(id) {
        modal.show({
            dir: 'ltr',
            title: 'Cancel this group',
            body: '<div class="adm-field"><label class="adm-label" for="occ-cancel-note">Why</label>' +
                '<input class="adm-input" id="occ-cancel-note" placeholder="what happened"></div>' +
                '<p class="adm-hint">The group stays on record with its members and numbers, marked cancelled. It is not deleted, and nothing is charged here.</p>',
            actions: [
                { label: 'Back', onClick: function () { openOccasionGroup(id); } },
                { label: 'Cancel the group', kind: 'danger', onClick: function (btn) {
                    btn.disabled = true;
                    request('/admin/occasions/' + id + '/cancel', { method: 'POST', body: { note: $('#occ-cancel-note').value } })
                        .then(function () { modal.close(); toast('Group cancelled', 'ok'); reloadOccasions(id); })
                        .catch(function (err) { btn.disabled = false; toast(err.message || 'The group was not cancelled', 'err'); });
                } }
            ]
        });
    }

    function openOccasionCheck(id, email, kind) {
        var group = ((state.data.occasions || []).filter(function (g) { return Number(g.id) === Number(id); })[0]) || {};
        var member = (group.members || []).filter(function (m) { return m.email === email; })[0] || {};
        var numbers = member.measurements || {};
        if (kind === 'verified') {
            modal.show({
                dir: 'ltr',
                title: titled('Verify ' + email + "'s numbers", 'توثيق أرقام ' + email),
                body: '<div class="adm-cell-sub" style="white-space:normal">' + OCCASION_FIELDS.filter(function (k) { return numbers[k]; }).map(function (k) { return esc(k) + ' ' + esc(numbers[k]); }).join(' · ') + '</div>' +
                    '<div class="adm-field" style="margin-top:10px"><label class="adm-label" for="occ-check-note">Note <span class="adm-hint">optional</span></label>' +
                    '<input class="adm-input" id="occ-check-note" placeholder="how you checked them"></div>' +
                    '<p class="adm-hint">Nothing changes. The record says LUMINA checked these numbers, and the member can see who did and when.</p>',
                actions: [
                    { label: 'Back', onClick: function () { openOccasionGroup(id); } },
                    { label: 'Record the check', kind: 'primary', onClick: function (btn) {
                        btn.disabled = true;
                        request('/admin/occasions/' + id + '/members/' + encodeURIComponent(email) + '/measurements', { method: 'POST', body: { kind: 'verified', note: $('#occ-check-note').value } })
                            .then(function () { modal.close(); toast('Numbers verified', 'ok'); reloadOccasions(id); })
                            .catch(function (err) { btn.disabled = false; toast(err.message || 'The check was not recorded', 'err'); });
                    } }
                ]
            });
            return;
        }
        var fields = OCCASION_FIELDS.map(function (k) {
            return '<div class="adm-field" style="display:inline-block;width:48%;margin-right:2%"><label class="adm-label" for="occ-m-' + k + '">' + k + '</label>' +
                '<input class="adm-input" id="occ-m-' + k + '" inputmode="decimal" value="' + (numbers[k] !== undefined ? esc(numbers[k]) : '') + '"></div>';
        }).join('');
        modal.show({
            dir: 'ltr',
            title: titled('Correct ' + email + "'s numbers", 'تصحيح أرقام ' + email),
            body: fields +
                '<div class="adm-field"><label class="adm-label" for="occ-correct-note">Why the numbers change <span class="adm-hint">required</span></label>' +
                '<input class="adm-input" id="occ-correct-note" placeholder="what was wrong and how it was settled"></div>' +
                '<p class="adm-hint">The numbers before and after are kept with your name and the time, and the member can read that record. A correction without a reason is refused.</p>',
            actions: [
                { label: 'Back', onClick: function () { openOccasionGroup(id); } },
                { label: 'Save the correction', kind: 'danger', onClick: function (btn) {
                    var body = { kind: 'corrected', note: $('#occ-correct-note').value, measurements: {} };
                    OCCASION_FIELDS.forEach(function (k) {
                        var v = $('#occ-m-' + k).value;
                        if (String(v).trim() !== '') body.measurements[k] = Number(v);
                    });
                    btn.disabled = true;
                    request('/admin/occasions/' + id + '/members/' + encodeURIComponent(email) + '/measurements', { method: 'POST', body: body })
                        .then(function () { modal.close(); toast('Correction recorded', 'ok'); reloadOccasions(id); })
                        .catch(function (err) { btn.disabled = false; toast(err.message || 'The correction was not saved', 'err'); });
                } }
            ]
        });
    }

    var RENDERERS = {
        measurements: renderMeasurements,
        overview: renderOverview,
        orders: renderOrders,
        products: renderProducts,
        moderation: renderModeration,
        gallery: renderGallery,
        designers: renderDesigners,
        customers: renderCustomers,
        conversations: renderConversations,
        feedback: renderFeedback,
        materials: renderMaterials,
        suppliers: renderSuppliers,
        analytics: renderAnalytics,
        executive: renderExecutive,
        production: renderProduction,
        money: renderMoney,
        business: renderBusiness,
        occasions: renderOccasions
    };

    var TITLES = {
        overview: 'Overview', orders: 'Orders', products: 'Products', moderation: 'Moderation', gallery: 'Gallery',
        designers: 'Designers', customers: 'Customers', feedback: 'Feedback', money: 'Revenue',
        materials: 'Materials', conversations: 'Conversations', production: 'Production', suppliers: 'Suppliers', analytics: 'Analytics', executive: 'Executive',
        business: 'Business', occasions: 'Occasions' };

    // Designer verification: read the application, set the state, leave a reason the
    // designer can read. A badge and a review trail, never a gate.
    function openVerificationDialog(email) {
        Promise.all([request('/admin/designer-verifications'), request('/designer/verification?designer=' + encodeURIComponent(email))])
            .then(function (results) {
                var list = (results[0] && results[0].applications) || [];
                var mine = list.filter(function (a) { return a.designer_email === email; })[0];
                var record = results[1] || {};
                if (!mine) {
                    toast('That designer has not applied yet', 'err');
                    return;
                }
                var pieces = (record.pieces || []).map(function (p) {
                    return '<div class="adm-cell-sub">' + esc(p.title) + (p.note ? ' — ' + esc(p.note) : '') +
                        (p.image_url ? ' · <a href="' + esc(p.image_url) + '" target="_blank" rel="noopener">photo</a>' : ' · no photo') + '</div>';
                }).join('');
                var options = (results[0].states || []).map(function (s) {
                    return '<option value="' + s.value + '"' + (s.value === mine.state ? ' selected' : '') + '>' + esc(s.label) + '</option>';
                }).join('');
                modal.show({
                    title: titled('Verification: ' + (mine.name || email), 'التحقق: ' + (mine.name || email)),
                    body: '<div class="adm-cell-sub">Submitted ' + esc(mine.submitted_at ? dateTimeLabel(mine.submitted_at) : 'never') +
                        ' · ' + esc(mine.label) + (mine.rereview_due_at ? ' · re-review ' + esc(dateTimeLabel(mine.rereview_due_at)) : '') + '</div>' +
                        '<div class="adm-section-title" style="margin-top:10px">Their statement</div>' +
                        '<div class="adm-cell-sub">' + esc(mine.statement || 'No statement.') + '</div>' +
                        (mine.portfolio_link ? '<div class="adm-cell-sub"><a href="' + esc(mine.portfolio_link) + '" target="_blank" rel="noopener">' + esc(mine.portfolio_link) + '</a></div>' : '') +
                        '<div class="adm-section-title" style="margin-top:10px">Pieces (' + (record.pieces || []).length + ')</div>' +
                        (pieces || '<div class="adm-hint">No pieces attached.</div>') +
                        '<div class="adm-field" style="margin-top:12px"><label class="adm-label" for="verif-admin-state">State</label>' +
                        '<select class="adm-input" id="verif-admin-state">' + options + '</select></div>' +
                        '<div class="adm-field"><label class="adm-label" for="verif-admin-note">Note <span class="adm-hint">the designer reads this; a rejection needs a reason</span></label>' +
                        '<textarea class="adm-input" id="verif-admin-note" rows="3" placeholder="Reviewed the portfolio on this date. What you saw, and what would change the answer."></textarea></div>' +
                        '<div class="adm-field"><label class="adm-label" for="verif-admin-days">Re-review in (days) <span class="adm-hint">applies when you verify</span></label>' +
                        '<input class="adm-input" id="verif-admin-days" type="number" min="30" max="1095" value="365"></div>' +
                        '<p class="adm-hint">Identity verification stays unavailable and is not part of this.</p>',
                    actions: [
                        { label: 'Cancel', onClick: function () { modal.close(); } },
                        {
                            label: 'Save decision',
                            kind: 'primary',
                            onClick: function (btn) {
                                var stateEl = document.getElementById('verif-admin-state');
                                var noteEl = document.getElementById('verif-admin-note');
                                var daysEl = document.getElementById('verif-admin-days');
                                btn.disabled = true;
                                request('/admin/designer-verifications/' + encodeURIComponent(email), {
                                    method: 'PUT',
                                    body: { state: stateEl ? stateEl.value : '', note: noteEl ? noteEl.value.trim() : '', rereview_days: daysEl ? Number(daysEl.value) : 365 }
                                }).then(function () {
                                    modal.close();
                                    toast('Decision saved');
                                    renderDesigners();
                                }).catch(function (err) {
                                    btn.disabled = false;
                                    toast(err.message || 'That did not work', 'err');
                                });
                            }
                        }
                    ]
                });
            })
            .catch(function (err) { toast(err.message || 'Could not read the applications', 'err'); });
    }

    // Analytics: each figure with the count behind it, and a plain sentence instead of
    // a number when the count is too small to mean anything.
    function metricCard(title, value, note, sample) {
        return '<div class="adm-card" style="padding:16px">' +
            '<div class="adm-section-title">' + esc(title) + '</div>' +
            '<div style="font-size:26px;font-weight:800;margin:6px 0">' + esc(value) + '</div>' +
            (sample ? '<div class="adm-hint">' + esc(sample) + '</div>' : '') +
            (note ? '<div class="adm-cell-sub" style="margin-top:6px">' + esc(note) + '</div>' : '') +
            '</div>';
    }

    // The whole business on one page. Every figure is a sum or a count over rows, and
    // every rate carries the count behind it; where a figure cannot be computed, the
    // screen names it and says why instead of showing a number.
    function execMoneyRow(label, value, note) {
        return '<div class="adm-item-row"><div><div class="adm-cell-main">' + esc(label) + '</div>' +
            (note ? '<div class="adm-cell-sub">' + esc(note) + '</div>' : '') + '</div>' +
            '<div class="adm-num">' + esc(String(value)) + '</div></div>';
    }

    function execRate(rate, label) {
        if (!rate) return '<div class="adm-cell-sub">' + esc(label) + ': nothing recorded.</div>';
        var shown = rate.enough && rate.value !== null
            ? rate.numerator + ' of ' + rate.denominator + ' (' + rate.value + '%)'
            : (rate.denominator === 0 ? 'nothing recorded' : 'not shown: ' + rate.numerator + ' of ' + rate.denominator + ', too few to read as a rate');
        return '<div class="adm-cell-sub">' + esc(label) + ': ' + esc(shown) + '</div>' +
            (rate.note ? '<div class="adm-hint">' + esc(rate.note) + '</div>' : '');
    }

    function renderExecutive() {
        var host = $('#executive-body');
        if (!host) return;
        host.innerHTML = '<div class="adm-card"><div class="adm-card-body adm-muted">Counting the rows…</div></div>';
        request('/admin/executive').then(function (data) {
            var moneyData = data.money || {};
            var margin = data.margin || {};
            var mods = data.modifications || {};
            var html = '';

            // A block that could not be read is said out loud, at the top, before any figure
            // that might be missing its share of the picture.
            if ((data.unread || []).length) {
                html += '<div class="adm-card"><div class="adm-card-body">' +
                    '<div class="adm-cell-main">These parts of the picture could not be read</div>' +
                    data.unread.map(function (item) {
                        return '<div class="adm-cell-sub">' + esc(item.block) + ': ' + esc(item.reason) + '</div>';
                    }).join('') +
                    '<div class="adm-hint">The figures below are what could be read. Nothing was filled in to cover the gap.</div>' +
                    '</div></div>';
            }

            html += '<div class="adm-card"><div class="adm-card-head"><div><div class="adm-section-title">Money</div>' +
                '<div class="adm-hint">Booked is what was ordered; collected is what has a payment recorded against it. They are different numbers, and neither is profit.</div></div></div><div class="adm-card-body">';
            html += execMoneyRow('Booked', money(moneyData.booked && moneyData.booked.value), moneyData.booked && moneyData.booked.note);
            html += execMoneyRow('Collected', money(moneyData.collected && moneyData.collected.value), moneyData.collected && moneyData.collected.note);
            html += execMoneyRow('In the payment ledger with no order id' + (moneyData.ledger && moneyData.ledger.rows ? ' (' + moneyData.ledger.rows + ' row(s))' : ''), money(moneyData.ledger && moneyData.ledger.value), moneyData.ledger && moneyData.ledger.note);
            html += execMoneyRow('Booked with no payment recorded', money(moneyData.gap && moneyData.gap.value), moneyData.gap && moneyData.gap.note);
            html += execMoneyRow('Deposits marked paid' + (moneyData.deposits && moneyData.deposits.count ? ' (' + moneyData.deposits.count + ')' : ''), money(moneyData.deposits && moneyData.deposits.value), moneyData.deposits && moneyData.deposits.note);
            html += execMoneyRow('Cancelled orders value', money(moneyData.cancelled && moneyData.cancelled.value), moneyData.cancelled && moneyData.cancelled.note);
            html += execMoneyRow('Average order', moneyData.average_order && moneyData.average_order.value !== null ? money(moneyData.average_order.value) : 'not shown', moneyData.average_order && moneyData.average_order.note);
            html += '</div></div>';

            html += '<div class="adm-card"><div class="adm-card-head"><div><div class="adm-section-title">Margin against the estimate</div>' +
                '<div class="adm-hint">Charged minus the cost lines the order carried. Only pieces with a real estimate are counted; a quote-only estimate is skipped and counted as skipped.</div></div></div><div class="adm-card-body">';
            html += execMoneyRow('Charged', money(margin.charged), margin.counted + ' estimate(s) counted, ' + margin.skipped + ' skipped');
            html += execMoneyRow('Cost', money(margin.cost), null);
            html += execMoneyRow('Margin', margin.margin === null || margin.margin === undefined ? 'not shown' : money(margin.margin),
                margin.enough && margin.margin_rate !== null && margin.margin_rate !== undefined ? 'Margin rate ' + margin.margin_rate + '%' : null);
            if (!margin.enough && margin.note) html += '<div class="adm-hint">' + esc(margin.note) + '</div>';
            html += '</div></div>';

            var cancellations = data.cancellations || {};
            html += '<div class="adm-card"><div class="adm-card-head"><div><div class="adm-section-title">Cancellations</div></div></div><div class="adm-card-body">' +
                execRate(cancellations, 'Share of orders cancelled') +
                ((cancellations.reasons || []).length
                    ? '<div style="margin-top:8px">' + cancellations.reasons.map(function (r) {
                        return '<div class="adm-cell-sub">' + esc(r.reason) + ': ' + r.count + '</div>';
                    }).join('') + '</div>'
                    : '<div class="adm-cell-sub">No cancellation reason has been recorded.</div>') +
                '</div></div>';

            html += '<div class="adm-card"><div class="adm-card-head"><div><div class="adm-section-title">What had to be fixed</div>' +
                '<div class="adm-hint">Three tables count here: fit cases, fabric changes and the circular route. A cost is counted only where somebody wrote one.</div></div></div><div class="adm-card-body">';
            var cases = mods.fit_cases || {};
            html += execMoneyRow('Fit cases', String(cases.total || 0),
                Object.keys(cases.by_kind || {}).map(function (k) { return k + ' ' + cases.by_kind[k]; }).join(', ') || 'none recorded');
            html += execMoneyRow('Still open', String(cases.open || 0), cases.note);
            html += execMoneyRow('Cost recorded', money(cases.cost_recorded), (cases.cost_missing || 0) + ' case(s) have no cost recorded');
            var subs = mods.substitutions || {};
            html += execMoneyRow('Fabric changes', String(subs.total || 0), subs.note);
            html += execMoneyRow('Change to the quoted price', money(subs.price_delta), (subs.unknown_delta || 0) + ' with no comparable price');
            var circ = mods.circular || {};
            html += execMoneyRow('Circular requests', String(circ.total || 0),
                Object.keys(circ.by_state || {}).map(function (k) { return k + ' ' + circ.by_state[k]; }).join(', ') || circ.note);
            html += '</div></div>';

            var designers = data.designers || [];
            html += '<div class="adm-card"><div class="adm-card-head"><div><div class="adm-section-title">Designers</div>' +
                '<div class="adm-hint">Pieces, delivery against the promise, ratings and the value of the pieces sold. On-time and ratings are stated as counts first.</div></div></div><div class="adm-card-body">';
            if (!designers.length) {
                html += emptyState('No designer on an order yet', 'This table fills when a piece on a real order carries a designer.');
            } else {
                html += table('<th>Designer</th><th class="adm-num">Pieces</th><th class="adm-num">Delivered</th><th>On time</th><th>Rating</th><th class="adm-num">Value sold</th>',
                    designers.map(function (d) {
                        var onTime = d.on_time || {};
                        var rating = d.rating || {};
                        return '<tr><td class="adm-cell-main">' + esc(d.email) + '</td>' +
                            '<td class="adm-num">' + Number(d.pieces || 0) + '</td>' +
                            '<td class="adm-num">' + Number(d.delivered || 0) + '</td>' +
                            '<td>' + (onTime.enough ? esc(onTime.numerator + ' of ' + onTime.denominator) : '<span class="adm-hint">' + esc(onTime.note || 'nothing recorded') + '</span>') + '</td>' +
                            '<td>' + (rating.count ? esc(String(rating.value)) + ' <span class="adm-hint">from ' + rating.count + (rating.enough ? '' : ', too few to read as an average') + '</span>' : '<span class="adm-hint">no rating</span>') + '</td>' +
                            '<td class="adm-num">' + money(d.revenue) + '</td></tr>';
                    }).join(''));
            }
            html += '</div></div>';

            var workshops = data.workshops || [];
            html += '<div class="adm-card"><div class="adm-card-head"><div><div class="adm-section-title">Workshops</div>' +
                '<div class="adm-hint">Measured from stage records: pieces assigned, delivered, on time against the listing lead time, and defect cases.</div></div></div><div class="adm-card-body">';
            if (!workshops.length) {
                html += emptyState('No workshop has been assigned a piece', 'A workshop appears here once an order has been assigned to it.');
            } else {
                html += table('<th>Workshop</th><th>State</th><th class="adm-num">Pieces</th><th class="adm-num">Delivered</th><th>On time</th><th class="adm-num">Days</th><th class="adm-num">Defects</th>',
                    workshops.map(function (w) {
                        var onTime = w.on_time || {};
                        return '<tr><td class="adm-cell-main">' + esc(w.name) + '</td>' +
                            '<td>' + pill(w.verification_state === 'verified' ? 'approved' : 'pending', w.verification_state || 'unverified') + '</td>' +
                            '<td class="adm-num">' + Number(w.pieces || 0) + '</td>' +
                            '<td class="adm-num">' + Number(w.delivered || 0) + '</td>' +
                            '<td>' + (onTime.enough ? esc(onTime.numerator + ' of ' + onTime.denominator) : '<span class="adm-hint">' + esc(onTime.note || 'nothing recorded') + '</span>') + '</td>' +
                            '<td class="adm-num">' + (w.average_days === null || w.average_days === undefined ? '—' : w.average_days) + '</td>' +
                            '<td class="adm-num">' + Number(w.defect_cases || 0) + '</td></tr>';
                    }).join(''));
            }
            html += '</div></div>';

            html += '<div class="adm-card"><div class="adm-card-head"><div><div class="adm-section-title">What this page cannot tell you</div>' +
                '<div class="adm-hint">Each of these is a figure a dashboard usually shows. None of them has rows behind it here, so none of them is on the page.</div></div></div><div class="adm-card-body">' +
                (data.cannot || []).map(function (item) {
                    return '<div class="adm-cell-sub" style="margin-bottom:6px"><strong>' + esc(item.label) + '</strong>: ' + esc(item.why) + '</div>';
                }).join('') + '</div></div>';

            if ((data.notes || []).length) {
                html += '<div class="adm-card"><div class="adm-card-body">' +
                    data.notes.map(function (note) { return '<div class="adm-hint">' + esc(note) + '</div>'; }).join('') +
                    '</div></div>';
            }
            host.innerHTML = html;
        }).catch(function (err) {
            host.innerHTML = '<div class="adm-card"><div class="adm-card-body adm-muted">' + esc(err.message || 'The executive figures could not be read') + '</div></div>';
        });
    }

    function renderAnalytics() {
        var host = $('#analytics-body');
        if (!host) return;
        host.innerHTML = '<div class="adm-card"><div class="adm-card-body adm-muted">Counting…</div></div>';
        request('/admin/analytics').then(function (data) {
            var orders = data.orders || {};
            var cancels = data.cancellations || {};
            var onTime = data.on_time || {};
            var feedback = data.feedback || {};
            var margin = data.margin || {};
            var html = '<div class="adm-stats" style="grid-template-columns:repeat(3,minmax(0,1fr))">';
            html += metricCard('Orders', num(orders.total), 'Worth ' + money(orders.value) + ' · ' + num(orders.delivered) + ' delivered', (data.excluded_test_orders || 0) + ' test and verification orders left out');
            html += metricCard('Cancellations', cancels.enough ? cancels.value + '%' : (cancels.denominator ? 'not enough data' : 'nothing recorded'),
                cancels.note, num(cancels.numerator) + ' of ' + num(cancels.denominator) + ' orders');
            html += metricCard('On time', onTime.enough ? onTime.value + '%' : (onTime.denominator ? 'not enough data' : 'nothing recorded'),
                onTime.note, num(onTime.numerator) + ' of ' + num(onTime.denominator) + ' delivered pieces');
            html += metricCard('Feedback', feedback.enough ? feedback.value + ' / 5' : (feedback.count ? 'not enough data' : 'nothing recorded'),
                feedback.note, num(feedback.count) + ' ratings');
            html += metricCard('Margin against estimate', margin.enough ? money(margin.margin) : (margin.counted ? 'not enough data' : 'nothing recorded'),
                margin.note, num(margin.counted) + ' estimated · ' + num(margin.skipped) + ' without cost lines');
            html += '</div>';

            if ((cancels.reasons || []).length) {
                html += '<div class="adm-card" style="margin-top:16px"><div class="adm-card-head"><div class="adm-section-title">Why orders were cancelled</div></div>' +
                    table('<th>Reason</th><th class="adm-num">Times</th>', cancels.reasons.map(function (row) {
                        return '<tr><td>' + esc(row.reason) + '</td><td class="adm-num">' + num(row.count) + '</td></tr>';
                    }).join('')) + '</div>';
            }

            if ((data.designers || []).length) {
                html += '<div class="adm-card" style="margin-top:16px"><div class="adm-card-head"><div><div class="adm-section-title">Pieces by designer</div>' +
                    '<div class="adm-hint">Counts only: on-time and quality per designer need the delivered pieces above to reach five before they mean anything.</div></div></div>' +
                    table('<th>Designer</th><th class="adm-num">Pieces</th><th class="adm-num">Delivered</th>', data.designers.map(function (d) {
                        return '<tr><td>' + esc(d.email) + '</td><td class="adm-num">' + num(d.pieces) + '</td><td class="adm-num">' + num(d.delivered) + '</td></tr>';
                    }).join('')) + '</div>';
            }

            if ((data.notes || []).length) {
                html += '<div class="adm-card" style="margin-top:16px"><div class="adm-card-head"><div class="adm-section-title">What this screen cannot tell you yet</div></div>' +
                    data.notes.map(function (note) { return '<div class="adm-cell-sub">' + esc(note) + '</div>'; }).join('') + '</div>';
            }
            host.innerHTML = html;
        }).catch(function (err) {
            host.innerHTML = '<div class="adm-card"><div class="adm-card-body adm-muted">' + esc(err.message || 'The analytics could not be read') + '</div></div>';
        });
    }

    // Suppliers: one row per firm, with what the library owes it and the last price
    // it gave. Adding a supplier or a price is a small dialog; nothing here is
    // computed from anything but the rows.
    function renderSuppliers() {
        var host = $('#suppliers-body');
        if (!host) return;
        host.innerHTML = '<div class="adm-card"><div class="adm-card-body adm-muted">Reading the suppliers…</div></div>';
        request('/admin/suppliers').then(function (data) {
            var suppliers = (data && data.suppliers) || [];
            var html = '<div class="adm-card">';
            html += '<div class="adm-card-head"><div><div class="adm-section-title">Suppliers on record</div>' +
                '<div class="adm-hint">Seeded from the names already in the fabric library. Contact, catalogue and terms are added as they are learned.</div></div>' +
                '<button class="adm-btn adm-btn--primary" data-supplier-new="1">Add a supplier</button></div>';
            html += table('<th>Supplier</th><th>Contact</th><th>Catalogue</th><th>Reliability</th><th class="adm-num">Materials</th><th class="adm-num">Prices</th><th>Last price</th><th class="adm-num">Actions</th>',
                suppliers.map(function (s) {
                    var last = s.latest_price
                        ? money(s.latest_price.amount) + ' ' + esc(s.latest_price.unit || '') + (s.latest_price.seen_on ? ' · ' + esc(String(s.latest_price.seen_on).slice(0, 10)) : '')
                        : '<span class="adm-hint">none recorded</span>';
                    return '<tr>' +
                        '<td><div class="adm-cell-main">' + esc(s.name) + '</div>' + (s.notes ? '<div class="adm-cell-sub">' + esc(String(s.notes).slice(0, 90)) + '</div>' : '') + '</td>' +
                        '<td>' + esc(s.phone || s.email || s.contact_name || 'not recorded') + '</td>' +
                        '<td>' + (s.catalogue_url ? '<a href="' + esc(s.catalogue_url) + '" target="_blank" rel="noopener">open</a>' : '<span class="adm-hint">none</span>') + '</td>' +
                        '<td>' + pill(s.reliability === 'reliable' ? 'confirmed' : (s.reliability === 'avoid' ? 'cancelled' : 'pending'), s.reliability_label) + '</td>' +
                        '<td class="adm-num">' + Number(s.materials || 0) + '</td>' +
                        '<td class="adm-num">' + Number(s.prices || 0) + '</td>' +
                        '<td>' + last + '</td>' +
                        '<td class="adm-num"><div class="adm-actions">' +
                        '<button class="adm-btn adm-btn--sm" data-supplier-edit="' + s.id + '">Edit</button>' +
                        '<button class="adm-btn adm-btn--sm" data-supplier-price="' + s.id + '">Add price</button>' +
                        '</div></td></tr>';
                }).join(''),
                emptyState('No suppliers yet', 'A supplier is added by hand, or arrives with the fabric library.'));
            html += '</div>';
            host.innerHTML = html;
        }).catch(function (err) {
            host.innerHTML = '<div class="adm-card"><div class="adm-card-body adm-muted">' + esc(err.message || 'The suppliers could not be read') + '</div></div>';
        });
    }

    function openSupplierDialog(supplier) {
        var s = supplier || {};
        modal.show({
            title: s.id ? 'Edit supplier' : 'Add a supplier',
            body: '<div class="adm-field"><label class="adm-label" for="sup-name">Name</label><input class="adm-input" id="sup-name" value="' + esc(s.name || '') + '"></div>' +
                '<div class="adm-field"><label class="adm-label" for="sup-contact">Contact name</label><input class="adm-input" id="sup-contact" value="' + esc(s.contact_name || '') + '"></div>' +
                '<div class="adm-field"><label class="adm-label" for="sup-phone">Phone</label><input class="adm-input" id="sup-phone" value="' + esc(s.phone || '') + '"></div>' +
                '<div class="adm-field"><label class="adm-label" for="sup-email">Email</label><input class="adm-input" id="sup-email" value="' + esc(s.email || '') + '"></div>' +
                '<div class="adm-field"><label class="adm-label" for="sup-url">Catalogue link</label><input class="adm-input" id="sup-url" placeholder="https://" value="' + esc(s.catalogue_url || '') + '"></div>' +
                '<div class="adm-field"><label class="adm-label" for="sup-reliability">Reliability</label><select class="adm-input" id="sup-reliability">' +
                ['untested', 'reliable', 'watch', 'avoid'].map(function (v) { return '<option value="' + v + '"' + (s.reliability === v ? ' selected' : '') + '>' + v + '</option>'; }).join('') +
                '</select></div>' +
                '<div class="adm-field"><label class="adm-label" for="sup-reliability-note">What happened</label><textarea class="adm-input" id="sup-reliability-note" rows="2">' + esc(s.reliability_note || '') + '</textarea></div>',
            actions: [
                { label: 'Cancel', onClick: function () { modal.close(); } },
                {
                    label: 'Save', kind: 'primary',
                    onClick: function (btn) {
                        var body = {
                            name: (document.getElementById('sup-name') || {}).value,
                            contact_name: (document.getElementById('sup-contact') || {}).value,
                            phone: (document.getElementById('sup-phone') || {}).value,
                            email: (document.getElementById('sup-email') || {}).value,
                            catalogue_url: (document.getElementById('sup-url') || {}).value,
                            reliability: (document.getElementById('sup-reliability') || {}).value,
                            reliability_note: (document.getElementById('sup-reliability-note') || {}).value
                        };
                        btn.disabled = true;
                        request(s.id ? '/admin/suppliers/' + s.id : '/admin/suppliers', { method: s.id ? 'PUT' : 'POST', body: body })
                            .then(function () { modal.close(); toast('Supplier saved'); renderSuppliers(); })
                            .catch(function (err) { btn.disabled = false; toast(err.message || 'That did not work', 'err'); });
                    }
                }
            ]
        });
    }

    function openSupplierPriceDialog(supplierId) {
        modal.show({
            title: 'Record a price',
            body: '<div class="adm-field"><label class="adm-label" for="price-material">Material</label><input class="adm-input" id="price-material" placeholder="Fabric name"></div>' +
                '<div class="adm-field"><label class="adm-label" for="price-amount">Amount</label><input class="adm-input" id="price-amount" type="number" step="0.01"></div>' +
                '<div class="adm-field"><label class="adm-label" for="price-unit">Unit</label><select class="adm-input" id="price-unit"><option value="per_metre">per metre</option><option value="per_kg">per kg</option><option value="per_piece">per piece</option></select></div>' +
                '<div class="adm-field"><label class="adm-label" for="price-seen">Seen on</label><input class="adm-input" id="price-seen" type="date"></div>' +
                '<div class="adm-field"><label class="adm-label" for="price-source">Where from</label><input class="adm-input" id="price-source" placeholder="A page, a call, a quote"></div>',
            actions: [
                { label: 'Cancel', onClick: function () { modal.close(); } },
                {
                    label: 'Save price', kind: 'primary',
                    onClick: function (btn) {
                        var body = {
                            material_name: (document.getElementById('price-material') || {}).value,
                            price_amount: (document.getElementById('price-amount') || {}).value,
                            price_unit: (document.getElementById('price-unit') || {}).value,
                            seen_on: (document.getElementById('price-seen') || {}).value,
                            source: (document.getElementById('price-source') || {}).value
                        };
                        btn.disabled = true;
                        request('/admin/suppliers/' + supplierId + '/prices', { method: 'POST', body: body })
                            .then(function () { modal.close(); toast('Price recorded'); renderSuppliers(); })
                            .catch(function (err) { btn.disabled = false; toast(err.message || 'That did not work', 'err'); });
                    }
                }
            ]
        });
    }

    // The production network: every workshop we have a record of, with the state
    // somebody set and the listing the details came from. Nothing here is a quote.
    // What needs a decision, grouped by the kind of problem so thirteen items read as a
    // few problems with counts rather than thirteen separate alarms.
    var MONITORING_GROUPS = {
        missing_material: { title: 'No material recorded', hint: 'Neither the estimate nor the tech pack has a material for the piece.' },
        late: { title: 'Past the promised date', hint: 'The promised date is the listing lead time counted from the order date.' },
        due_soon: { title: 'Due soon', hint: 'Inside the warning window before the promised date.' },
        unapproved_spec: { title: 'Tech pack version not approved', hint: 'A version is current that the customer has not approved.' },
        capacity: { title: 'Workshop over its open-piece limit', hint: 'The workshop holding the piece has more open pieces than the limit.' }
    };

    function monitoringHtml(data) {
        if (!data) {
            return '<div class="adm-card"><div class="adm-card-body adm-muted">The production watch could not be read, so nothing is listed here. That is not the same as nothing being wrong.</div></div>';
        }
        var items = data.items || [];
        if (!items.length) {
            return '<div class="adm-card"><div class="adm-card-body adm-muted">Nothing is flagged: every open piece has a material, a promised date that has not passed, and an approved specification.</div></div>';
        }
        var groups = {};
        items.forEach(function (item) { (groups[item.kind] = groups[item.kind] || []).push(item); });
        var kindCount = Object.keys(groups).length;
        var urgent = Number(data.high || 0);
        var html = '<div class="adm-card"><div class="adm-card-head"><div><div class="adm-section-title">Production watch</div>' +
            '<div class="adm-hint">' + items.length + (items.length === 1 ? ' item needs' : ' items need') + ' a decision, in ' +
            kindCount + (kindCount === 1 ? ' kind' : ' kinds') + ' of problem. ' +
            urgent + (urgent === 1 ? ' is urgent.' : ' are urgent.') + '</div></div></div><div class="adm-card-body">';
        Object.keys(MONITORING_GROUPS).forEach(function (kind) {
            var list = groups[kind];
            if (!list || !list.length) return;
            var meta = MONITORING_GROUPS[kind];
            html += '<div style="margin-bottom:16px">' +
                '<div class="adm-cell-main">' + esc(meta.title) + ' ' + pill('pending', String(list.length)) + '</div>' +
                '<div class="adm-hint">' + esc(meta.hint) + '</div>' +
                list.map(function (item) {
                    return '<div class="adm-item-row"><div><div class="adm-cell-sub">' + esc(item.what) + '</div>' +
                        '<div class="adm-cell-sub" style="margin-top:2px">Next: ' + esc(item.action) + '</div></div>' +
                        '<div class="adm-num">' + (item.order_id
                            ? '<button class="adm-btn adm-btn--sm" data-monitor-order="' + Number(item.order_id) + '">Open the order</button>'
                            : '') + '</div></div>';
                }).join('') + '</div>';
        });
        html += (data.note ? '<div class="adm-hint">' + esc(data.note) + '</div>' : '') + '</div></div>';
        return html;
    }

    function renderProduction() {
        var host = $('#production-body');
        if (!host) return;
        host.innerHTML = '<div class="adm-card"><div class="adm-card-body adm-muted">Reading the workshops…</div></div>';
        Promise.all([
            request('/admin/production-partners'),
            request('/admin/production/monitoring').catch(function () { return null; })
        ]).then(function (all) {
            var data = all[0];
            var partners = (data && data.partners) || [];
            lastPartners = partners;
            var html = monitoringHtml(all[1]);
            if (!partners.length) {
                html += '<div class="adm-card">' + emptyState('No workshops yet', 'A partner record is added by the admin, with where its details came from.') + '</div>';
                host.innerHTML = html;
                return;
            }
            html += '<div class="adm-card">';
            html += '<div class="adm-card-head"><div><div class="adm-section-title">Workshops and factories</div>' +
                '<div class="adm-hint">Unverified means nobody has called them yet. The note is what the call taught you.</div></div></div>';
            html += table('<th>Workshop</th><th>Area</th><th>Minimum</th><th>State</th><th class="adm-num">Orders</th><th>What it has done</th><th>Capacity</th><th class="adm-num">Actions</th>',
                partners.map(function (p) {
                    var statePill = p.verification_state === 'verified' ? pill('verified', 'confirmed')
                        : (p.verification_state === 'rejected' ? pill('rejected', 'cancelled') : pill('unverified', 'pending'));
                    return '<tr>' +
                        '<td><div class="adm-cell-main">' + esc(p.business_name) + '</div>' +
                        (p.source_url ? '<div class="adm-cell-sub"><a href="' + esc(p.source_url) + '" target="_blank" rel="noopener">' + esc(p.source_note || 'source') + '</a></div>' : '') +
                        '<div class="adm-cell-sub">' + esc(p.contact_phones || 'no phone on the listing') + '</div>' +
                        '<div class="adm-cell-sub">' + esc(p.specialties || 'not stated') + '</div>' +
                        '</td>' +
                        '<td>' + esc(p.area || '—') + '</td>' +
                        '<td>' + esc(p.min_order || 'not published') + '</td>' +
                        '<td>' + statePill + (p.verification_note ? '<div class="adm-cell-sub">' + esc(p.verification_note) + '</div>' : '') + '</td>' +
                        '<td class="adm-num">' + Number(p.assignments || 0) + '</td>' +
                        '<td class="adm-cell-sub">' + partnerHistoryLine(p.history) + '</td>' +
                        '<td class="adm-cell-sub">' + (p.capacity_pieces_month === null || p.capacity_pieces_month === undefined
                            ? 'not recorded'
                            : Number(p.capacity_pieces_month) + ' a month' + (p.turnaround_days ? ', ' + Number(p.turnaround_days) + ' days' : '')) +
                            (p.capacity_source ? '<div class="adm-hint">' + esc(p.capacity_source) + '</div>' : '') + '</td>' +
                        '<td class="adm-num"><div class="adm-actions">' +
                        '<button class="adm-btn adm-btn--sm" data-partner-state="' + p.id + '">Set state</button>' +
                        '<button class="adm-btn adm-btn--sm" data-partner-capacity="' + p.id + '">Capacity</button>' +
                        '</div></td>' +
                        '</tr>';
                }).join(''));
            html += '</div>';
            host.innerHTML = html;
        }).catch(function (err) {
            host.innerHTML = '<div class="adm-card"><div class="adm-card-body adm-muted">' + esc(err.message || 'The workshops could not be read') + '</div></div>';
        });
    }

    // What a workshop has actually delivered, from stage records: pieces, on time against
    // the promised date, how long it took, and any defect case. No score, no percentage.
    function partnerHistoryLine(history) {
        if (!history) return 'nothing recorded';
        if (!history.pieces) return 'no piece assigned yet, so nothing is known about what it delivers';
        var bits = [];
        bits.push(history.pieces + (history.pieces === 1 ? ' piece assigned' : ' pieces assigned'));
        if (history.delivered) bits.push(history.delivered + ' delivered');
        if (history.on_time || history.late) {
            bits.push('on time ' + history.on_time + ' of ' + (history.on_time + history.late));
        } else if (history.no_promise) {
            bits.push('no promised date to judge ' + (history.no_promise === 1 ? 'it' : 'them') + ' against');
        }
        if (history.avg_days !== null && history.avg_days !== undefined) bits.push(history.avg_days + ' days on average');
        if (history.defect_cases) bits.push(history.defect_cases + (history.defect_cases === 1 ? ' defect case' : ' defect cases'));
        return esc(bits.join(' · '));
    }

    // Capacity is a number with a source, because a number without one is a guess.
    function openPartnerCapacityDialog(partner) {
        var current = partner.capacity_pieces_month === null || partner.capacity_pieces_month === undefined ? '' : partner.capacity_pieces_month;
        var days = partner.turnaround_days === null || partner.turnaround_days === undefined ? '' : partner.turnaround_days;
        modal.show({
            title: titled('Capacity: ' + partner.business_name, 'السعة: ' + partner.business_name),
            body: '<div class="adm-field"><label class="adm-label" for="cap-pieces">Pieces a month</label>' +
                '<input class="adm-input" id="cap-pieces" inputmode="numeric" value="' + esc(String(current)) + '" placeholder="Leave empty if nobody has said"></div>' +
                '<div class="adm-field"><label class="adm-label" for="cap-days">Turnaround in days</label>' +
                '<input class="adm-input" id="cap-days" inputmode="numeric" value="' + esc(String(days)) + '" placeholder="Leave empty if nobody has said"></div>' +
                '<div class="adm-field"><label class="adm-label" for="cap-source">Where did the number come from? <span class="adm-hint">required when you enter one</span></label>' +
                '<textarea class="adm-input" id="cap-source" rows="3" placeholder="Spoke to X on this date. They take N pieces a month, N working days.">' + esc(partner.capacity_source || '') + '</textarea></div>',
            actions: [
                { label: 'Cancel', onClick: function () { modal.close(); } },
                {
                    label: 'Save',
                    kind: 'primary',
                    onClick: function (btn) {
                        var piecesEl = document.getElementById('cap-pieces');
                        var daysEl = document.getElementById('cap-days');
                        var sourceEl = document.getElementById('cap-source');
                        btn.disabled = true;
                        request('/admin/production-partners/' + partner.id + '/capacity', {
                            method: 'PUT',
                            body: {
                                capacity_pieces_month: piecesEl && piecesEl.value.trim() !== '' ? Number(piecesEl.value.trim()) : null,
                                turnaround_days: daysEl && daysEl.value.trim() !== '' ? Number(daysEl.value.trim()) : null,
                                source: sourceEl ? sourceEl.value.trim() : ''
                            }
                        }).then(function () {
                            modal.close();
                            toast('Capacity saved');
                            renderProduction();
                        }).catch(function (err) {
                            btn.disabled = false;
                            toast(err.message || 'That did not work', 'err');
                        });
                    }
                }
            ]
        });
    }

    // The state is only worth recording with the words that justify it.
    function openPartnerStateDialog(partnerId) {
        var options = ['unverified', 'verified', 'rejected'].map(function (s) {
            return '<option value="' + s + '">' + s + '</option>';
        }).join('');
        modal.show({
            title: 'Set the verification state',
            body: '<div class="adm-field"><label class="adm-label" for="partner-state">State</label>' +
                '<select class="adm-input" id="partner-state">' + options + '</select></div>' +
                '<div class="adm-field"><label class="adm-label" for="partner-state-note">What did the call tell you? <span class="adm-hint">required unless you are clearing the state</span></label>' +
                '<textarea class="adm-input" id="partner-state-note" rows="3" placeholder="Spoke to X on this date. Minimum is N pieces, sample costs Y, N working days."></textarea></div>',
            actions: [
                { label: 'Cancel', onClick: function () { modal.close(); } },
                {
                    label: 'Save state',
                    kind: 'primary',
                    onClick: function (btn) {
                        var stateEl = document.getElementById('partner-state');
                        var noteEl = document.getElementById('partner-state-note');
                        btn.disabled = true;
                        request('/admin/production-partners/' + partnerId + '/verification', {
                            method: 'PUT',
                            body: { state: stateEl ? stateEl.value : '', note: noteEl ? noteEl.value.trim() : '' }
                        }).then(function () {
                            modal.close();
                            toast('State saved');
                            renderProduction();
                        }).catch(function (err) {
                            btn.disabled = false;
                            toast(err.message || 'That did not work', 'err');
                        });
                    }
                }
            ]
        });
    }

    // Every conversation in the store, with who is in it and what was last said.
    function renderConversations() {
        var host = $('#conversations-body');
        if (!host) return;
        host.innerHTML = '<div class="adm-card"><div class="adm-card-body adm-muted">Loading conversations…</div></div>';
        request('/chat/conversations').then(function (rows) {
            if (!Array.isArray(rows) || !rows.length) {
                host.innerHTML = '<div class="adm-card">' + emptyState('No conversations yet', 'A thread opens the moment a customer contacts a designer.') + '</div>';
                return;
            }
            var html = '<div class="adm-card">';
            html += table('<th>With</th><th>Type</th><th>Last message</th><th class="adm-num">Unread</th><th class="adm-num">Actions</th>',
                rows.map(function (c) {
                    var who = c.kind === 'admin_designer'
                        ? 'LUMINA ↔ ' + esc(c.designer_name)
                        : esc(c.customer_name) + ' ↔ ' + esc(c.designer_name);
                    return '<tr>' +
                        '<td class="adm-cell-main">' + who + '</td>' +
                        '<td class="adm-cell-sub">' + (c.kind === 'admin_designer' ? 'Direct' : 'Customer') + '</td>' +
                        '<td><div class="adm-cell-sub" style="max-width:420px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(c.last_message || 'No messages yet') + '</div></td>' +
                        '<td class="adm-num">' + (c.unread ? num(c.unread) : '—') + '</td>' +
                        '<td><div class="adm-actions"><button class="adm-btn adm-btn--sm" data-chat="' + c.id + '">' + icon('eye') + 'Open</button>' +
                            '<button class="adm-btn adm-btn--sm adm-btn--danger" data-chat-delete="' + c.id + '">' + icon('x') + 'Delete</button></div></td>' +
                        '</tr>';
                }).join(''),
                emptyState('No conversations yet', 'A thread opens the moment a customer contacts a designer.'));
            host.innerHTML = html + '</div>';
        }).catch(function (err) {
            host.innerHTML = '<div class="adm-card">' + emptyState('Could not load conversations', err.message || 'Try again') + '</div>';
        });
    }

    // LUMINA's own thread with a designer: one per designer, opened the first time.
    function openDesignerThread(designerId, designerName) {
        request('/chat/conversations', { method: 'POST', body: { designerId: Number(designerId), kind: 'admin_designer' } })
            .then(function (conversation) {
                openConversation(conversation.id);
            })
            .catch(function (err) {
                toast(err.message || 'Could not open the thread', 'error');
            });
    }

    function openConversation(id) {
        request('/chat/conversations/' + id + '/messages').then(function (data) {
            var messages = (data && data.messages) || [];
            var body = '<div id="adm-chat-thread" style="max-height:46vh;overflow-y:auto;display:flex;flex-direction:column;gap:8px">' +
                (messages.length ? messages.map(function (m) {
                    var mine = m.sender_role === 'admin';
                    return '<div style="align-self:' + (mine ? 'flex-end' : 'flex-start') + ';max-width:78%;background:' + (mine ? 'rgba(0,229,255,0.16)' : 'rgba(255,255,255,0.06)') + ';border:1px solid rgba(255,255,255,0.08);border-radius:14px;padding:8px 12px">' +
                        '<div class="adm-cell-sub" style="margin-bottom:2px">' + esc(m.sender_role === 'admin' ? 'LUMINA' : (m.sender_name || m.sender_email)) + '</div>' +
                        '<div class="adm-cell-main" style="white-space:pre-wrap">' + esc(m.body) + '</div>' +
                        '<div class="adm-cell-sub" style="margin-top:2px">' + esc(dateTimeLabel(m.created_at)) + '</div></div>';
                }).join('') : '<div class="adm-muted">No messages yet.</div>') + '</div>' +
                '<div class="adm-field" style="margin-top:12px"><label class="adm-label" for="adm-chat-input">Reply</label>' +
                '<textarea class="adm-input" id="adm-chat-input" rows="3" placeholder="Write as LUMINA"></textarea></div>';
            modal.show({
                title: 'Conversation',
                body: body,
                actions: [
                    { label: 'Close', onClick: function () { modal.close(); } },
                    {
                        label: 'Send', kind: 'primary',
                        onClick: function (btn) {
                            var text = ($('#adm-chat-input').value || '').trim();
                            if (!text) return;
                            btn.disabled = true;
                            request('/chat/conversations/' + id + '/messages', { method: 'POST', body: { body: text } })
                                .then(function () { modal.close(); toast('Message sent'); renderConversations(); })
                                .catch(function (err) { btn.disabled = false; toast(err.message || 'Could not send', 'error'); });
                        }
                    }
                ]
            });
        }).catch(function (err) {
            toast(err.message || 'Could not open the conversation', 'error');
        });
    }

    function render(view) {
        var renderer = RENDERERS[view];
        if (renderer) renderer();
    }

    document.addEventListener('click', function (event) {
        if (event.target && event.target.id === 'material-new') openMaterialDialog(null);
    });

    function navigate(view, filterPatch) {
        view = resolveView(view) || 'overview';
        state.view = view;
        if (filterPatch && state.filters[view]) {
            Object.keys(filterPatch).forEach(function (k) { state.filters[view][k] = filterPatch[k]; });
            state.filters[view].page = 1;
        }
        $$('.adm-view').forEach(function (section) {
            section.classList.toggle('is-active', section.getAttribute('data-view-panel') === view);
        });
        $$('.adm-nav-item').forEach(function (btn) {
            btn.classList.toggle('is-active', btn.getAttribute('data-view') === view);
        });
        $('#adm-crumb').textContent = TITLES[view] || view;
        var viewName = TITLES[view] || 'Console';
        document.title = titled('LUMINA | ' + viewName, 'LUMINA | ' + arPhrase(viewName));
        var hash = hashFor(view);
        if (window.location.hash !== hash) {
            try { history.replaceState(null, '', hash); } catch (e) { /* file:// */ }
        }
        $('#adm-sidebar').classList.remove('is-open');
        // A drawer belongs to the section that opened it. Leaving it open over the
        // next section showed one view's details on top of another's.
        drawer.close();
        render(view);
        window.scrollTo({ top: 0, behavior: 'instant' in window ? 'instant' : 'auto' });
    }

    /* ---------- events ---------- */

    function bindEvents() {
        document.addEventListener('click', function (event) {
            var target = event.target.closest ? event.target.closest('[data-chat]') : null;
            if (target) openConversation(target.getAttribute('data-chat'));
        });
        document.addEventListener('click', function (event) {
            var del = event.target.closest ? event.target.closest('[data-chat-delete]') : null;
            if (del) {
                var id = del.getAttribute('data-chat-delete');
                confirmDialog({
                    title: 'Delete this conversation?',
                    body: '<p>The whole thread and its messages are removed for everyone in it.</p>',
                    confirmLabel: 'Delete conversation',
                    danger: true,
                    onConfirm: function () {
                        return request('/admin/chat/conversations/' + id, { method: 'DELETE' }).then(function () {
                            toast('Conversation deleted');
                            renderConversations();
                        });
                    }
                });
                return;
            }
            var target = event.target.closest ? event.target.closest('[data-message-designer]') : null;
            if (target) openDesignerThread(target.getAttribute('data-message-designer'), target.getAttribute('data-name'));
        });
        document.addEventListener('click', function (event) {
            var target = event.target.closest('[data-view], [data-goto], [data-page], [data-order], [data-rename], [data-product-status], [data-delete-product], [data-designer], [data-delete-user], [data-verify-user], [data-delete-feedback], [data-action], [data-retry], [data-sheet-clear], [data-sheet-flag], [data-sheet-hold], [data-sheet-delete], [data-monitor-order], [data-fit-history], [data-partner-capacity], [data-biz-quote], [data-biz-sample], [data-biz-batch], [data-biz-refresh], [data-occ-open], [data-occ-refresh], [data-occ-verify], [data-occ-correct], [data-occ-stage], [data-occ-quote], [data-occ-cancel]');
            if (!target) return;

            if (target.hasAttribute('data-view')) { navigate(target.getAttribute('data-view')); return; }
            if (target.hasAttribute('data-sheet-clear')) { reviewSheet(target.getAttribute('data-sheet-clear'), 'clear'); return; }
            if (target.hasAttribute('data-sheet-flag')) { reviewSheet(target.getAttribute('data-sheet-flag'), 'flag', 'Please check this number again.'); return; }
            if (target.hasAttribute('data-sheet-hold')) { reviewSheet(target.getAttribute('data-sheet-hold'), 'hold', 'Held for a second look before cutting.'); return; }
            if (target.hasAttribute('data-sheet-delete')) {
                var sheetId = target.getAttribute('data-sheet-delete');
                request('/admin/measurements/' + sheetId, { method: 'DELETE' })
                    .then(function () { toast('Sheet deleted'); return load('measurements', true); })
                    .then(function () { render(state.view); })
                    .catch(function (err) { toast(err.message || 'Could not delete the sheet', 'error'); });
                return;
            }
            if (target.hasAttribute('data-goto')) { navigate(target.getAttribute('data-goto')); return; }
            if (target.hasAttribute('data-retry')) { refreshData().then(function () { render(state.view); }); return; }

            if (target.hasAttribute('data-page')) {
                var view = target.getAttribute('data-page');
                var to = Number(target.getAttribute('data-page-to'));
                if (!state.filters[view] || to < 1) return;
                state.filters[view].page = to;
                render(view);
                return;
            }
            if (target.hasAttribute('data-biz-refresh')) { renderBusiness(); return; }
            if (target.hasAttribute('data-occ-refresh')) { renderOccasions(); return; }
            if (target.hasAttribute('data-biz-quote')) { openBusinessQuotation(Number(target.getAttribute('data-biz-quote')), target.getAttribute('data-biz-code'), Number(target.getAttribute('data-biz-qty'))); return; }
            if (target.hasAttribute('data-biz-sample')) { openBusinessSample(Number(target.getAttribute('data-biz-sample'))); return; }
            if (target.hasAttribute('data-biz-batch')) { openBusinessBatch(Number(target.getAttribute('data-biz-batch')), Number(target.getAttribute('data-biz-qty'))); return; }
            if (target.hasAttribute('data-occ-open')) { openOccasionGroup(Number(target.getAttribute('data-occ-open'))); return; }
            if (target.hasAttribute('data-occ-verify')) { openOccasionCheck(Number(target.getAttribute('data-occ-group')), target.getAttribute('data-occ-verify'), 'verified'); return; }
            if (target.hasAttribute('data-occ-correct')) { openOccasionCheck(Number(target.getAttribute('data-occ-group')), target.getAttribute('data-occ-correct'), 'corrected'); return; }
            if (target.hasAttribute('data-supplier-new')) { openSupplierDialog(null); return; }
            if (target.hasAttribute('data-supplier-edit')) {
                request('/admin/suppliers/' + target.getAttribute('data-supplier-edit')).then(function (data) { openSupplierDialog(data.supplier); }).catch(function (err) { toast(err.message || 'Could not read the supplier', 'err'); });
                return;
            }
            if (target.hasAttribute('data-supplier-price')) { openSupplierPriceDialog(target.getAttribute('data-supplier-price')); return; }
            if (target.hasAttribute('data-verify-designer')) { openVerificationDialog(target.getAttribute('data-verify-designer')); return; }
            if (target.hasAttribute('data-assign-order')) { runAssignment(target.getAttribute('data-assign-order')); return; }
            if (target.hasAttribute('data-partner-state')) { openPartnerStateDialog(target.getAttribute('data-partner-state')); return; }
            if (target.hasAttribute('data-partner-capacity')) {
                var capId = target.getAttribute('data-partner-capacity');
                var capPartner = lastPartners.filter(function (x) { return String(x.id) === String(capId); })[0];
                if (capPartner) openPartnerCapacityDialog(capPartner);
                else toast('That workshop is not in the list', 'err');
                return;
            }
            if (target.hasAttribute('data-order')) { openOrderDrawer(target.getAttribute('data-order')); return; }
            if (target.hasAttribute('data-monitor-order')) { openOrderDrawer(target.getAttribute('data-monitor-order')); return; }
            if (target.hasAttribute('data-fit-history')) { openFitHistory(target.getAttribute('data-fit-history')); return; }
            if (target.hasAttribute('data-rename')) { openRenameDialog(target.getAttribute('data-rename')); return; }
            if (target.hasAttribute('data-product-status')) {
                setProductStatus(target.getAttribute('data-product-status'), target.getAttribute('data-status'));
                return;
            }
            if (target.hasAttribute('data-delete-product')) { deleteProduct(target.getAttribute('data-delete-product')); return; }
            if (target.hasAttribute('data-designer')) { openDesignerDrawer(target.getAttribute('data-designer')); return; }
            if (target.hasAttribute('data-delete-user')) { deleteUser(target.getAttribute('data-delete-user')); return; }
            if (target.hasAttribute('data-verify-user')) { verifyUser(target.getAttribute('data-verify-user')); return; }
            if (target.hasAttribute('data-delete-feedback')) { deleteFeedback(target.getAttribute('data-delete-feedback')); return; }
            if (target.getAttribute('data-action') === 'read-notifications') {
                request('/admin/notifications/read', { method: 'POST' })
                    .then(function () { toast('Notifications marked read'); return refreshData(['notifications']); })
                    .then(function () { render(state.view); })
                    .catch(function (err) { toast(err.message, 'err'); });
            }
        });

        document.addEventListener('click', function (event) {
            var b = event.target.closest ? event.target.closest('[data-gallery-review]') : null;
            if (!b) return;
            var review = b.getAttribute('data-review');
            b.disabled = true;
            request('/admin/gallery/' + b.getAttribute('data-gallery-review') + '/review', { method: 'PUT', body: { review: review } })
                .then(function () { toast(review === 'approved' ? 'Piece is now shown' : 'Piece is not shown'); renderGallery(); })
                .catch(function (err) { b.disabled = false; toast(err.message || 'That did not work', 'err'); });
        });

        document.addEventListener('change', function (event) {
            var select = event.target.closest('[data-filter]');
            if (!select) return;
            var view = select.getAttribute('data-filter');
            var name = select.getAttribute('data-name');
            if (!state.filters[view]) return;
            state.filters[view][name] = select.value;
            state.filters[view].page = 1;
            render(view);
        });

        var onSearch = debounce(function (input) {
            var view = input.getAttribute('data-search');
            if (!state.filters[view]) return;
            state.filters[view].q = input.value;
            state.filters[view].page = 1;
            state.pendingSearch = view;
            render(view);
            var again = document.querySelector('[data-search="' + view + '"]');
            if (again) {
                again.focus();
                var value = again.value;
                again.value = '';
                again.value = value;
            }
        }, 220);

        document.addEventListener('input', function (event) {
            var input = event.target.closest('[data-search]');
            if (input) onSearch(input);
        });

        $('#adm-refresh').addEventListener('click', function () {
            var btn = this;
            btn.disabled = true;
            btn.querySelector('svg').classList.add('adm-spin');
            refreshData().then(function () {
                render(state.view);
                toast('Console refreshed');
            }).finally(function () {
                btn.disabled = false;
                btn.querySelector('svg').classList.remove('adm-spin');
            });
        });

        $('#adm-menu').addEventListener('click', function () { $('#adm-sidebar').classList.toggle('is-open'); });
        $('#adm-scrim').addEventListener('click', function () { modal.close(); drawer.close(); });
        $('#adm-drawer-close').addEventListener('click', function () { drawer.close(); });
        $('#adm-logout').addEventListener('click', logout);

        document.addEventListener('keydown', function (event) {
            if (event.key === 'Escape') { modal.close(); drawer.close(); }
        });

        window.addEventListener('hashchange', function () {
            var view = resolveView(window.location.hash);
            if (view && view !== state.view) navigate(view);
        });
    }

    function logout() {
        request('/auth/logout', { method: 'POST' }).catch(function () {}).then(function () {
            document.cookie = 'lumina_session_hint=; Max-Age=0; path=/';
            window.location.href = 'login.html';
        });
    }

    /* ---------- boot ---------- */

    function boot() {
        bindEvents();
        request('/auth/profile').then(function (user) {
            if (!user || user.role !== 'admin') {
                window.location.href = 'index.html';
                return;
            }
            state.user = user;
            $('#adm-me-name').textContent = user.username || user.email;
            $('#adm-avatar').textContent = initials(user.username || user.email);
            var start = resolveView(window.location.hash);
            navigate(start || 'overview');
            loadAll().then(function () {
                updateChrome();
                render(state.view);
            });
        }).catch(function () {
            LuminaReturn.signIn();
        });
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();
})();
