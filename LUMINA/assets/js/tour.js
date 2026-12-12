/* First-run tour.
 *
 * A spotlight walkthrough, not a card of instructions: at each step the page dims, one
 * element stays lit, and a small card beside it says what that control does. The steps
 * follow the order a person actually uses the site, and a customer's tour crosses pages
 * the way they would: the collection, a piece, the cart.
 *
 * The tour is started once per account, skippable at any step, and it can be replayed
 * from the help control in the corner. What was seen is recorded on the account
 * (guide_seen_at) rather than in the browser, so it does not return on another device.
 */
(function () {
    'use strict';

    var STORE = 'lumina_tour_v1';
    var LAYER_ID = 'tour-layer';

    // Each step: page it lives on, what to light up, and what to say. `before` opens a
    // tab when the control lives inside one; `advance` clicks the thing the step just
    // described, so the tour follows the customer instead of teleporting them.
    var TOURS = {
        customer: [
            {
                page: 'index.html',
                target: '#designer-products-grid',
                title: 'The collection',
                body: 'What independent designers have published. Every card shows the piece, the price and who made it.'
            },
            {
                page: 'index.html',
                target: '.product-card',
                title: 'Open a piece',
                body: 'A card opens the piece: photographs, sizes or made to measure, and how it is made.',
                advance: '.product-card a'
            },
            {
                page: 'product-detail.html',
                target: '#add-to-cart-btn',
                title: 'Buy it, or measure first',
                body: 'A stock piece goes straight into the cart. A made-to-measure piece asks for six measurements first, so it is cut to you.'
            },
            {
                page: 'product-detail.html',
                target: '#contact-designer-btn',
                title: 'Ask the designer',
                body: 'Fit, fabric, timing: ask here. The thread stays with the order, so the answer is there later.'
            },
            {
                page: 'cart.html',
                target: '#checkout-btn',
                title: 'What you pay',
                body: 'You pay a deposit when you order and the balance before the piece ships. The cart and your order history show both.'
            }
        ],
        designer: [
            {
                page: 'designer-portal.html',
                target: '#initialize-asset-btn',
                title: 'Publish a piece',
                body: 'A photo, a name, a price in EGP and a description of at least 20 characters. It reaches the store once it is approved.',
                before: function () { if (typeof showTab === 'function') showTab('my-products'); }
            },
            {
                page: 'designer-portal.html',
                target: '#designer-orders-list',
                title: 'Your orders',
                body: 'Every order arrives here with the piece, the customer and the stage it is at.',
                before: function () { if (typeof showTab === 'function') showTab('orders'); }
            },
            {
                page: 'designer-portal.html',
                target: '[onclick^="openCutSheet"]',
                title: 'The cut sheet',
                body: 'A made-to-measure order carries the customer\'s measurements. Open the sheet before you cut.',
                before: function () { if (typeof showTab === 'function') showTab('orders'); }
            },
            {
                page: 'designer-portal.html',
                target: '[onclick^="advanceItemStage"]',
                title: 'Move the stage',
                body: 'In production, quality check, delivery. The customer sees the same stage you set, so mark it as you go.',
                before: function () { if (typeof showTab === 'function') showTab('orders'); }
            },
            {
                page: 'designer-portal.html',
                target: '#stat-revenue',
                title: 'What you have earned',
                body: 'Your revenue and uploads, counted from the orders that went through.',
                before: function () { if (typeof showTab === 'function') showTab('analytics'); }
            }
        ]
    };

    function pageName() {
        var name = window.location.pathname.split('/').pop();
        return name || 'index.html';
    }

    function load() {
        try { return JSON.parse(window.localStorage.getItem(STORE) || 'null'); } catch (e) { return null; }
    }

    function save(state) {
        try { window.localStorage.setItem(STORE, JSON.stringify(state)); } catch (e) {}
    }

    function clear() {
        try { window.localStorage.removeItem(STORE); } catch (e) {}
    }

    function profile() {
        return fetch(window.API_BASE + '/auth/profile', { credentials: 'include' })
            .then(function (r) { return r.ok ? r.json() : null; })
            .catch(function () { return null; });
    }

    function markSeen() {
        return fetch(window.API_BASE + '/auth/guide-seen', { method: 'POST', credentials: 'include' }).catch(function () {});
    }

    /* ---------- drawing ---------- */

    function removeLayer() {
        var layer = document.getElementById(LAYER_ID);
        if (layer) layer.remove();
    }

    function draw(state, role) {
        var steps = TOURS[role];
        var step = steps[state.i];
        if (!step) { finish(state); return; }

        if (step.before) {
            try { step.before(); } catch (e) {}
        }

        // Some controls are drawn after their data arrives (the collection fills in, an
        // order list appears). Give the page a moment to put the control on screen before
        // deciding the step has nothing to point at.
        var attempts = 0;
        (function look() {
            var found = document.querySelector(step.target);
            var box = found ? found.getBoundingClientRect() : null;
            var ready = found && box.width >= 20 && box.height >= 20;
            if (!ready && attempts < 10) {
                attempts += 1;
                setTimeout(look, 350);
                return;
            }
            if (!ready) {
                if (state.i + 1 < steps.length) { state.i += 1; save(state); draw(state, role); }
                else finish(state);
                return;
            }
            show(step, found);
        })();

        function show(step, target) {

        // A section taller than the screen cannot be lit as a spotlight: the dim would
        // have nowhere to fall. Point at its first piece instead.
        if (target.getBoundingClientRect().height > window.innerHeight * 0.6) {
            var inner = null;
            for (var i = 0; i < target.children.length; i += 1) {
                if (target.children[i].getBoundingClientRect().height > 120) { inner = target.children[i]; break; }
            }
            if (inner) target = inner;
        }

        removeLayer();

        var layer = document.createElement('div');
        layer.id = LAYER_ID;
        layer.setAttribute('role', 'dialog');
        layer.setAttribute('aria-modal', 'true');
        layer.setAttribute('aria-label', step.title);
        layer.style.cssText = 'position:fixed;inset:0;z-index:500;';

        var hole = document.createElement('div');
        hole.id = 'tour-hole';
        hole.style.cssText = 'position:fixed;pointer-events:none;border-radius:16px;' +
            'box-shadow:0 0 0 100vmax rgba(20,17,14,0.78), 0 0 0 1px rgba(201,183,156,0.75) inset;' +
            'transition:all 160ms ease;';

        var card = document.createElement('div');
        card.id = 'tour-card';
        card.style.cssText = 'position:fixed;z-index:501;background:#F5F0E8;color:#14110E;' +
            'border-radius:14px;padding:16px 16px 14px;box-shadow:0 18px 50px rgba(20,17,14,0.35);' +
            'max-height:60vh;overflow:auto;';
        card.innerHTML =
            '<p style="font:700 9px/1 \'Plus Jakarta Sans\',sans-serif;letter-spacing:0.22em;text-transform:uppercase;color:#8A6A52;margin:0 0 6px">' +
                (state.i + 1) + ' of ' + steps.length +
            '</p>' +
            '<h3 style="font:600 19px/1.25 \'Cormorant Garamond\',Georgia,serif;margin:0 0 6px">' + step.title + '</h3>' +
            '<p style="font:400 13px/1.5 \'Plus Jakarta Sans\',sans-serif;margin:0 0 14px;color:#3A3630">' + step.body + '</p>' +
            '<div style="display:flex;align-items:center;justify-content:space-between;gap:12px">' +
                '<button type="button" id="tour-skip" style="background:none;border:0;padding:0;cursor:pointer;' +
                    'font:700 10px/1 \'Plus Jakarta Sans\',sans-serif;letter-spacing:0.18em;text-transform:uppercase;color:#6B655C">Skip</button>' +
                '<button type="button" id="tour-next" style="background:#14110E;color:#F5F0E8;border:0;border-radius:10px;cursor:pointer;' +
                    'padding:10px 18px;font:700 10px/1 \'Plus Jakarta Sans\',sans-serif;letter-spacing:0.18em;text-transform:uppercase">' +
                    (state.i + 1 === steps.length ? 'Done' : 'Next') +
                '</button>' +
            '</div>';

        layer.appendChild(hole);
        layer.appendChild(card);
        document.body.appendChild(layer);

        var done = false;

        function place() {
            if (done) return;
            var rect = target.getBoundingClientRect();
            // The control can leave the page while the tour is open (an empty cart hides
            // the checkout button after its data arrives). Pointing at nothing is worse
            // than ending, so the step gives way to the next one, or to the end.
            if (rect.width < 4 || rect.height < 4) {
                done = true;
                teardown();
                if (state.i + 1 < steps.length) { state.i += 1; save(state); draw(state, role); }
                else finish(state);
                return;
            }
            var pad = 8;
            hole.style.left = Math.max(0, rect.left - pad) + 'px';
            hole.style.top = Math.max(0, rect.top - pad) + 'px';
            hole.style.width = Math.min(window.innerWidth, rect.width + pad * 2) + 'px';
            hole.style.height = Math.min(window.innerHeight, rect.height + pad * 2) + 'px';

            var vw = window.innerWidth;
            var vh = window.innerHeight;
            var cardW = Math.min(330, vw - 24);
            card.style.width = cardW + 'px';
            var cardH = card.offsetHeight || 190;
            var left = Math.min(Math.max(12, rect.left + rect.width / 2 - cardW / 2), vw - cardW - 12);
            var top;
            if (rect.bottom + 14 + cardH <= vh) {
                top = rect.bottom + 14;
            } else if (rect.top - 14 - cardH >= 0) {
                top = rect.top - 14 - cardH;
            } else {
                // Neither side fits: sit at the edge furthest from the control so the
                // card never covers the thing it is describing.
                top = (rect.top + rect.height / 2 < vh / 2) ? vh - cardH - 12 : 12;
            }
            card.style.left = left + 'px';
            card.style.top = Math.max(12, top) + 'px';
        }

        // Images and fonts land after the first paint and move the control, so the card
        // is placed again as the page settles rather than trusting one measurement.
        // Images, fonts and data all arrive after the first paint and move the control, so
        // the card keeps tracking it while the step is open instead of trusting one
        // measurement. A control that leaves the page ends the step (see place()).
        target.scrollIntoView({ block: 'center', behavior: 'smooth' });
        place();
        var watch = setInterval(place, 400);
        window.addEventListener('load', place, { once: true });

        var onResize = function () { place(); };
        window.addEventListener('resize', onResize);
        window.addEventListener('scroll', onResize, true);

        function teardown() {
            done = true;
            clearInterval(watch);
            window.removeEventListener('resize', onResize);
            window.removeEventListener('scroll', onResize, true);
            removeLayer();
        }

        document.getElementById('tour-skip').addEventListener('click', function () {
            teardown();
            finish(state);
        });

        document.getElementById('tour-next').addEventListener('click', function () {
            done = true;
            teardown();
            if (state.i + 1 >= steps.length) { finish(state); return; }
            var clicked = null;
            if (step.advance) {
                clicked = document.querySelector(step.advance);
                if (clicked) clicked.click();
            }
            state.i += 1;
            var nextStep = steps[state.i];
            // Pressing Next is the only thing that may carry the tour to another page,
            // so the crossing is recorded before the page changes.
            state.advancing = nextStep.page !== pageName();
            save(state);
            // Following a click that navigates: the next step renders on the new page.
            if (clicked && nextStep.page !== pageName()) return;
            if (nextStep.page !== pageName()) {
                window.location.href = nextStep.page;
                return;
            }
            setTimeout(function () { draw(state, role); }, 60);
        });

        document.addEventListener('keydown', function onKey(e) {
            if (e.key === 'Escape') { teardown(); document.removeEventListener('keydown', onKey); finish(state); }
        });

        document.getElementById('tour-next').focus({ preventScroll: true });
    }

    }

    function finish(state) {
        clear();
        markSeen();
        // The help control stays put: finishing the tour is not the same as losing the
        // way back into it.
    }

    function start(role, email) {
        var first = TOURS[role][0];
        var state = { role: role, i: 0, active: true, email: email || '', advancing: first.page !== pageName() };
        if (first.page !== pageName()) {
            save(state);
            window.location.href = first.page;
            return;
        }
        save(state);
        draw(state, role);
    }

    function addHelp(role) {
        if (document.getElementById('tour-help')) return;
        var b = document.createElement('button');
        b.id = 'tour-help';
        b.type = 'button';
        b.title = 'Show the guided tour';
        b.setAttribute('aria-label', 'Show the guided tour');
        b.textContent = '?';
        b.style.cssText = 'position:fixed;left:16px;bottom:16px;z-index:400;width:40px;height:40px;border-radius:999px;' +
            'border:1px solid rgba(201,183,156,0.5);background:rgba(20,17,14,0.85);color:#F5F0E8;cursor:pointer;' +
            'font:700 14px/1 \'Plus Jakarta Sans\',sans-serif;';
        b.addEventListener('click', function () { start(role, currentTourEmail); });
        document.body.appendChild(b);
    }

    var currentTourEmail = '';

    function boot() {
        var role = null;
        profile().then(function (user) {
            if (!user || !TOURS[user.role]) return;
            role = user.role;
            currentTourEmail = user.email || '';
            var state = load();
            var pages = TOURS[role].map(function (s) { return s.page; });

            // The tour's place in the browser belongs to the account that reached it.
            // Another account on the same browser must not be dragged into it, and a
            // half-finished tour from a different sign-in is dropped.
            if (state && (!state.email || !user.email || state.email !== user.email)) {
                clear();
                state = null;
            }

            if (state && state.active && state.role === role) {
                var step = TOURS[role][state.i];
                if (step && step.page === pageName()) {
                    // The crossing is spent once the tour is on its own step again.
                    if (state.advancing) { state.advancing = false; save(state); }
                    draw(state, role); addHelp(role); return;
                }
                // Only a press of Next carries the tour to another page. A page load on
                // its own never moves a customer off the page they asked for: an
                // unfinished tour used to send every product page back to the home page.
                if (step && state.advancing) {
                    state.advancing = false;
                    save(state);
                    window.location.href = step.page;
                    return;
                }
                // Saved mid-tour and not advancing: stay put. The tour waits on its own
                // page and the help control brings the customer back to it.
            }

            if (pages.indexOf(pageName()) === -1) return;
            addHelp(role);
            if (!user.guide_seen_at && pageName() === TOURS[role][0].page) {
                setTimeout(function () { start(role, user.email); }, 900);
            }
        });
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();
})();
