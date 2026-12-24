// --- Configuration ---
const isLocalhost = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
var API_BASE = window.API_BASE || (isLocalhost ? `http://${window.location.hostname}:3000/api` : `${window.location.origin}/api`);

if (window.location.protocol === 'file:') {
    API_BASE = 'http://localhost:3000/api'; 
}
window.API_BASE = API_BASE;

function goToSignIn() {
    if (window.LuminaReturn) window.LuminaReturn.signIn();
    else window.location.href = 'login.html';
}

// Shipping and tax are read from the server, which is also what processOrder
// charges. One source, so the cart cannot show one number and charge another.
let orderConfig = null;

// Values that came from another user (a customer's name and address reach the
// designer's portal) are escaped before they are put into markup.
function escapeHtml(value) {
    return String(value === null || value === undefined ? '' : value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function orderDepositSplit(cart, total) {
    if (!orderConfig) return null;
    const mtm = cart.filter(item => item.product_type === 'made_to_measure');
    const mtmSubtotal = mtm.reduce((sum, item) => sum + Number(item.price) * (Number(item.quantity) || 1), 0);
    if (!mtmSubtotal || !Number.isFinite(total)) return null;
    const deposit = Math.round(mtmSubtotal * orderConfig.mtmDepositRate * 100) / 100;
    return { deposit, balance: Math.round((total - deposit) * 100) / 100 };
}

async function loadOrderConfig() {
    try {
        const response = await fetch(`${API_BASE}/order-config`);
        if (!response.ok) return;
        const data = await response.json();
        const shipping = Number(data && data.shipping);
        const taxRate = Number(data && data.taxRate);
        if (Number.isFinite(shipping) && Number.isFinite(taxRate)) {
            orderConfig = { shipping, taxRate, mtmDepositRate: Number(data.mtmDepositRate ?? 0.5), simulatedPayment: Boolean(data && data.simulatedPayment) };
        }
    } catch (err) {
        console.error('Order Config Error:', err);
    }
}
const translations = {
    en: {
        nav_home: "Home",
        nav_ai: "AI Studio",
        nav_designers: "Designers",
        nav_login: "Sign In",
        ai_masterpieces: "AI designs",
        ai_masterpieces_desc: "Generated in the studio and ready to order",
        show_more: "Show more designs",
        hero_title: "Where Local <span class='bg-gradient-to-r from-primary-cyan via-primary-magenta to-primary-gold bg-clip-text text-transparent'>Designers Meet</span> Visionary Fashion",
        hero_subtitle: "Made to measure • Designed by independent designers",
        hero_demo: "Demo checkout: no payment is taken and nothing ships yet.",
        hero_lede: "Clothing designed with you and cut to your measurements. Browse the store, or design your own piece in the studio.",
        hero_cta: "Sign in to open the studio",
        browse_designers: "Browse Designers",
        search: "Search clothing designs...",
        elite: "The Elite Selection",
        feed: "Live Feed",
        desc: "One-off pieces uploaded by our designers",
        join: "Join",
        fav_title: "Your Collection",
        empty_fav: "Empty Collection",
        daily_limit: "Daily Limit",
        available: "Available",
        upload: "Upload New Design",
        analytics_title: "Your sales",
        analytics_revenue: "Total Revenue",
        analytics_sold: "Pieces sold",
        analytics_rate: "Success Rate",
        analytics_sales_chart: "Sales Trajectory",
        analytics_dist_chart: "Sales mix",
        analytics_activity_chart: "Uploads over time",
        cta_title: "Ready to Transform<br>Your Style?",
        cta_desc: "Explore the collection, or start a design in the studio",
        get_started: "Get Started Free",
        try_ai: "Design your own piece",
        select_color: "Select Color",
        quantity: "Quantity",
        palette: "Colour",
        load: "Quantity",
        architecture: "Fit & sizing",
        select_fit: "Select Your Fit",
        inventory_title: "My Collection",
        asset_manifest: "Details",
        awaiting_auth: "Awaiting Authorization",
        acquired: "Completed",
        finalize_trans: "Finalize Transaction",
        terminate_asset: "Delete piece",
        no_sizing: "No sizing",
        default_protocol: "Default"
    },
    ar: {
        nav_home: "الرئيسية",
        nav_ai: "استوديو الذكاء الاصطناعي",
        nav_designers: "المصممين",
        nav_login: "تسجيل الدخول",
        ai_masterpieces: "روائع الذكاء الاصطناعي",
        ai_masterpieces_desc: "صُممت بالذكاء الاصطناعي وجاهزة للاقتناء",
        show_more: "عرض المزيد من الروائع",
        hero_title: "حيث يلتقي <span class='bg-gradient-to-r from-primary-cyan via-primary-magenta to-primary-gold bg-clip-text text-transparent'>المصممون المحليون</span> بموضة المستقبل",
        hero_subtitle: "مقاس حسب الطلب • من تصميم مصممين مستقلين",
        hero_demo: "دفع تجريبي: لا يُحصَّل أي مبلغ، ولا شحن بعد.",
        hero_lede: "ملابس تُصمَّم معك وتُقصّ على مقاسك. تصفّح المتجر، أو صمّم قطعتك في الاستوديو.",
        hero_cta: "سجّل الدخول لفتح الاستوديو",
        browse_designers: "تصفح المصممين",
        search: "ابحث عن تصاميم الموضة...",
        elite: "النخبة المختارة",
        feed: "البث المباشر",
        desc: "روائع الموضة المرفوعة من قبل مجتمعنا",
        join: "انضم للشبكة",
        fav_title: "مجموعتك الخاصة",
        empty_fav: "المجموعة فارغة",
        daily_limit: "الحد اليومي",
        available: "متاح",
        upload: "رفع تصميم جديد",
        analytics_title: "مبيعاتك",
        analytics_revenue: "إجمالي الإيرادات",
        analytics_sold: "الأصول المباعة",
        analytics_rate: "معدل النجاح",
        analytics_sales_chart: "مسار المبيعات",
        analytics_dist_chart: "توزيع الأصول",
        analytics_activity_chart: "الرفع عبر الوقت",
        cta_title: "جاهز لتغيير<br>أسلوبك؟",
        cta_desc: "تصفّح المجموعة، أو ابدأ تصميمك في الاستوديو",
        get_started: "ابدأ مجاناً الآن",
        try_ai: "صمم قطعتك بنفسك",
        select_color: "اختر اللون",
        quantity: "الكمية",
        palette: "لوحة الألوان",
        load: "حمولة الأصول",
        architecture: "المقاس",
        select_fit: "اختر المقاس المناسب",
        inventory_title: "مجموعتي",
        asset_manifest: "التفاصيل",
        awaiting_auth: "في انتظار الموافقة",
        acquired: "تم البيع",
        finalize_trans: "إتمام البيع",
        terminate_asset: "حذف القطعة",
        no_sizing: "لا يوجد بيان مقاسات",
        default_protocol: "الافتراضي"
    }
};

// --- Cookie Helpers ---
function setCookie(name, value, days) {
    let expires = "";
    if (days) {
        let date = new Date();
        date.setTime(date.getTime() + (days * 24 * 60 * 60 * 1000));
        expires = "; expires=" + date.toUTCString();
    }
    document.cookie = name + "=" + (value || "") + expires + "; path=/";
}

function getCookie(name) {
    let nameEQ = name + "=";
    let ca = document.cookie.split(';');
    for (let i = 0; i < ca.length; i++) {
        let c = ca[i];
        while (c.charAt(0) == ' ') c = c.substring(1, c.length);
        if (c.indexOf(nameEQ) == 0) return c.substring(nameEQ.length, c.length);
    }
    return null;
}

function eraseCookie(name) {
    document.cookie = name + '=; Max-Age=-99999999; path=/';
}

// --- Session helpers ---
// The session is an HttpOnly cookie the browser sends on its own; JavaScript can
// neither read it nor forge it. lumina_session_hint is a one-character flag the
// server sets beside it so a page can tell "probably signed in" from "signed out"
// without a round trip. It carries no identity and the server never trusts it.
function hasSessionHint() {
    return getCookie('lumina_session_hint') === '1';
}

let currentLang = getCookie('lang') || 'en';

// What a garment is called, for display only. The row keeps whatever the designer
// typed; the page shows the Arabic word for it when the visitor reads Arabic.
const GARMENT_WORDS = {
    dress: 'فستان', dresses: 'فساتين', tshirt: 'تيشيرت', tee: 'تيشيرت', shirt: 'قميص',
    blouse: 'بلوزة', skirt: 'جيبة', pants: 'بنطلون', trousers: 'بنطلون', shorts: 'شورت',
    jacket: 'جاكيت', coat: 'معطف', blazer: 'بليزر', hoodie: 'هودي', sweater: 'بلوفر',
    suit: 'بدلة', abaya: 'عباية', kaftan: 'قفطان', galabeya: 'جلابية', jumpsuit: 'جمبسوت'
};

function garmentLabel(value) {
    const raw = String(value == null ? '' : value).trim();
    if (!raw || currentLang !== 'ar') return raw;
    const key = raw.toLowerCase().replace(/[\s_-]+/g, '');
    return GARMENT_WORDS[key] || GARMENT_WORDS[raw.toLowerCase()] || raw;
}
let currentTheme = getCookie('theme') || 'dark';
let showLimit = 9;
let collectionProducts;
let collectionRenderRun = 0;
let currentUser = null;
let currentCart = [];
let currentFavorites = [];

// Initialize App
async function initApp() {
    await loadOrderConfig();

    // Ask the server who is signed in; the cookie is not readable here.
    if (hasSessionHint()) {
        try {
            const response = await fetch(`${API_BASE}/auth/profile`, { credentials: 'include' });
            if (response.ok) {
                currentUser = await response.json();
                
                // Load cart and favorites from DB
                await Promise.all([
                    fetchCart(),
                    fetchFavorites()
                ]);
            } else if (response.status === 401 || response.status === 403) {
                eraseCookie('lumina_session_hint');
            }
        } catch (err) {
            console.error('Init Auth Error:', err);
        }
    }
    updateUI();
    
    // Check for Stripe session status
    const urlParams = new URLSearchParams(window.location.search);
    const status = urlParams.get('status');
    const sessionId = urlParams.get('session_id');

    if (status === 'success') {
        if (sessionId) {
            showToast(currentLang === 'ar' ? 'تمت عملية الشراء وتأكيد الطلب بنجاح!' : 'Order placed.', 'success');
        } else {
            showToast(currentLang === 'ar' ? 'تهانينا! تم تفعيل الاشتراك البريميوم بنجاح' : 'Premium is active.', 'success');
        }
        // Clean URL
        window.history.replaceState({}, document.title, window.location.pathname);
    } else if (status === 'cancel') {
        showToast(currentLang === 'ar' ? 'تم إلغاء عملية الاشتراك' : 'Subscription cancelled.', 'error');
        window.history.replaceState({}, document.title, window.location.pathname);
    }
    
    // Page specific initializations
    if (document.getElementById('designer-products-grid')) {
        initCollectionBrowse();
        renderHomeProducts();
        renderAIProducts();
        renderDesignerSpotlight();
    }
    if (document.getElementById('cart-items-container')) updateCartUI();
    if (window.location.pathname.includes('admin-portal.html')) {
        showAdminTab('overview');
    }

    // Scroll Reveal
    initReveal();

    // Ensure all icons are rendered
    if (window.lucide) lucide.createIcons();
}

// Treat profile and listing media as URLs, never as markup.
function designerMediaUrl(value) {
    if (typeof value !== 'string' || !value.trim()) return '';
    try {
        const url = new URL(value, API_BASE.replace(/\/api\/?$/, '') + '/');
        if (url.protocol === 'https:' || (url.protocol === 'http:' && url.origin === location.origin)) return url.href;
    } catch (err) { /* no image */ }
    return '';
}

async function renderDesignerSpotlight() {
    const grid = document.getElementById('designer-spotlight-grid');
    if (!grid) return;
    try {
        const response = await fetch(`${API_BASE}/designers`);
        if (!response.ok) throw new Error('Designer list unavailable');
        const designers = (await response.json()).filter(d => Number(d.asset_count) > 0 && d.id && d.username);
        if (!designers.length) {
            grid.textContent = 'No designers have published pieces yet.';
            return;
        }
        grid.innerHTML = designers.map(d => {
            const photo = designerMediaUrl(d.photo);
            const count = Number(d.asset_count);
            return `<a href="designer.html?id=${encodeURIComponent(d.id)}" class="glass block p-8 rounded-[2rem] border border-white/5 text-center hover:border-primary-gold/40 transition-colors">
                ${photo ? `<img src="${escapeHtml(photo)}" alt="" class="w-24 h-24 mx-auto mb-6 rounded-2xl object-cover" loading="lazy">` : ''}
                <h3 class="luxury-title text-2xl text-white">${escapeHtml(d.username)}</h3>
                <p class="mt-3 text-sm text-gray-400">${count} ${uiLang() === 'ar' ? arabicPieces(count) : (count === 1 ? 'piece' : 'pieces')}</p>
            </a>`;
        }).join('');
        grid.querySelectorAll('img').forEach(img => img.addEventListener('error', () => img.remove(), { once: true }));
    } catch (err) {
        grid.textContent = 'Could not load designers. Please try again.';
    }
}

// --- Scroll Reveal Logic ---
function initReveal() {
    const reveals = document.querySelectorAll('.reveal');
    if (reveals.length === 0) return;
    
    const observerOptions = {
        threshold: 0.1,
        rootMargin: '0px 0px -50px 0px'
    };

    const observer = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
            if (entry.isIntersecting) {
                entry.target.classList.add('active');
            }
        });
    }, observerOptions);

    reveals.forEach(el => observer.observe(el));
}

async function renderAIProducts() {
    const grid = document.getElementById('ai-products-grid');
    if (!grid) return;

    try {
        const response = await fetch(`${API_BASE}/ai/products`);
        const products = await response.json();
        const favorites = getFavorites();
        const user = currentUser;

        if (products.length === 0) {
            grid.innerHTML = `
                <div class="col-span-full py-12 text-center glass rounded-3xl border-white/5">
                    <p class="text-gray-500 text-[10px] font-black uppercase tracking-widest">Nothing published yet.</p>
                </div>`;
            return;
        }

        grid.innerHTML = products.map(p => {
            const isFav = favorites.includes(String(p.id));
            const contactAction = `href="javascript:void(0)" onclick="openChatWithDesigner('${p.designer_id || ''}', '${p.architect || ''}')"`;
            
            let addToCartAttr = '';
            const isOutOfStock = p.isSold || (p.quantity !== undefined && p.quantity <= 0);

            if (!isOutOfStock && user) {
                const escapedName = p.name.replace(/'/g, "\\'").replace(/"/g, "&quot;");
                const escapedArchitect = p.architect.replace(/'/g, "\\'").replace(/"/g, "&quot;");
                addToCartAttr = `onclick="addToCart('${p.id}', '${escapedName}', '${p.price}', '${p.img}', '${escapedArchitect}')"`;
            } else if (!isOutOfStock) {
                addToCartAttr = `href="javascript:void(0)" onclick="authCheck(event)"`;
            } else {
                addToCartAttr = `disabled style="opacity: 0.5; cursor: not-allowed;"`;
            }
            
            return `
            <div class="product-card glass p-3 md:p-4 rounded-[2rem] md:rounded-[2.5rem] border-white/5 hover:border-primary-cyan/30 transition-all group relative overflow-hidden animate-fade-in">
                ${isOutOfStock ? `<div class="absolute top-4 right-4 z-30 bg-red-500 text-white px-3 py-1 rounded-full text-[8px] font-black uppercase tracking-widest shadow-lg">${currentLang === 'ar' ? 'نفذت الكمية' : 'SOLD OUT'}</div>` : '<div class="absolute top-4 right-4 z-10 bg-primary-cyan/20 backdrop-blur-md text-primary-cyan px-3 py-1 rounded-full text-[8px] font-black uppercase tracking-widest border border-primary-cyan/30">AI GENERATED</div>'}
                <button onclick="toggleFavorite('${p.id}')" class="absolute top-4 left-4 z-20 w-8 h-8 md:w-10 md:h-10 glass rounded-full flex items-center justify-center text-white hover:text-primary-magenta transition-all opacity-0 group-hover:opacity-100 transform translate-y-2 group-hover:translate-y-0 shadow-xl backdrop-blur-md">
                    <i data-lucide="heart" class="w-4 h-4 md:w-5 md:h-5 ${isFav ? 'fill-primary-magenta text-primary-magenta' : ''}"></i>
                </button>

                <a href="product-detail.html?id=${p.id}" class="block">
                    <div class="aspect-square rounded-[1.5rem] md:rounded-[2rem] overflow-hidden mb-4 md:mb-6 relative">
                        <img src="${p.img.startsWith('http') ? p.img : API_BASE.replace('/api', '') + p.img}" loading="lazy" class="image-zoom w-full h-full object-cover">
                    </div>
                    
                    <div class="space-y-1 md:space-y-2 px-1">
                        <div class="flex justify-between items-start gap-2">
                            <h3 class="text-xs md:text-sm ${currentLang === 'ar' ? 'font-black text-white truncate tracking-tighter' : 'font-black text-white truncate uppercase tracking-tighter'}">${p.name}</h3>
                            <span class="text-primary-cyan text-[10px] md:text-xs font-black">${formatPrice(p.price)}</span>
                        </div>
                        <div class="flex items-center gap-2">
                            <div class="w-4 h-4 rounded-full bg-white/5 flex items-center justify-center">
                                <i data-lucide="cpu" class="w-2.5 h-2.5 text-primary-cyan"></i>
                            </div>
                            <p class="text-[8px] md:text-[10px] font-black text-gray-500 uppercase tracking-widest truncate">${p.architect}</p>
                        </div>
                    </div>
                </a>

                <div class="mt-4 md:mt-6 flex gap-2">
                    <a ${contactAction} class="flex-1 glass py-2.5 md:py-3.5 rounded-xl md:rounded-2xl text-[8px] md:text-[10px] font-black uppercase tracking-widest text-center hover:bg-white/10 transition-all border-white/5 flex items-center justify-center">
                        Contact
                    </a>
                    ${p.product_type === 'made_to_measure'
                        ? `<a href="measure.html?product=${p.id}" class="btn-premium flex-1 bg-white text-black py-3.5 rounded-xl md:rounded-2xl text-[8px] md:text-[10px] font-black uppercase tracking-widest hover:bg-primary-cyan transition-all flex items-center justify-center">Check your fit</a>`
                        : `<button ${addToCartAttr} class="btn-premium flex-1 bg-white text-black py-3.5 rounded-xl md:rounded-2xl text-[8px] md:text-[10px] font-black uppercase tracking-widest hover:bg-primary-cyan transition-all">${uiText('Add to cart', 'أضف إلى السلة')}</button>`}
                </div>
            </div>`;
        }).join('');
        if (window.lucide) lucide.createIcons();
    } catch (err) {
        console.error('Render AI Products Error:', err);
    }
}

async function fetchCart() {
    if (!currentUser) return;
    try {
        const response = await fetch(`${API_BASE}/cart/${currentUser.email}`);
        if (response.ok) {
            currentCart = await response.json();
            updateCartBadge();
        }
    } catch (err) {
        console.error('Fetch Cart Error:', err);
    }
}

async function fetchFavorites() {
    if (!currentUser) return;
    try {
        const response = await fetch(`${API_BASE}/favorites/${currentUser.email}`);
        if (response.ok) {
            currentFavorites = await response.json();
            updateFavBadge();
        }
    } catch (err) {
        console.error('Fetch Favorites Error:', err);
    }
}

function updateUI() {
    document.documentElement.lang = currentLang;
    document.documentElement.dir = currentLang === 'ar' ? 'rtl' : 'ltr';
    document.body.classList.remove('dark', 'light', 'rtl', 'ltr');
    document.body.classList.add(currentTheme, currentLang === 'ar' ? 'rtl' : 'ltr');
    
    const t = translations[currentLang];
    document.querySelectorAll('[data-i18n]').forEach(element => {
        const key = element.getAttribute('data-i18n');
        if (t[key]) {
            if (key.includes('title')) {
                element.innerHTML = t[key];
            } else {
                element.textContent = t[key];
            }
        }
    });

    const searchInput = document.getElementById('main-search');
    if (searchInput) {
        searchInput.placeholder = t.search;

    }

    const langText = document.getElementById('lang-text');
    if (langText) langText.textContent = currentLang.toUpperCase();

    const themeIcon = document.getElementById('theme-icon');
    if (themeIcon) {
        if (currentTheme === 'dark') {
            themeIcon.setAttribute('data-lucide', 'sun');
            themeIcon.classList.add('text-primary-gold');
            themeIcon.classList.remove('text-gray-400');
        } else {
            themeIcon.setAttribute('data-lucide', 'moon');
            themeIcon.classList.add('text-gray-400');
            themeIcon.classList.remove('text-primary-gold');
        }
    }
    
    if (window.lucide) lucide.createIcons();
    updateUserArea();
    updateFavBadge();
    updateCartBadge();
}

// A page is told about a language change by exactly one event per change. Two
// switches and two layers can otherwise announce the same change twice, which draws
// the page twice and repeats every fetch behind it.
var langAnnounced = false;
document.addEventListener('lumina:lang', function () { langAnnounced = true; });

function toggleLang() {
    const next = currentLang === 'en' ? 'ar' : 'en';
    setCookie('lang', next, 365);
    currentLang = next;
    updateUI();
    // The rest of the page's Arabic lives in assets/js/i18n.js, which translates every
    // string this dictionary does not cover. Both controls have to flip both layers:
    // this button used to flip only this file's dictionary and then ask the layer to
    // apply its own, unchanged language on top, so the two layers ended up disagreeing.
    if (window.LuminaI18n && typeof window.LuminaI18n.setLang === 'function') {
        const before = window.LuminaI18n.getLang();
        langAnnounced = false;
        window.LuminaI18n.setLang(next);
        // setLang announces a change itself, so nothing is dispatched here when it did.
        // It does not when the layer was already on this language, which is the case
        // when the layer called this button; then the page is told here, once.
        if (before === next) {
            setTimeout(function () {
                if (langAnnounced) return;
                langAnnounced = true;
                document.dispatchEvent(new CustomEvent('lumina:lang', { detail: { lang: next } }));
            }, 0);
        }
    } else if (window.LuminaI18n) {
        window.LuminaI18n.apply();
    }
}

function toggleTheme() {
    const newTheme = document.body.classList.contains('light') ? 'dark' : 'light';
    
    document.body.className = newTheme;
    currentTheme = newTheme;
    setCookie('theme', newTheme, 30);
    updateThemeUI(newTheme);
    updateUI(); // Sync with other UI elements
    
    showToast(currentLang === 'ar' ? `تم تفعيل الوضع ${newTheme === 'dark' ? 'الليلي' : 'النهاري'}` : `${newTheme.charAt(0).toUpperCase() + newTheme.slice(1)} Mode Activated`);
}

// --- Auth & User Management ---
// Update updateUserArea to original compact layout
function updateUserArea() {
    const user = currentUser;
    const navUserArea = document.getElementById('nav-user-area');
    if (!navUserArea) return;

    // Admin Portal Link Injection (Main Nav)
    const desktopMenu = document.querySelector('.hidden.xl\\:flex.items-center.space-x-8');
    if (desktopMenu && user && user.role === 'admin' && !document.getElementById('nav-admin-link')) {
        const adminLink = document.createElement('a');
        adminLink.id = 'nav-admin-link';
        adminLink.href = 'admin-portal.html';
        adminLink.className = 'font-bold text-[10px] uppercase tracking-[0.2em] text-primary-gold hover:text-white transition-colors flex items-center gap-2 group';
        adminLink.innerHTML = `<i data-lucide="shield-check" class="w-3.5 h-3.5 group-hover:rotate-12 transition-transform"></i> ${currentLang === 'ar' ? 'لوحة الإدارة' : 'Admin OS'}`;
        desktopMenu.appendChild(adminLink);
        if (window.lucide) lucide.createIcons();
    }

    if (user) {
        const username = user.username || user.name || 'User';
        const photoUrl = user.photo ? (user.photo.startsWith('http') ? user.photo : `${API_BASE.replace('/api', '')}${user.photo}?t=${Date.now()}`) : 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&q=80&w=100';
        const dashboardLink = user.role === 'designer' ? 'designer-portal.html' : 'customer-dashboard.html';

        navUserArea.innerHTML = `
            <a href="${dashboardLink}" class="flex items-center gap-2 md:gap-3 glass px-3 py-1.5 md:px-4 md:py-2 rounded-full border-white/10 hover:border-primary-cyan transition-all">
                <div class="w-7 h-7 md:w-8 md:h-8 rounded-full bg-gradient-to-br from-primary-cyan to-primary-magenta p-px overflow-hidden">
                    <img src="${photoUrl}" class="w-full h-full rounded-full object-cover border-2 border-dark-bg" onerror="this.src='https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&q=80&w=100'">
                </div>
                <span class="text-[9px] md:text-[10px] font-black uppercase tracking-widest text-white hidden sm:block">${username}</span>
            </a>
        `;
    } else {
        navUserArea.innerHTML = `
            <a href="${window.LuminaReturn?.loginLink() || 'login.html'}" class="bg-primary-cyan text-black px-4 md:px-8 py-2.5 md:py-4 rounded-xl md:rounded-2xl font-black text-[9px] md:text-[10px] uppercase tracking-widest hover:scale-105 active:scale-95 transition-all shadow-lg shadow-primary-cyan/20" data-i18n="nav_login">${(translations[currentLang] && translations[currentLang].nav_login) || 'Join'}</a>
        `;
    }

    // Remove mobile menu if exists
    const menu = document.getElementById('mobile-menu');
    if (menu) menu.remove();
}

function toggleMobileMenu() {
    // Replaced by standard nav
}

async function fetchLatestUser() {
    const user = currentUser;
    if (!user || !user.id) return null;

    try {
        const response = await fetch(`${API_BASE}/auth/profile`, { credentials: 'include' });
        if (response.ok) {
            const latest = await response.json();
            currentUser = { ...user, ...latest };
            return currentUser;
        }
    } catch (err) {
        console.error('Fetch Latest User Error:', err);
    }
    return user;
}

function logout() {
    // The server clears the HttpOnly session cookie; JavaScript cannot.
    fetch(`${API_BASE}/auth/logout`, { method: 'POST', credentials: 'include' }).catch(() => {});
    eraseCookie('lumina_session_hint');
    currentUser = null;
    currentCart = [];
    currentFavorites = [];
    window.location.href = 'index.html';
}

// Contacting a designer goes through the server, which holds the number. No
// phone number is in the page or in any public response.
async function contactDesigner(designerId) {
    if (!currentUser) {
        showToast(currentLang === 'ar' ? 'سجّل الدخول للتواصل مع المصمم' : 'Sign in to contact the designer', 'error');
        goToSignIn();
        return;
    }
    if (!designerId) {
        showToast(currentLang === 'ar' ? 'هذا المصمم غير متاح للتواصل حالياً' : 'This designer cannot be reached right now.', 'error');
        return;
    }
    try {
        const response = await fetch(`${API_BASE}/designers/${designerId}/contact`, {
            method: 'POST',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json' }
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok || !data.whatsapp_url) {
            if (response.status === 401) {
                showToast(currentLang === 'ar' ? 'سجّل الدخول للتواصل مع المصمم' : 'Sign in to contact the designer', 'error');
                goToSignIn();
                return;
            }
            showToast(serverMessage(data) || 'This designer cannot be reached right now.', 'error');
            return;
        }
        const message = `*LUMINA INQUIRY*\n\nHello *${data.username || 'Designer'}*,\n\nI am interested in one of your designs on LUMINA and would like to ask about it.`;
        window.open(`${data.whatsapp_url}&text=${encodeURIComponent(message)}`, '_blank');
    } catch (err) {
        console.error('Designer Contact Error:', err);
        showToast('This designer cannot be reached right now.', 'error');
    }
}

function authCheck(event, targetUrl) {
    const user = currentUser;
    if (!user) {
        if (event) {
            event.preventDefault();
            event.stopPropagation();
        }
        showToast(currentLang === 'ar' ? 'يجب أن تكون مسجلاً أولاً للقيام بهذا الإجراء' : 'You must be registered first for this action', 'error');
        goToSignIn();
        return false;
    }
    if (targetUrl) {
        if (targetUrl.startsWith('#')) {
            const el = document.querySelector(targetUrl);
            if (el) el.scrollIntoView({ behavior: 'smooth' });
        } else {
            window.location.href = targetUrl;
        }
    }
    return true;
}

// --- Profile Management ---
// A photo chosen in the profile form, held until Save. The camera button over the
// avatar is a shortcut; this is the control that always works, on desktop and on a
// phone, and it is what the completeness check points at.
let pendingProfilePhoto = null;

function setPendingProfilePhoto(file) {
    const status = document.getElementById('photo-status');
    if (!file) return;
    if (!/^image\//.test(file.type)) {
        if (status) status.textContent = 'That file is not an image';
        return;
    }
    if (file.size > 5 * 1024 * 1024) {
        if (status) status.textContent = 'That image is larger than 5 MB';
        return;
    }
    pendingProfilePhoto = file;
    if (status) status.textContent = 'Ready to save: ' + file.name;
    const url = URL.createObjectURL(file);
    document.querySelectorAll('.user-photo').forEach(img => { img.src = url; });
}

function handleProfilePhotoInput(input) {
    if (input && input.files && input.files[0]) setPendingProfilePhoto(input.files[0]);
}

function handleProfilePhotoDragOver(event) {
    event.preventDefault();
    const zone = document.getElementById('photo-dropzone');
    if (zone) zone.classList.add('border-primary-cyan');
}

function handleProfilePhotoDragLeave() {
    const zone = document.getElementById('photo-dropzone');
    if (zone) zone.classList.remove('border-primary-cyan');
}

function handleProfilePhotoDrop(event) {
    event.preventDefault();
    const zone = document.getElementById('photo-dropzone');
    if (zone) zone.classList.remove('border-primary-cyan');
    const files = event.dataTransfer && event.dataTransfer.files;
    if (files && files[0]) setPendingProfilePhoto(files[0]);
}

async function triggerPhotoUpload() {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.onchange = async (e) => {
        const file = e.target.files[0];
        if (file) {
            const user = currentUser;
            if (!user) return;

            const formData = new FormData();
            formData.append('id', user.id);
            formData.append('photo', file); // This matches backend's upload.single('photo')
            formData.append('username', user.username || user.name);
            formData.append('email', user.email);

            try {
                const response = await fetch(`${API_BASE}/auth/profile`, {
                    method: 'PATCH',
                    body: formData
                });
                if (response.ok) {
                    currentUser = await response.json();
                    location.reload();
                }
            } catch (err) {
                console.error('Photo Upload Error:', err);
            }
        }
    };
    input.click();
}

async function commitChanges() {
    const user = currentUser;
    if (!user) return;

    const name = document.getElementById('input-name').value.trim();
    const phone = document.getElementById('input-phone').value.trim();
    const address = document.getElementById('input-address').value.trim();
    const bio = document.getElementById('input-bio').value.trim();
    const photoInput = document.getElementById('upload-photo-input');
    // Either the file picked in the profile form or one dropped onto it, so a drag
    // and drop saves the same way a file picker does.
    const photoFile = (photoInput && photoInput.files && photoInput.files[0]) || pendingProfilePhoto;

    // Mandatory fields check
    if (!name || !phone || !address || !bio) {
        showToast(currentLang === 'ar' ? 'يرجى ملء جميع الحقول الإلزامية' : 'Please fill all mandatory fields', 'error');
        return;
    }

    const formData = new FormData();
    formData.append('id', user.id);
    formData.append('username', name);
    formData.append('phone', phone);
    formData.append('address', address);
    formData.append('bio', bio);
    if (photoFile) {
        formData.append('photo', photoFile);
    }

    try {
        const response = await fetch(`${API_BASE}/auth/profile/update`, {
            method: 'POST',
            body: formData
        });

        if (response.ok) {
            const data = await response.json();
            currentUser = data.user;
            pendingProfilePhoto = null;
            showToast(currentLang === 'ar' ? 'تم تحديث البيانات بنجاح' : 'Identity Updated Successfully');
            setTimeout(() => location.reload(), 1500);
        } else {
            const errorData = await response.json();
            const errorMsg = serverMessage(errorData) || (currentLang === 'ar' ? 'فشل تحديث البيانات' : 'Could not save your changes');
            showToast(errorMsg, 'error');
        }
    } catch (err) {
        console.error('Update Error:', err);
        showToast(currentLang === 'ar' ? 'حدث خطأ في النظام' : 'System Error', 'error');
    }
}

// --- Product Logic ---
async function fetchProducts() {
    try {
        const response = await fetch(`${API_BASE}/products`);
        return await response.json();
    } catch (err) {
        console.error('Fetch Products Error:', err);
        return [];
    }
}

async function deleteProduct(id) {
    if(!confirm(currentLang === 'ar' ? 'هل أنت متأكد من حذف هذا المنتج؟' : 'Are you sure you want to delete this product?')) return;
    if (!currentUser) return;
    try {
        const response = await fetch(`${API_BASE}/products/${id}?email=${currentUser.email}`, { method: 'DELETE' });
        if (response.ok) {
            showToast(currentLang === 'ar' ? 'تم حذف المنتج بنجاح' : 'Product deleted successfully');
            location.reload();
        } else {
            const error = await response.json();
            showToast(serverMessage(error) || (currentLang === 'ar' ? 'فشل الحذف' : 'Delete failed'), 'error');
        }
    } catch (err) {
        console.error('Delete Error:', err);
    }
}

async function markAsSold(id) {
    if(!confirm(currentLang === 'ar' ? 'هل أنت متأكد من تمييز هذا المنتج كمباع؟' : 'Are you sure you want to mark this item as sold?')) return;
    try {
        const response = await fetch(`${API_BASE}/products/${id}/sell`, { method: 'PATCH' });
        if (response.ok) location.reload();
    } catch (err) {
        console.error('Sold Error:', err);
    }
}

// --- Favorites System ---
function getFavorites() {
    return currentFavorites || [];
}

function updateFavBadge() {
    const favorites = getFavorites();
    const badge = document.getElementById('fav-badge');
    if (badge) {
        badge.textContent = favorites.length;
        if (favorites.length > 0) {
            badge.classList.remove('hidden');
        } else {
            badge.classList.add('hidden');
        }
    }
}

async function toggleFavorite(prodId) {
    if (!currentUser) {
        showToast(currentLang === 'ar' ? 'يجب أن تكون مسجلاً أولاً للقيام بهذا الإجراء' : 'You must be registered first for this action', 'error');
        goToSignIn();
        return;
    }

    try {
        const response = await fetch(`${API_BASE}/favorites/toggle`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ user_email: currentUser.email, product_id: prodId })
        });
        
        if (response.ok) {
            currentFavorites = await response.json();
            updateFavBadge();
            
            const isFav = currentFavorites.includes(String(prodId));
            showToast(isFav 
                ? (currentLang === 'ar' ? 'تمت الإضافة للمفضلات' : 'Added to favorites')
                : (currentLang === 'ar' ? 'تمت الإزالة من المفضلات' : 'Removed from favorites')
            );
            
            // Update UI heart icon
            const heartIcon = document.querySelector(`button[onclick="toggleFavorite('${prodId}')"] i`);
            if (heartIcon) {
                if (isFav) {
                    heartIcon.classList.add('fill-primary-magenta', 'text-primary-magenta');
                    heartIcon.classList.remove('text-white');
                } else {
                    heartIcon.classList.remove('fill-primary-magenta', 'text-primary-magenta');
                    heartIcon.classList.add('text-white');
                }
            }
            
            // If modal is open, refresh list
            const favModal = document.getElementById('favorites-modal');
            if (favModal && !favModal.classList.contains('hidden')) {
                renderFavoritesList();
            }
        }
    } catch (err) {
        console.error('Toggle Favorite Error:', err);
    }
}

// --- Premium Subscription ---
function showUpgradeModal() {
    // Inject a dynamic payment modal if not exists
    let modal = document.getElementById('premium-modal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'premium-modal';
        modal.className = 'fixed inset-0 z-[600] flex items-center justify-center p-4 hidden';
        modal.innerHTML = `
            <div class="absolute inset-0 bg-black/80 backdrop-blur-xl" onclick="hideUpgradeModal()"></div>
            <div class="relative w-full max-w-md glass p-8 md:p-12 rounded-[3rem] border border-primary-gold/30 shadow-[0_0_100px_rgba(91, 70, 54, 0.12 )] animate-scale-in text-center space-y-8">
                <div class="w-20 h-20 bg-primary-gold text-black rounded-3xl flex items-center justify-center mx-auto shadow-[0_0_50px_rgba(91, 70, 54, 0.12 )]">
                    <i data-lucide="crown" class="w-10 h-10"></i>
                </div>
                <div class="space-y-2">
                    <h2 class="text-3xl font-black uppercase tracking-tighter">Ascend to <span class="text-primary-gold text-4xl">Premium</span></h2>
                    <p class="text-[10px] text-gray-400 font-bold uppercase tracking-[0.3em]">Designer</p>
                </div>
                <ul class="text-left space-y-4 max-w-xs mx-auto">
                    <li class="flex items-center gap-3 text-[10px] font-black uppercase tracking-widest text-white/80">
                        <i data-lucide="check-circle" class="w-4 h-4 text-primary-gold"></i>
                        Unlimited uploads
                    </li>
                    <li class="flex items-center gap-3 text-[10px] font-black uppercase tracking-widest text-white/80">
                        <i data-lucide="check-circle" class="w-4 h-4 text-primary-gold"></i>
                        Priority Grid Placement
                    </li>
                    <li class="flex items-center gap-3 text-[10px] font-black uppercase tracking-widest text-white/80">
                        <i data-lucide="check-circle" class="w-4 h-4 text-primary-gold"></i>
                        Advanced Data Analytics
                    </li>
                </ul>
                <div class="py-4 px-6 bg-white/5 rounded-2xl border border-white/5 flex justify-between items-center">
                    <span class="text-[10px] font-black text-gray-500 uppercase">Subscription Fee</span>
                    <span class="text-xl font-black text-primary-gold">$49.99<span class="text-[10px] text-gray-600 ml-1">/mo</span></span>
                </div>
                <button id="confirm-premium-btn" onclick="processPremiumPayment()" class="w-full bg-primary-gold text-black py-5 rounded-2xl font-black text-[11px] uppercase tracking-[0.3em] hover:scale-105 active:scale-95 transition-all shadow-xl shadow-primary-gold/20">
                    Initialize Payment
                </button>
                <p class="text-[8px] text-gray-600 font-bold uppercase tracking-widest">Secure connection</p>
            </div>
        `;
        document.body.appendChild(modal);
        if (window.lucide) lucide.createIcons();
    }
    modal.classList.remove('hidden');
}

function hideUpgradeModal() {
    const modal = document.getElementById('premium-modal');
    if (modal) modal.classList.add('hidden');
}

async function processPremiumPayment() {
    // The upgrade button used to show a "coming very soon" toast and stop. It now
    // asks the server to open a card checkout, which answers 503 with a plain
    // message while no provider is configured, and redirects to the provider the
    // moment one is.
    if (!currentUser) {
        showToast(currentLang === 'ar' ? 'يرجى تسجيل الدخول أولاً' : 'Please Sign In First', 'error');
        goToSignIn();
        return;
    }
    try {
        const response = await fetch(`${API_BASE}/stripe/create-checkout-session`, {
            method: 'POST',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json' }
        });
        const data = await response.json().catch(() => ({}));
        if (response.ok && data.url) {
            window.location.href = data.url;
            return;
        }
        showToast(serverMessage(data) || 'Card payments are not available yet.', 'error');
    } catch (err) {
        console.error('Premium Payment Error:', err);
        showToast('Card payments are not available yet.', 'error');
    }
}

// --- Toast System ---
// Prices are in Egyptian pounds. One formatter so the storefront, the studio and the
// dashboards all print the same thing: "EGP 1,500" with thousands separators.
// The language the page is in right now, asked of the layer that owns it. Reading it at
// render time rather than at load time matters: the cart can be drawn, then the visitor
// switches language, then it is drawn again.
function uiLang() {
    if (window.LuminaI18n && typeof window.LuminaI18n.getLang === 'function') return window.LuminaI18n.getLang();
    return typeof currentLang === 'string' ? currentLang : 'en';
}

// Arabic counts in three bands, not two: one thing, two things, a few, and then the
// singular again from eleven up. "1 قطع" and "2 قطعة" are what a two-form rule produces,
// and both read as a machine's Arabic.
function arabicPieces(count) {
    const n = Number(count) || 0;
    if (n === 1) return 'قطعة';
    if (n === 2) return 'قطعتان';
    if (n >= 3 && n <= 10) return 'قطع';
    return 'قطعة';
}

function uiText(english, arabic) {
    return uiLang() === 'ar' ? arabic : english;
}

// Colour names are data, not interface: a piece stores "Black", and an Arabic page that
// prints "اللون: Black" has translated the label and left the value in English. These are
// the ordinary Egyptian words for the colours the catalogue uses. A colour that is not
// here is printed as stored, because a wrong translation is worse than an untranslated
// one.
const COLOURS_IN_ARABIC = {
    black: 'الأسود', white: 'الأبيض', brown: 'البني', browm: 'البني', beige: 'البيج',
    grey: 'الرمادي', gray: 'الرمادي', blue: 'الأزرق', navy: 'الكحلي', red: 'الأحمر',
    maroon: 'النبيتي', green: 'الأخضر', olive: 'الزيتي', yellow: 'الأصفر',
    orange: 'البرتقالي', pink: 'الوردي', purple: 'البنفسجي', gold: 'الذهبي',
    silver: 'الفضي', cream: 'الكريمي', ivory: 'العاجي', teal: 'الأزرق المخضر'
};

// The order's own state, which is not the same thing as the production stage under it.
const ORDER_STATUS_WORDS = {
    pending: ['Waiting for payment', 'بانتظار الدفع'],
    confirmed: ['Confirmed', 'مؤكد'],
    processing: ['Being prepared', 'قيد التجهيز'],
    in_production: ['In production', 'تحت التنفيذ'],
    shipped: ['Shipped', 'تم الشحن'],
    delivered: ['Delivered', 'تم التسليم'],
    cancelled: ['Cancelled', 'ملغي'],
    refunded: ['Refunded', 'تم رد المبلغ']
};
function orderStatusLabel(status) {
    const pair = ORDER_STATUS_WORDS[String(status || '').toLowerCase()];
    if (!pair) return String(status || '').toUpperCase();
    return currentLang === 'ar' ? pair[1] : pair[0];
}

function colourName(value) {
    if (!value) return value;
    if (uiLang() !== 'ar') return value;
    const key = String(value).trim().toLowerCase();
    return COLOURS_IN_ARABIC[key] || value;
}

function formatPrice(value) {
    // A value that already carries thousands separators ("1,500") is not a number,
    // and Number() turned it into NaN, which is what the designer's own collection
    // printed next to every piece. Strip them before parsing.
    const n = Number(String(value === undefined || value === null ? 0 : value).replace(/,/g, '')) || 0;
    // Digits stay Latin and the pound is written the way an Egyptian price tag writes it.
    // "EGP 1,500" on an Arabic page reads as a foreign shop with a translated menu.
    const amount = n.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
    return uiLang() === 'ar' ? amount + ' ج.م' : 'EGP ' + amount;
}

function showToast(message, type = 'success') {
    let toastContainer = document.getElementById('toast-container');
    if (!toastContainer) {
        toastContainer = document.createElement('div');
        toastContainer.id = 'toast-container';
        toastContainer.className = 'fixed bottom-8 left-1/2 -translate-x-1/2 z-[500] flex flex-col gap-3 items-center pointer-events-none';
        document.body.appendChild(toastContainer);
    }

    const toast = document.createElement('div');
    // The container shrink-wraps its child, so a long sentence in Arabic came out as a
    // column seven words tall. Give the toast a readable measure instead.
    toast.style.width = 'min(calc(100vw - 3rem), 26rem)';
    toast.className = `glass px-8 py-4 rounded-[2rem] border ${type === 'error' ? 'border-red-500/40' : 'border-primary-cyan/40'} flex items-center gap-4 animate-slide-up shadow-[0_20px_50px_rgba(0,0,0,0.5)] backdrop-blur-2xl pointer-events-auto group/toast`;
    
    const icon = type === 'error' ? 'alert-circle' : 'check-circle';
    const iconColor = type === 'error' ? 'text-red-500' : 'text-primary-cyan';

    // A toast is where a customer meets a failure, so its own chrome has to be in their
    // language too. Arabic also loses the tracking and uppercase treatment, which turns
    // 10px Arabic into a smear.
    const arabic = currentLang === 'ar';
    const toastHead = arabic
        ? (type === 'error' ? 'لم يكتمل' : 'رسالة')
        : (type === 'error' ? 'That did not work' : 'Message');
    const headClass = arabic
        ? 'text-[10px] font-black text-gray-500'
        : 'text-[8px] font-black uppercase tracking-[0.3em] text-gray-500';
    const bodyClass = arabic
        ? 'text-[14px] font-bold leading-relaxed text-white'
        : 'text-[10px] font-black uppercase tracking-widest text-white';

    toast.innerHTML = `
        <div class="w-10 h-10 rounded-xl bg-white/5 flex items-center justify-center group-hover/toast:scale-110 transition-transform">
            <i data-lucide="${icon}" class="w-5 h-5 ${iconColor}"></i>
        </div>
        <div class="flex flex-col">
            <span class="${headClass}">${toastHead}</span>
            <span class="${bodyClass}">${message}</span>
        </div>
    `;

    toastContainer.appendChild(toast);
    if (window.lucide) lucide.createIcons();

    setTimeout(() => {
        toast.style.transform = 'translateY(20px) scale(0.95)';
        toast.style.opacity = '0';
        setTimeout(() => toast.remove(), 600);
    }, 4000);
}

    // --- Scroll Reveal Logic ---
    function reveal() {
        const reveals = document.querySelectorAll(".reveal");
        for (let i = 0; i < reveals.length; i++) {
            const windowHeight = window.innerHeight;
            const elementTop = reveals[i].getBoundingClientRect().top;
            const elementVisible = 150;
            if (elementTop < windowHeight - elementVisible) {
                reveals[i].classList.add("active");
            }
        }
    }

    window.addEventListener("scroll", reveal);

    function updateThemeUI(theme) {
        const themeIcons = document.querySelectorAll('.theme-icon');
        themeIcons.forEach(icon => {
            if (theme === 'light') {
                icon.setAttribute('data-lucide', 'moon');
            } else {
                icon.setAttribute('data-lucide', 'sun');
            }
        });
        if (window.lucide) lucide.createIcons();
    }

    // Initial call
    document.addEventListener('DOMContentLoaded', () => {
        // Initialize Theme
        const savedTheme = getCookie('theme') || 'dark';
        document.body.className = savedTheme;
        updateThemeUI(savedTheme);
        
        setTimeout(reveal, 500);
    });

async function openFavoritesModal() {
    if (!currentUser) {
        showToast(currentLang === 'ar' ? 'يجب أن تكون مسجلاً أولاً لرؤية المفضلات' : 'You must be registered first to view favorites', 'error');
        goToSignIn();
        return;
    }
    const modal = document.getElementById('favorites-modal');
    if (modal) {
        modal.classList.remove('hidden');
        renderFavoritesList();
    }
}

function closeFavoritesModal() {
    const modal = document.getElementById('favorites-modal');
    if (modal) modal.classList.add('hidden');
}

async function renderFavoritesList() {
    const container = document.getElementById('fav-list-container');
    if (!container) return;

    const favorites = getFavorites();
    if (favorites.length === 0) {
        container.innerHTML = `<p class="text-center text-gray-500 text-[10px] font-black uppercase tracking-widest py-10">${translations[currentLang].empty_fav}</p>`;
        return;
    }

    const allProducts = await fetchProducts();
    const myFavs = allProducts.filter(p => favorites.includes(String(p.id)));

    container.innerHTML = myFavs.map(p => `
        <div class="flex items-center gap-4 p-4 glass rounded-2xl border border-white/5 group hover:border-primary-magenta/30 transition-all">
            <div class="w-16 h-16 rounded-xl overflow-hidden shrink-0">
                <img src="${p.img.startsWith('http') ? p.img : API_BASE.replace('/api', '') + p.img}" class="w-full h-full object-cover">
            </div>
            <div class="flex-1 min-w-0">
                <h4 class="text-xs ${currentLang === 'ar' ? 'font-black text-white truncate tracking-tighter' : 'font-black text-white truncate uppercase tracking-tighter'}">${p.name}</h4>
                <p class="text-[8px] font-black text-primary-cyan uppercase tracking-widest">${p.architect}</p>
                <p class="text-[10px] font-black text-white/50">${formatPrice(p.price)}</p>
            </div>
            <div class="flex items-center gap-2">
                <a href="javascript:void(0)" onclick="openChatWithDesigner('${p.designer_id || ''}', '${p.architect || ''}')" class="w-8 h-8 flex items-center justify-center bg-[#25D366]/10 text-[#25D366] rounded-lg hover:bg-[#25D366] hover:text-white transition-all">
                    <i data-lucide="phone" class="w-4 h-4"></i>
                </a>
                <button onclick="toggleFavorite('${p.id}')" class="w-8 h-8 flex items-center justify-center text-primary-magenta hover:scale-110 transition-transform">
                    <i data-lucide="trash-2" class="w-4 h-4"></i>
                </button>
            </div>
        </div>
    `).join('');
    if (window.lucide) lucide.createIcons();
}

// --- UI Rendering Helpers ---
function initCollectionBrowse() {
    const form = document.getElementById('collection-browse');
    const fields = [document.getElementById('main-search'), document.getElementById('collection-search')].filter(Boolean);
    if (!form || form.dataset.bound) return;
    form.dataset.bound = 'true';
    fields.forEach(field => field.addEventListener('input', () => {
        fields.forEach(other => { if (other !== field) other.value = field.value; });
        showLimit = 9;
        renderHomeProducts();
    }));
    document.getElementById('collection-fit').addEventListener('change', () => { showLimit = 9; renderHomeProducts(); });
    form.addEventListener('submit', e => { e.preventDefault(); renderHomeProducts(); });
    form.addEventListener('reset', () => {
        fields.forEach(field => { field.value = ''; });
        showLimit = 9;
        setTimeout(renderHomeProducts, 0);
    });
}

async function renderHomeProducts() {
    const grid = document.getElementById('designer-products-grid');
    if (!grid) return;
    const run = ++collectionRenderRun;
    const query = (document.getElementById('collection-search')?.value || '').trim().toLowerCase();
    const fit = document.getElementById('collection-fit')?.value || '';
    const results = document.getElementById('collection-results');
    let products;
    try {
        collectionProducts ||= fetch(`${API_BASE}/products`).then(async r => {
            const rows = r.ok ? await r.json() : null;
            if (!Array.isArray(rows)) throw new Error('Catalog unavailable');
            return rows;
        });
        products = await collectionProducts;
    } catch (err) {
        collectionProducts = null;
        if (run === collectionRenderRun && results) results.textContent = 'Could not load pieces. Try again.';
        return;
    }
    if (run !== collectionRenderRun) return;
    const favorites = getFavorites();
    const user = currentUser;
    const filteredProducts = products.filter(p => !p.isAI &&
        (!fit || (p.product_type || 'stock') === fit) &&
        (!query || [p.name, p.architect, p.location].some(value => String(value || '').toLowerCase().includes(query))));
    if (results) results.textContent = uiLang() === 'ar'
        ? `${filteredProducts.length} ${arabicPieces(filteredProducts.length)}`
        : (filteredProducts.length === 1 ? '1 piece' : `${filteredProducts.length} pieces`);

    if (filteredProducts.length === 0) {
        if (query || fit) {
            grid.innerHTML = `
                <div class="col-span-full py-20 text-center space-y-6 animate-fade-in">
                    <div class="w-20 h-20 bg-white/5 rounded-full flex items-center justify-center mx-auto text-gray-600 border border-white/5">
                        <i data-lucide="search-x" class="w-10 h-10"></i>
                    </div>
                    <div class="space-y-2">
                        <p class="text-white text-lg font-black uppercase tracking-tighter">No results found</p>
                        <p class="text-gray-500 text-[10px] font-black uppercase tracking-widest">Try another search or clear the filters.</p>
                    </div>
                </div>`;
        } else {
            grid.innerHTML = '<div class="col-span-full py-20 text-center space-y-4"><div class="w-16 h-16 bg-white/5 rounded-full flex items-center justify-center mx-auto text-gray-600"><i data-lucide="layout-grid" class="w-8 h-8"></i></div><p class="text-gray-500 text-xs font-black uppercase tracking-widest">No designs here yet...</p></div>';
        }
        
        const showMoreBtn = document.getElementById('show-more-container');
        if (showMoreBtn) showMoreBtn.classList.add('hidden');
        if (window.lucide) lucide.createIcons();
        return;
    }

    const displayedProducts = filteredProducts.slice(0, showLimit);
    const showMoreBtn = document.getElementById('show-more-container');
    
    if (showMoreBtn) showMoreBtn.classList.toggle('hidden', filteredProducts.length <= showLimit);

    grid.innerHTML = displayedProducts.map(p => {
        const isFav = favorites.includes(String(p.id));
        const contactAction = `href="javascript:void(0)" onclick="openChatWithDesigner('${p.designer_id || ''}', '${p.architect || ''}')"`;
        
        let addToCartAttr = '';
        const isOutOfStock = p.isSold || (p.quantity !== undefined && p.quantity <= 0);
        
        if (!isOutOfStock && user) {
            const escapedName = p.name.replace(/'/g, "\\'").replace(/"/g, "&quot;");
            const escapedArchitect = p.architect.replace(/'/g, "\\'").replace(/"/g, "&quot;");
            addToCartAttr = `onclick="addToCart('${p.id}', '${escapedName}', '${p.price}', '${p.img}', '${escapedArchitect}')"`;
        } else if (!isOutOfStock) {
            addToCartAttr = `href="javascript:void(0)" onclick="authCheck(event)"`;
        } else {
            addToCartAttr = `disabled style="opacity: 0.5; cursor: not-allowed;"`;
        }
        
        return `
        <div class="product-card glass p-3 md:p-4 rounded-[2rem] md:rounded-[2.5rem] border-white/5 hover:border-primary-cyan/30 transition-all group relative overflow-hidden animate-fade-in">
            ${isOutOfStock ? `<div class="absolute top-4 right-4 md:top-6 md:right-6 z-10 bg-red-500 text-white px-3 py-1 rounded-full text-[8px] md:text-[10px] font-black uppercase tracking-widest shadow-lg">${currentLang === 'ar' ? 'نفذت الكمية' : 'SOLD OUT'}</div>` : ''}
            
            <button onclick="toggleFavorite('${p.id}')" class="absolute top-4 left-4 md:top-6 md:left-6 z-20 w-8 h-8 md:w-10 md:h-10 glass rounded-full flex items-center justify-center text-white hover:text-primary-magenta transition-all opacity-0 group-hover:opacity-100 transform translate-y-2 group-hover:translate-y-0 shadow-xl backdrop-blur-md">
                <i data-lucide="heart" class="w-4 h-4 md:w-5 md:h-5 ${isFav ? 'fill-primary-magenta text-primary-magenta' : ''}"></i>
            </button>

            <a href="product-detail.html?id=${p.id}" class="block">
                <div class="aspect-square rounded-[1.5rem] md:rounded-[2rem] overflow-hidden mb-4 md:mb-6 relative">
                    <img src="${p.img.startsWith('http') ? p.img : API_BASE.replace('/api', '') + p.img}" loading="lazy" class="image-zoom w-full h-full object-cover">
                    <div class="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex items-end p-4 md:p-6">
                        <p class="text-[9px] md:text-[11px] text-white/90 font-bold uppercase tracking-widest line-clamp-2">${(currentLang === 'ar' && p.description_ar) ? p.description_ar : (p.description || (currentLang === 'ar' ? 'لا يوجد وصف لهذه القطعة.' : 'No description available'))}</p>
                    </div>
                </div>
                
                <div class="space-y-1 md:space-y-2 px-1">
                    <div class="flex justify-between items-start gap-2">
                        <h3 class="text-xs md:text-sm ${currentLang === 'ar' ? 'font-black text-white truncate tracking-tighter' : 'font-black text-white truncate uppercase tracking-tighter'}">${p.name}</h3>
                        <span class="text-primary-cyan text-[10px] md:text-xs font-black">${formatPrice(p.price)}</span>
                    </div>
                    <p class="md:hidden text-[9px] font-bold text-gray-400 leading-snug line-clamp-2">${(currentLang === 'ar' && p.description_ar) ? p.description_ar : (p.description || (currentLang === 'ar' ? 'لا يوجد وصف لهذه القطعة.' : 'No description available'))}</p>
                    <div class="flex items-center justify-between">
                        <div class="flex items-center gap-2">
                            <div class="w-4 h-4 rounded-full bg-white/5 flex items-center justify-center">
                                <i data-lucide="user" class="w-2.5 h-2.5 text-gray-500"></i>
                            </div>
                            <p class="text-[8px] md:text-[10px] font-black text-gray-500 uppercase tracking-widest truncate">${p.architect}</p>
                        </div>
                        ${p.avg_rating ? `<div class="flex items-center gap-1 glass px-2 py-0.5 rounded-full border-white/5">
                            <i data-lucide="star" class="w-2.5 h-2.5 text-primary-gold fill-primary-gold"></i>
                            <span class="text-[8px] font-black text-white/50">${parseFloat(p.avg_rating).toFixed(1)}</span>
                        </div>` : ''}
                    </div>
                </div>
            </a>

            <div class="mt-4 md:mt-6 flex gap-2">
                <a ${contactAction} class="flex-1 glass py-2.5 md:py-3.5 rounded-xl md:rounded-2xl text-[8px] md:text-[10px] font-black uppercase tracking-widest text-center hover:bg-white/10 transition-all border-white/5 flex items-center justify-center">
                    Contact
                </a>
                ${p.product_type === 'made_to_measure'
                    ? `<a href="measure.html?product=${p.id}" class="btn-premium flex-1 bg-white text-black py-2.5 md:py-3.5 rounded-xl md:rounded-2xl text-[8px] md:text-[10px] font-black uppercase tracking-widest hover:bg-primary-cyan transition-all flex items-center justify-center">Check your fit</a>`
                    : `<button ${addToCartAttr} class="btn-premium flex-1 bg-white text-black py-2.5 md:py-3.5 rounded-xl md:rounded-2xl text-[8px] md:text-[10px] font-black uppercase tracking-widest hover:bg-primary-cyan transition-all">${uiText('Add to cart', 'أضف إلى السلة')}</button>`}
            </div>
        </div>`;
    }).join('');
    if (window.lucide) lucide.createIcons();
}

function showAllProducts() {
    showLimit = 999;
    renderHomeProducts();
}


// --- Design-to-Make: the production specification behind a made-to-measure piece.
// A designer writes it here, the customer approves a numbered version on the
// product page, and production cannot start on a version nobody approved.
var TECH_PACK_FIELDS = [
    { key: 'fabric', label: 'Fabric', hint: 'Composition and weight, for example cotton 180 gsm', required: true },
    { key: 'colour', label: 'Colour', hint: 'The colour the piece is cut in', required: true },
    { key: 'construction', label: 'Construction', hint: 'Seams, closures, pockets, lining', required: true, area: true },
    { key: 'finishing', label: 'Stitching and finishing', hint: 'Stitch type, topstitching, hems, pressing', required: true, area: true },
    { key: 'fit_notes', label: 'Fit notes', hint: 'Ease, length changes, anything beyond the measurements', area: true },
    { key: 'complexity', label: 'Production complexity', hint: 'simple, moderate or complex', required: true },
    { key: 'care', label: 'Care instructions', hint: 'Wash and iron', area: true },
    { key: 'customer_notes', label: 'Customer instructions', hint: 'What the customer asked for, in their words', area: true }
];

async function toggleTechPack(productId) {
    var host = document.getElementById('tech-pack-' + productId);
    if (!host) return;
    if (!host.classList.contains('hidden')) {
        host.classList.add('hidden');
        host.innerHTML = '';
        return;
    }
    host.classList.remove('hidden');
    host.innerHTML = '<p class="text-[10px] font-black uppercase tracking-widest text-gray-500">Loading the tech pack...</p>';
    try {
        var res = await fetch(API_BASE + '/design-specs/product/' + encodeURIComponent(productId), { credentials: 'include' });
        var data = await res.json().catch(function () { return {}; });
        if (!res.ok) {
            host.innerHTML = '<p class="text-[11px] font-bold text-red-400">' + (serverMessage(data) || 'Could not load the tech pack') + '</p>';
            return;
        }
        var spec = data.spec;
        var fields = (spec && spec.fields) || {};
        // The fabric is picked from the library rather than typed, so the order can
        // record which material was agreed. Only materials that suit this garment are
        // offered, and out-of-stock ones say so instead of disappearing.
        var garment = (data.product && data.product.garment_type) || 'tshirt';
        var materials = [];
        try {
            var matRes = await fetch(API_BASE + '/materials?suitable_for=' + encodeURIComponent(garment), { credentials: 'include' });
            if (matRes.ok) {
                var matData = await matRes.json();
                materials = (matData && matData.materials) || [];
            }
        } catch (matErr) {
            materials = [];
        }
        var chosenMaterial = fields.material_id ? String(fields.material_id) : '';
        var materialOptions = '<option value="">No material from the library</option>' + materials.map(function (m) {
            var label = m.name + ' — ' + m.price_label + (m.availability === 'available' ? '' : ' (' + m.availability_label + ')');
            return '<option value="' + m.id + '"' + (String(m.id) === chosenMaterial ? ' selected' : '') + '>' + label + '</option>';
        }).join('');
        var status = spec ? spec.status : 'none';
        var version = spec ? spec.current_version : 0;
        var head = '<div class="flex flex-wrap items-center justify-between gap-3 mb-4">'
            + '<p class="text-[10px] font-black uppercase tracking-[0.25em] text-primary-cyan">Production specification</p>'
            + '<p class="text-[10px] font-black uppercase tracking-widest text-gray-500">'
            + (spec ? 'Version ' + version + ' · ' + status : 'Not written yet') + '</p></div>';
        var materialField = '<div class="mb-3"><label class="block text-[9px] font-black uppercase tracking-[0.2em] text-gray-500 mb-1">Material from the library</label>' +
            '<select data-material onchange="techPackMaterialChosen(\'' + productId + '\', this.value)" class="w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-xs font-bold text-white outline-none focus:border-primary-cyan/40">' + materialOptions + '</select>' +
            (materials.length ? '' : '<p class="text-[10px] text-gray-500 mt-1">No library material suits this garment yet. Write the fabric below.</p>') + '</div>';
        var rows = TECH_PACK_FIELDS.map(function (f) {
            var value = fields[f.key] || '';
            var label = '<label class="block text-[9px] font-black uppercase tracking-[0.2em] text-gray-500 mb-1">' + f.label + (f.required ? ' *' : '') + '</label>';
            var input = f.area
                ? '<textarea data-tech="' + f.key + '" rows="2" placeholder="' + f.hint + '" class="w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-xs font-bold text-white outline-none focus:border-primary-cyan/40">' + value.replace(/[<>&]/g, '') + '</textarea>'
                : '<input data-tech="' + f.key + '" type="text" value="' + value.replace(/[<>&"]/g, '') + '" placeholder="' + f.hint + '" class="w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-xs font-bold text-white outline-none focus:border-primary-cyan/40">';
            return '<div class="mb-3">' + label + input + '</div>';
        }).join('');
        var approvals = (data.approvals || []).length
            ? '<p class="text-[10px] text-gray-500 mt-2">Approved by ' + (data.approvals || []).length + ' customer(s). Latest version approved: '
                + Math.max.apply(null, (data.approvals || []).map(function (a) { return Number(a.spec_version); })) + '</p>'
            : '';
        var buttons = '<div class="flex flex-wrap gap-2 mt-3">'
            + '<button onclick="saveTechPack(\'' + productId + '\')" class="px-6 py-3 bg-white/5 text-white border border-white/10 rounded-xl text-[10px] font-black uppercase tracking-widest hover:bg-white/10">Save new version</button>'
            + (spec ? '<button onclick="publishTechPack(\'' + productId + '\')" class="px-6 py-3 bg-primary-cyan text-black rounded-xl text-[10px] font-black uppercase tracking-widest hover:scale-105">Publish for approval</button>' : '')
            + '</div>';
        host.innerHTML = '<div class="rounded-2xl border border-white/10 bg-white/[0.02] p-5">' + head + materialField + rows + buttons
            + '<p id="tech-pack-status-' + productId + '" class="text-[10px] font-bold text-gray-500 mt-3"></p>' + approvals + '</div>';
    } catch (err) {
        host.innerHTML = '<p class="text-[11px] font-bold text-red-400">Could not load the tech pack</p>';
    }
}

function techPackMaterialChosen(productId, materialId) {
    var host = document.getElementById('tech-pack-' + productId);
    if (!host) return;
    var fabric = host.querySelector('[data-tech="fabric"]');
    var select = host.querySelector('[data-material]');
    if (!fabric || !select) return;
    var option = select.options[select.selectedIndex];
    if (!materialId) return;
    var name = option ? option.textContent.split(' — ')[0] : '';
    if (name) fabric.value = name;
}

function techPackBody(productId) {
    var body = {};
    document.querySelectorAll('#tech-pack-' + productId + ' [data-tech]').forEach(function (input) {
        body[input.getAttribute('data-tech')] = input.value;
    });
    var materialSelect = document.querySelector('#tech-pack-' + productId + ' [data-material]');
    if (materialSelect && materialSelect.value) body.material_id = materialSelect.value;
    return body;
}

async function saveTechPack(productId) {
    var status = document.getElementById('tech-pack-status-' + productId);
    if (status) status.textContent = 'Saving...';
    try {
        var res = await fetch(API_BASE + '/design-specs/product/' + encodeURIComponent(productId), {
            method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(techPackBody(productId))
        });
        var data = await res.json().catch(function () { return {}; });
        if (!res.ok) {
            if (status) status.textContent = serverMessage(data) || 'Could not save';
            return;
        }
        if (status) status.textContent = 'Saved as version ' + data.version + (data.missing && data.missing.length ? ' · still missing: ' + data.missing.join(', ') : '');
    } catch (err) {
        if (status) status.textContent = 'Could not save';
    }
}

async function publishTechPack(productId) {
    var status = document.getElementById('tech-pack-status-' + productId);
    if (status) status.textContent = 'Publishing...';
    try {
        var res = await fetch(API_BASE + '/design-specs/product/' + encodeURIComponent(productId) + '/publish', {
            method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: '{}'
        });
        var data = await res.json().catch(function () { return {}; });
        if (!res.ok) {
            if (status) status.textContent = serverMessage(data) || 'Could not publish';
            return;
        }
        if (status) status.textContent = 'Published version ' + data.version + '. The customer can approve it now.';
    } catch (err) {
        if (status) status.textContent = 'Could not publish';
    }
}

async function renderDesignerInventory(query = "") {
    const list = document.getElementById('my-products-list');
    if (!list) return;

    const user = currentUser;
    if (!user) {
        list.innerHTML = `<div class="col-span-full py-20 text-center"><p class="text-gray-500 text-xs font-black uppercase tracking-widest">${currentLang === 'ar' ? 'يجب تسجيل الدخول أولاً' : 'Please sign in.'}</p></div>`;
        return;
    }
    
    try {
        const t = translations[currentLang];
        // Fetch products specifically for this designer to be efficient
        const response = await fetch(`${API_BASE}/products/designer/${user.id}`);
        let myProducts = [];
        
        if (response.ok) {
            myProducts = await response.json();
        } else {
            // Fallback: Fetch all and filter (for backward compatibility)
            const allRes = await fetch(`${API_BASE}/products`);
            if (allRes.ok) {
                const all = await allRes.json();
                myProducts = all.filter(p => String(p.designer_id) === String(user.id));
            }
        }

        if (query) {
            const q = query.toLowerCase().trim();
            myProducts = myProducts.filter(p => 
                p.name.toLowerCase().includes(q) || 
                p.price.toString().includes(q)
            );
        }

        if (myProducts.length === 0) {
            list.innerHTML = `
                <div class="col-span-full glass p-20 rounded-[4rem] border border-dashed border-white/10 text-center space-y-8 animate-fade-in">
                    <div class="w-24 h-24 bg-white/5 rounded-full flex items-center justify-center mx-auto text-gray-700">
                        <i data-lucide="package-search" class="w-12 h-12"></i>
                    </div>
                    <div class="space-y-2">
                        <h4 class="text-2xl font-black uppercase tracking-tighter text-white">${query ? (currentLang === 'ar' ? 'لا توجد نتائج' : 'Zero Matches') : (currentLang === 'ar' ? 'المخزن فارغ' : 'Nothing here yet')}</h4>
                        <p class="text-[10px] text-gray-500 font-bold uppercase tracking-widest leading-relaxed">${query ? (currentLang === 'ar' ? 'لم نتمكن من العثور على أصول تطابق بحثك.' : 'Nothing matches that search.') : (currentLang === 'ar' ? 'لم يتم رفع أي تصميمات بعد.' : "Your designs will appear here once you upload one.")}</p>
                    </div>
                    ${!query ? `<button onclick="showUploadModal()" class="bg-primary-cyan text-black px-12 py-5 rounded-2xl font-black text-[11px] uppercase tracking-widest hover:scale-105 transition-all shadow-lg shadow-primary-cyan/20">${currentLang === 'ar' ? 'رفع أول تصميم' : 'Upload your first piece'}</button>` : ''}
                </div>
            `;
            if (window.lucide) lucide.createIcons();
            return;
        }

        list.innerHTML = myProducts.map(p => {
            const statusColors = {
                'pending': 'bg-yellow-500/10 text-yellow-400 border-yellow-500/20',
                'approved': 'bg-green-500/10 text-green-400 border-green-500/20',
                'rejected': 'bg-red-500/10 text-red-400 border-red-500/20'
            };
            
            const statusLabel = p.status === 'pending' ? t.awaiting_auth : (p.status === 'approved' ? (currentLang === 'ar' ? 'معتمد' : 'APPROVED') : (currentLang === 'ar' ? 'مرفوض' : 'REJECTED'));
            const imgPath = p.img.startsWith('http') ? p.img : API_BASE.replace('/api', '') + p.img;
            
            // Format colors and sizes
            const colors = p.colors ? p.colors.split(',').map(c => c.trim()).filter(c => c) : [];
            const sizes = [];
            if (p.size_s && p.size_s !== '-' && p.size_s !== 'n/a') sizes.push('S');
            if (p.size_m && p.size_m !== '-' && p.size_m !== 'n/a') sizes.push('M');
            if (p.size_l && p.size_l !== '-' && p.size_l !== 'n/a') sizes.push('L');
            if (p.size_xl && p.size_xl !== '-' && p.size_xl !== 'n/a') sizes.push('XL');
            if (p.size_xxl && p.size_xxl !== '-' && p.size_xxl !== 'n/a') sizes.push('XXL');

            return `
            <div class="glass p-6 md:p-8 rounded-[3rem] border border-white/5 flex flex-col lg:flex-row gap-8 items-stretch group hover:border-primary-magenta/30 transition-all duration-500 animate-fade-in relative overflow-hidden">
                <div class="absolute -top-24 -right-24 w-64 h-64 bg-primary-magenta/5 blur-3xl rounded-full opacity-0 group-hover:opacity-100 transition-opacity"></div>
                
                <div class="w-full lg:w-64 aspect-square rounded-[2rem] overflow-hidden shrink-0 relative shadow-2xl">
                    <img src="${imgPath}" class="w-full h-full object-cover transition-transform duration-1000 group-hover:scale-110 ${p.isSold ? 'grayscale brightness-50' : ''}">
                    ${p.status === 'pending' ? `
                        <div class="absolute inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center">
                            <span class="text-[10px] font-black text-yellow-400 uppercase tracking-[0.2em] animate-pulse">${t.awaiting_auth}</span>
                        </div>
                    ` : ''}
                    ${p.isSold ? `
                        <div class="absolute inset-0 bg-red-500/20 flex items-center justify-center">
                            <span class="px-8 py-3 bg-red-500 text-black text-[12px] font-black uppercase tracking-[0.2em] -rotate-12 shadow-2xl">${t.acquired}</span>
                        </div>
                    ` : ''}
                </div>
                
                <div class="flex-1 flex flex-col justify-between space-y-6">
                    <div class="space-y-4">
                        <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                            <div class="space-y-1">
                                <h3 id="product-title-${p.id}" class="text-3xl font-black tracking-tighter ${currentLang === 'ar' ? '' : 'uppercase'} text-white group-hover:text-primary-magenta transition-colors">${p.name}</h3>
                                <p class="text-[10px] font-black text-gray-500 uppercase tracking-[0.3em]">${p.date || (currentLang === 'ar' ? 'تاريخ غير معروف' : 'Date unknown')}</p>
                            </div>
                            <span class="text-3xl font-black text-primary-cyan tracking-tighter group-hover:scale-110 transition-transform">${formatPrice(p.price)}</span>
                        </div>

                        <div id="rename-row-${p.id}" class="hidden items-center gap-3">
                            <input id="rename-input-${p.id}" type="text" maxlength="120" class="flex-1 bg-white/5 border border-white/10 rounded-2xl py-3 px-5 text-sm font-bold text-white outline-none focus:border-primary-cyan/40 transition-all" placeholder="${currentLang === 'ar' ? 'اسم التصميم الجديد' : 'New product name'}">
                            <button onclick="saveProductName('${p.id}')" class="px-6 py-3 bg-primary-cyan text-black rounded-2xl font-black text-[10px] uppercase tracking-widest hover:scale-105 transition-all">${currentLang === 'ar' ? 'حفظ' : 'Save'}</button>
                            <button onclick="cancelProductRename('${p.id}')" class="px-6 py-3 bg-white/5 text-gray-400 border border-white/10 rounded-2xl font-black text-[10px] uppercase tracking-widest hover:bg-white/10 transition-all">${currentLang === 'ar' ? 'إلغاء' : 'Cancel'}</button>
                        </div>
                        <p id="rename-error-${p.id}" class="hidden text-[10px] font-black uppercase tracking-widest text-red-400"></p>

                        <div class="flex flex-wrap items-center gap-3">
                            <span class="px-4 py-1.5 rounded-full border text-[9px] font-black uppercase tracking-widest ${statusColors[p.status || 'approved']}">
                                ${statusLabel}
                            </span>
                            <span class="text-[9px] font-black text-gray-400 uppercase tracking-widest bg-white/5 px-3 py-1.5 rounded-xl border border-white/5 flex items-center gap-2">
                                <i data-lucide="package" class="w-3 h-3 text-primary-cyan"></i>
                                ${t.load}: ${p.quantity || 1} ${currentLang === 'ar' ? 'قطعة' : 'Units'}
                            </span>
                        </div>

                        <div class="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 border-t border-white/5">
                            <!-- Sizes & Colors -->
                            <div class="space-y-4">
                                <div class="space-y-2">
                                    <p class="text-[8px] font-black text-gray-600 uppercase tracking-[0.3em]">${t.architecture}</p>
                                    <div class="flex flex-wrap gap-2">
                                        ${sizes.length > 0 ? sizes.map(s => `<span class="px-3 py-1 glass rounded-lg border border-white/5 text-[10px] font-black text-white">${s}</span>`).join('') : `<span class="text-[10px] text-gray-700">${t.no_sizing}</span>`}
                                    </div>
                                </div>
                                <div class="space-y-2">
                                    <p class="text-[8px] font-black text-gray-600 uppercase tracking-[0.3em]">${t.palette}</p>
                                    <div class="flex flex-wrap gap-2">
                                        ${colors.length > 0 ? colors.map(c => `
                                            <div class="flex items-center gap-2 px-3 py-1 glass rounded-lg border border-white/5">
                                                <div class="w-2 h-2 rounded-full shadow-[0_0_10px_rgba(255,255,255,0.2)]" style="background-color: ${c.toLowerCase()}"></div>
                                                <span class="text-[10px] font-black text-white uppercase">${c}</span>
                                            </div>
                                        `).join('') : `<span class="text-[10px] text-gray-700">${t.default_protocol}</span>`}
                                    </div>
                                </div>
                            </div>
                            <!-- Description -->
                            <div class="space-y-2">
                                <p class="text-[8px] font-black text-gray-600 uppercase tracking-[0.3em]">${t.asset_manifest}</p>
                                <p class="text-[11px] font-bold text-gray-400 leading-relaxed line-clamp-3 italic">${(currentLang === 'ar' && p.description_ar) ? p.description_ar : (p.description || (currentLang === 'ar' ? 'لا توجد بيانات مفصلة.' : 'No detailed data available.'))}</p>
                            </div>
                        </div>
                    </div>

                    <div class="flex flex-wrap gap-4 pt-4">
                        <button onclick="editProduct('${p.id}')" class="flex-1 lg:flex-none px-10 py-4 bg-white/5 text-white border border-white/10 rounded-2xl text-[11px] font-black uppercase tracking-[0.2em] hover:bg-white/10 transition-all flex items-center justify-center gap-3">
                            <i data-lucide="pencil" class="w-4 h-4"></i>
                            ${currentLang === 'ar' ? 'تعديل الاسم' : 'Rename'}
                        </button>
                        ${!p.isSold && p.status === 'approved' ? `
                            <button onclick="markAsSold('${p.id}')" class="flex-1 lg:flex-none px-10 py-4 bg-green-500 text-black rounded-2xl text-[11px] font-black uppercase tracking-[0.2em] hover:scale-105 active:scale-95 transition-all shadow-[0_15px_30px_rgba(34,197,94,0.2)] flex items-center justify-center gap-3">
                                <i data-lucide="check-circle" class="w-4 h-4"></i>
                                ${t.finalize_trans}
                            </button>
                        ` : ''}
                        <button onclick="deleteProduct('${p.id}')" class="flex-1 lg:flex-none px-10 py-4 bg-white/5 text-gray-500 border border-white/10 rounded-2xl text-[11px] font-black uppercase tracking-[0.2em] hover:bg-red-500 hover:text-white hover:border-transparent transition-all active:scale-95 flex items-center justify-center gap-3 group/del">
                            <i data-lucide="trash-2" class="w-4 h-4 group-hover/del:rotate-12 transition-transform"></i>
                            ${t.terminate_asset}
                        </button>
                        ${p.product_type === 'made_to_measure' ? `
                        <button onclick="toggleTechPack('${p.id}')" class="flex-1 lg:flex-none px-10 py-4 bg-primary-cyan/10 text-primary-cyan border border-primary-cyan/30 rounded-2xl text-[11px] font-black uppercase tracking-[0.2em] hover:bg-primary-cyan hover:text-black transition-all flex items-center justify-center gap-3">
                            <i data-lucide="file-text" class="w-4 h-4"></i>
                            ${currentLang === 'ar' ? 'ملف التصنيع' : 'Tech pack'}
                        </button>
                        ` : ''}
                        <div id="tech-pack-${p.id}" class="hidden w-full"></div>
                    </div>
                </div>
            </div>`;
        }).join('');
        if (window.lucide) lucide.createIcons();
    } catch (err) {
        console.error('Inventory Fetch Error:', err);
        list.innerHTML = '<div class="col-span-full py-20 text-center"><p class="text-red-500 text-xs font-black uppercase tracking-widest">Connection lost. Trying again...</p></div>';
    }
}

// --- Modal Logic ---
function showUploadModal() {
    const user = currentUser;
    if (!user) {
        showToast(currentLang === 'ar' ? 'يجب تسجيل الدخول أولاً' : 'Please login first', 'error');
        goToSignIn();
        return;
    }

    // Check for mandatory profile fields
    const missingProfileFields = [];
    if (!user.phone || user.phone.trim() === "") missingProfileFields.push(currentLang === 'ar' ? 'رقم الهاتف' : 'Phone Number');
    if (!user.address || user.address.trim() === "") missingProfileFields.push(currentLang === 'ar' ? 'العنوان' : 'Address');
    if (!user.bio || user.bio.trim() === "") missingProfileFields.push(currentLang === 'ar' ? 'السيرة الذاتية' : 'Bio');
    if (!user.photo) missingProfileFields.push(currentLang === 'ar' ? 'صورة البروفايل' : 'Profile Photo');

    if (missingProfileFields.length > 0) {
        const msg = currentLang === 'ar'
            ? `يجب إكمال ملفك الشخصي أولاً. الخانات الناقصة: ${missingProfileFields.join('، ')}. أكملها في صفحة الملف الشخصي واضغط حفظ.`
            : `Please complete your profile first. Missing: ${missingProfileFields.join(', ')}. Fill them in Profile and press Save; the photo has a "Choose photo" button under your avatar.`;
        showToast(msg, 'error');
        
        if (window.location.pathname.includes('designer-portal.html')) {
            showTab('profile');
        } else {
            window.location.href = 'designer-portal.html?tab=profile';
        }
        return;
    }

    const modal = document.getElementById('upload-modal');
    if (modal) {
        modal.classList.remove('hidden');
        if (typeof refreshAssetGate === 'function') refreshAssetGate();
    }
}

function hideUploadModal() {
    const modal = document.getElementById('upload-modal');
    if (modal) {
        modal.classList.add('hidden');
        // Clear fields and previews
        const imgInput = document.getElementById('prod-image');
        if (imgInput) imgInput.value = '';
        
        const previewContainer = document.getElementById('image-preview-container');
        if (previewContainer) previewContainer.innerHTML = '';
        
        const status = document.getElementById('upload-status');
        if (status) status.textContent = currentLang === 'ar' ? 'اختر حتى 5 صور' : 'Select up to 5 images';
    }
}

// --- Upload Logic ---
// --- Multiple Image Upload Helpers ---
function handleMultipleImages(input) {
    const container = document.getElementById('image-preview-container');
    const status = document.getElementById('upload-status');
    if (!container || !status) return;

    container.innerHTML = '';
    const files = Array.from(input.files).slice(0, 5); // Limit to 5
    
    if (files.length > 0) {
        status.textContent = uiText(
            files.length + (files.length === 1 ? ' image selected' : ' images selected'),
            files.length === 1 ? 'تم اختيار صورة واحدة' : 'تم اختيار ' + files.length + ' صور'
        );
        files.forEach((file, index) => {
            const reader = new FileReader();
            reader.onload = (e) => {
                const div = document.createElement('div');
                div.className = 'aspect-square rounded-xl overflow-hidden border border-white/10 relative group';
                div.innerHTML = `
                    <img src="${e.target.result}" class="w-full h-full object-cover">
                    <div class="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                        <span class="text-[8px] font-black text-white uppercase">${index === 0 ? 'Primary' : ''}</span>
                    </div>
                `;
                container.appendChild(div);
            };
            reader.readAsDataURL(file);
        });
    } else {
        status.textContent = 'Select up to 5 images';
    }
}

// The upload form used to accept anything and then answer with a toast naming
// what was missing, after the designer had filled everything else. The rules now
// sit next to each field, the button stays disabled, and the line under it says
// what is still needed.
function assetGateMissing() {
    const value = (id) => (document.getElementById(id)?.value || '').trim();
    const files = document.getElementById('prod-image')?.files;
    // Both languages, because the line under the button prints this list inside an
    // Arabic sentence: "مطلوب: at least one image" was what a designer saw.
    const missing = [];
    if (!value('prod-name')) missing.push({ en: 'product name', ar: 'اسم المنتج' });
    const price = parseFloat(value('prod-price'));
    if (!Number.isFinite(price) || price <= 0) missing.push({ en: 'a price above zero', ar: 'سعر أكبر من صفر' });
    if (!files || files.length === 0) missing.push({ en: 'at least one image', ar: 'صورة واحدة على الأقل' });
    const description = value('prod-description');
    if (description.length < 20) {
        missing.push({
            en: `a description of at least 20 characters (${description.length}/20)`,
            ar: `وصف من 20 حرفًا على الأقل (${description.length}/20)`
        });
    }
    // A made-to-measure piece is cut from the customer's sheet, so it has no sizes
    // to pick and no size to demand from the designer.
    const isMtm = value('prod-type') === 'made_to_measure';
    const sizes = ['size-s', 'size-m', 'size-l', 'size-xl', 'size-xxl'].map(value);
    if (!isMtm && !sizes.some(v => v && v.toLowerCase() !== '-' && v.toLowerCase() !== 'n/a')) {
        missing.push({ en: 'at least one size', ar: 'مقاس واحد متاح على الأقل' });
    }
    return missing;
}

// The words of a missing-field list in the language the page is read in.
function gateWords(list) {
    return list.map(item => (typeof item === 'string' ? item : (uiLang() === 'ar' ? item.ar : item.en)));
}

// The size fields belong to a stock piece. Choosing made to measure hides them,
// and shows the lead time the piece then needs.
function syncProductTypeFields() {
    const type = document.getElementById('prod-type');
    const sizes = document.getElementById('prod-sizes-block');
    if (!type) return;
    const mtm = type.value === 'made_to_measure';
    if (sizes) sizes.hidden = mtm;
    const lead = document.getElementById('prod-lead');
    if (lead && lead.parentElement) lead.parentElement.hidden = !mtm;
}

function refreshAssetGate() {
    const button = document.getElementById('initialize-asset-btn');
    const message = document.getElementById('asset-gate-msg');
    if (!button || !message) return;

    syncProductTypeFields();
    const missing = assetGateMissing();
    button.disabled = missing.length > 0;
    button.classList.toggle('opacity-40', missing.length > 0);
    button.classList.toggle('cursor-not-allowed', missing.length > 0);

    if (missing.length === 0) {
        message.textContent = currentLang === 'ar' ? 'جاهز للرفع' : 'Ready to upload';
        message.className = 'mt-3 text-center text-[9px] font-black uppercase tracking-widest text-primary-cyan';
    } else {
        const words = gateWords(missing);
        message.textContent = currentLang === 'ar'
            ? `مطلوب: ${words.join('، ')}`
            : `Still needed: ${words.join(', ')}`;
        message.className = 'mt-3 text-center text-[9px] font-black uppercase tracking-widest text-amber-200/80';
    }

    const descriptionHint = document.getElementById('desc-hint');
    if (descriptionHint) {
        const typed = (document.getElementById('prod-description')?.value || '').trim().length;
        descriptionHint.textContent = uiText(
            typed >= 20 ? `${typed} characters` : `At least 20 characters (${typed}/20)`,
            typed >= 20 ? `${typed} حرفًا` : `20 حرفًا على الأقل (${typed}/20)`
        );
        descriptionHint.classList.toggle('text-primary-cyan', typed >= 20);
    }
}

document.addEventListener('input', (event) => {
    if (event.target && event.target.closest && event.target.closest('#upload-modal')) refreshAssetGate();
});
document.addEventListener('change', (event) => {
    if (event.target && event.target.closest && event.target.closest('#upload-modal')) refreshAssetGate();
});

async function initializeAsset() {
    // Ensure app is initialized
    if (!currentUser) {
        if (hasSessionHint()) {
            try {
                const response = await fetch(`${API_BASE}/auth/profile`, { credentials: 'include' });
                if (response.ok) {
                    currentUser = await response.json();
                }
            } catch (err) {
                console.error('Wait for user error:', err);
            }
        }
    }

    const user = currentUser;
    if (!user) {
        showToast(currentLang === 'ar' ? 'يجب تسجيل الدخول أولاً' : 'Please login first', 'error');
        return;
    }

    // Strict profile validation before upload
    const missingProfileFields = [];
    if (!user.phone || user.phone.trim() === "") missingProfileFields.push(currentLang === 'ar' ? 'رقم الهاتف' : 'Phone Number');
    if (!user.address || user.address.trim() === "") missingProfileFields.push(currentLang === 'ar' ? 'العنوان' : 'Address');
    if (!user.bio || user.bio.trim() === "") missingProfileFields.push(currentLang === 'ar' ? 'السيرة الذاتية' : 'Bio');
    if (!user.photo) missingProfileFields.push(currentLang === 'ar' ? 'صورة البروفايل' : 'Profile Photo');

    if (missingProfileFields.length > 0) {
        const msg = currentLang === 'ar' 
            ? `يجب إكمال ملفك الشخصي قبل الرفع. الخانات الناقصة: ${missingProfileFields.join('، ')}` 
            : `Please complete your profile before uploading. Missing: ${missingProfileFields.join(', ')}`;
        showToast(msg, 'error');
        if (user.role === 'designer') window.location.href = 'designer-portal.html?tab=profile';
        return;
    }

    const gateMissing = typeof assetGateMissing === 'function' ? assetGateMissing() : [];
    if (gateMissing.length > 0) {
        const words = gateWords(gateMissing);
        showToast(currentLang === 'ar'
            ? `البيانات ناقصة: ${words.join('، ')}`
            : `Missing data: ${words.join(', ')}`, 'error');
        refreshAssetGate();
        return;
    }

    const nameInput = document.getElementById('prod-name');
    const priceInput = document.getElementById('prod-price');
    const imageInput = document.getElementById('prod-image');
    const descInput = document.getElementById('prod-description');
    
    const name = nameInput?.value.trim();
    const price = priceInput?.value.trim();
    const imageFiles = imageInput?.files;
    const description = descInput?.value.trim();

    // Check sizes
    const sizes = {
        s: document.getElementById('size-s')?.value.trim(),
        m: document.getElementById('size-m')?.value.trim(),
        l: document.getElementById('size-l')?.value.trim(),
        xl: document.getElementById('size-xl')?.value.trim(),
        xxl: document.getElementById('size-xxl')?.value.trim()
    };

    // Strict Product Validation
    const errors = [];
    if (!name) errors.push(currentLang === 'ar' ? 'اسم المنتج' : 'Product Name');
    if (!price || isNaN(price) || parseFloat(price) <= 0) errors.push(currentLang === 'ar' ? 'سعر صحيح' : 'Valid Price');
    if (!imageFiles || imageFiles.length === 0) errors.push(currentLang === 'ar' ? 'صورة واحدة على الأقل' : 'At least one image');
    if (!description || description.length < 20) errors.push(currentLang === 'ar' ? 'وصف مفصل (20 حرف على الأقل)' : 'Detailed Description (min 20 chars)');
    // The images are published under LUMINA's name, so the designer affirms they are
    // theirs before the upload leaves the browser. The server refuses it too; this is
    // so the designer is told here rather than after a failed upload.
    const rightsBox = document.getElementById('prod-image-rights');
    if (!rightsBox || !rightsBox.checked) errors.push(currentLang === 'ar' ? 'تأكيد حق استخدام الصور' : 'The image-rights confirmation');
    
    // Check if at least one size has "Available" or a value. A made-to-measure
    // piece is cut from the customer's sheet, so it carries no sizes at all.
    const isMtm = document.getElementById('prod-type')?.value === 'made_to_measure';
    const hasSize = Object.values(sizes).some(v => v && v.toLowerCase() !== '-' && v.toLowerCase() !== 'n/a');
    if (!hasSize && !isMtm) errors.push(currentLang === 'ar' ? 'تحديد مقاس واحد متاح على الأقل' : 'At least one available size');

    if (errors.length > 0) {
        showToast(currentLang === 'ar' ? `البيانات ناقصة: ${errors.join('، ')}` : `Missing data: ${errors.join(', ')}`, 'error');
        return;
    }

    const formData = new FormData();
    formData.append('name', name);
    formData.append('price', price);
    formData.append('location', user.address);
    formData.append('architect', (user.username || user.name));
    formData.append('email', user.email);
    formData.append('phone', user.phone);
    
    Array.from(imageFiles).slice(0, 5).forEach(file => formData.append('images', file));

    // An empty size means the designer does not make it, and stays empty. It used
    // to be stored as '-', which the storefront treated as a size on offer.
    formData.append('size_s', sizes.s || '');
    formData.append('size_m', sizes.m || '');
    formData.append('size_l', sizes.l || '');
    formData.append('size_xl', sizes.xl || '');
    formData.append('size_xxl', sizes.xxl || '');
    formData.append('quantity', document.getElementById('prod-quantity')?.value || '1');
    formData.append('colors', document.getElementById('prod-colors')?.value || '');
    formData.append('description', description);
    formData.append('image_rights', 'true');
    // A made-to-measure piece is cut from the customer's sheet, so it carries a
    // lead time and no sizes to pick. The server refuses one without a lead time.
    const productType = document.getElementById('prod-type')?.value === 'made_to_measure' ? 'made_to_measure' : 'stock';
    formData.append('product_type', productType);
    if (productType === 'made_to_measure') {
        formData.append('lead_time_days', document.getElementById('prod-lead')?.value || '');
    }

    const submitBtn = document.getElementById('initialize-asset-btn');
    const originalBtnContent = submitBtn ? submitBtn.innerHTML : '';
    
    if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerHTML = `
            <div class="flex items-center gap-3">
                <div class="w-4 h-4 border-2 border-black border-t-transparent rounded-full animate-spin"></div>
                <span>Uploading your design...</span>
            </div>
        `;
    }

    try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 30000); // 30 second timeout

        const response = await fetch(`${API_BASE}/products`, {
            method: 'POST',
            body: formData,
            signal: controller.signal
        });
        clearTimeout(timeoutId);

        const contentType = response.headers.get("content-type");
        let data;
        if (contentType && contentType.indexOf("application/json") !== -1) {
            data = await response.json();
        }

        if (response.ok) {
            currentUser = { ...user, ...data.user };
            showToast(currentLang === 'ar' ? 'تم نشر التصميم بنجاح!' : 'Design published successfully!');
            setTimeout(() => location.reload(), 1500);
        } else {
            // Try to get detailed error from response
            let errorMsg = currentLang === 'ar' ? 'حدث خطأ أثناء الرفع' : 'Upload failed';
            if (data) {
                errorMsg = serverMessage(data) || errorMsg;
            }
            
            showToast(errorMsg, 'error');
            console.error('Upload Failed:', data);
            
            if (submitBtn) {
                submitBtn.innerHTML = originalBtnContent;
                submitBtn.disabled = false;
                refreshAssetGate();
            }
        }
    } catch (err) {
        console.error('Upload Error:', err);
        showToast(currentLang === 'ar' ? 'خطأ في الاتصال، يرجى المحاولة لاحقاً' : 'Connection Error, please try again later', 'error');
        if (submitBtn) {
            submitBtn.innerHTML = originalBtnContent;
            submitBtn.disabled = false;
            refreshAssetGate();
        }
    }
}

async function renderDashboardFavorites() {
    const container = document.getElementById('dashboard-fav-list');
    if (!container) return;

    const favorites = getFavorites();
    if (favorites.length === 0) {
        container.innerHTML = `<div class="col-span-full py-20 text-center text-gray-500 font-black uppercase text-[10px] tracking-widest">No favorites curated yet.</div>`;
        return;
    }

    const allProducts = await fetchProducts();
    const myFavs = allProducts.filter(p => favorites.includes(String(p.id)));

    container.innerHTML = myFavs.map(p => {
        const imgPath = p.img.startsWith('http') ? p.img : API_BASE.replace('/api', '') + p.img;
        return `
        <div class="glass p-4 rounded-[3rem] border border-white/5 group hover:border-primary-magenta/30 transition-all overflow-hidden">
            <div class="aspect-[4/5] rounded-[2.5rem] overflow-hidden relative mb-6">
                <img src="${imgPath}" class="w-full h-full object-cover">
                <div class="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex items-end p-8">
                    <a href="javascript:void(0)" onclick="openChatWithDesigner('${p.designer_id || ''}', '${p.architect || ''}')" class="w-full bg-white text-black py-4 rounded-xl font-black text-[10px] uppercase tracking-widest text-center hover:bg-primary-cyan transition-colors">
                        Contact via WhatsApp
                    </a>
                </div>
            </div>
            <div class="px-2 space-y-3">
                <div class="flex justify-between items-start">
                    <div class="space-y-1">
                        <h4 class="text-xl font-black text-white uppercase tracking-tighter truncate max-w-[150px]">${p.name}</h4>
                        <p class="text-[10px] font-black text-primary-cyan uppercase tracking-widest">${p.architect}</p>
                    </div>
                    <span class="text-lg font-black text-white">${formatPrice(p.price)}</span>
                </div>
                <button onclick="toggleFavorite('${p.id}'); renderDashboardFavorites();" class="w-full py-4 glass rounded-2xl text-[10px] font-black uppercase tracking-widest text-primary-magenta hover:bg-primary-magenta/10 border-white/5 transition-all flex items-center justify-center gap-2">
                    <i data-lucide="trash-2" class="w-4 h-4"></i> Remove from Favorites
                </button>
            </div>
        </div>
    `}).join('');
    if (window.lucide) lucide.createIcons();
}

function showTab(tabId) {
    if (tabId === 'premium' && (!currentUser || currentUser.role !== 'designer')) {
        showToast(currentLang === 'ar' ? 'هذا الخيار متاح للمصممين فقط' : 'This option is only available for designers', 'error');
        return;
    }
    document.querySelectorAll('[id^="tab-"]').forEach(tab => tab.classList.add('hidden'));
    const target = document.getElementById(`tab-${tabId}`);
    if (target) target.classList.remove('hidden');

    // Update active state in sidebar
    document.querySelectorAll('aside nav button').forEach(btn => {
        btn.classList.remove('bg-white/5', 'text-primary-cyan', 'border-primary-cyan/20');
        btn.classList.add('text-gray-500');
    });
    
    const clickedBtn = Array.from(document.querySelectorAll('aside nav button')).find(btn => {
        const onclick = btn.getAttribute('onclick');
        return onclick && onclick.includes(`'${tabId}'`);
    });
    
    if (clickedBtn) {
        clickedBtn.classList.add('bg-white/5', 'text-primary-cyan', 'border-primary-cyan/20');
        clickedBtn.classList.remove('text-gray-500');
    }

    if (tabId === 'favorites') {
        renderDashboardFavorites();
    }
    
    if (tabId === 'orders') {
        // Each renderer returns early when its own container is not on the page.
        renderOrdersInDashboard();
        renderFitHistory();
        renderDesignerOrders();
    }

    if (tabId === 'workspace' && typeof loadDesignerWorkspace === 'function') {
        loadDesignerWorkspace();
    }

    if (tabId === 'verification' && typeof loadDesignerVerification === 'function') {
        loadDesignerVerification();
    }

    if (tabId === 'share' && typeof loadSharePieces === 'function') {
        loadSharePieces();
    }

    if (tabId === 'my-products') {
        // This called renderDesignerProducts, which nothing in this file defines, so
        // opening the collection threw and the list was never drawn again. The list
        // on this tab is renderDesignerInventory's.
        renderDesignerInventory();
    }
    
    if (tabId === 'premium') {
        renderPremiumStatus();
    }
    
    if (tabId === 'analytics') {
        initAnalytics();
    }

    if (tabId === 'finance') {
        initFinance();
    }
}

// ---- the language switch, page by page ---------------------------------
// Every renderer in this file reads the language when it draws, and returns early
// when its own container is not on the page. So calling one on any page is safe: a
// page that never draws that content runs nothing. That is what turns the switch
// from "translate the static labels" into "draw the page again in the new language",
// which is the only way text this file composed can go back to English.
function visibleTabId() {
    const el = document.querySelector('[id^="tab-"]:not(.hidden)');
    return el ? el.id.replace(/^tab-/, '') : null;
}

function redrawForLanguage() {
    if (window.lucide) lucide.createIcons();
    const tab = visibleTabId();
    if (tab) {
        // showTab already knows which renderer each tab owns. Calling it again redraws
        // that tab and leaves the visitor on it.
        showTab(tab);
        return;
    }
    if (document.getElementById('designer-products-grid')) {
        initCollectionBrowse();
        renderHomeProducts();
        renderAIProducts();
        renderDesignerSpotlight();
    }
    if (document.getElementById('cart-items-container')) updateCartUI();
}

document.addEventListener('lumina:lang', redrawForLanguage);

// --- Finance System ---
async function initFinance() {
    if (!currentUser) return;

    try {
        const response = await fetch(`${API_BASE}/finance/me`, { credentials: 'include' }); // Own transactions only
        if (!response.ok) return;

        const data = await response.json();
        const myTransactions = data.transactions.filter(t => t.user_email === currentUser.email);
        
        // Update Stats
        const totalSpent = myTransactions.reduce((sum, t) => sum + parseFloat(t.amount), 0);
        document.getElementById('finance-total-spent').textContent = `${formatPrice(totalSpent)}`;
        document.getElementById('finance-trans-count').textContent = myTransactions.length;
        
        // Update Tier Display
        const tierDisplay = document.getElementById('finance-tier-display');
        const benefitsList = document.getElementById('premium-benefits-list');
        const upgradeBtn = document.getElementById('finance-upgrade-btn');

        if (currentUser.subscription_tier === 'premium') {
            tierDisplay.textContent = 'Premium';
            tierDisplay.classList.add('text-primary-gold');
            upgradeBtn.classList.add('hidden');
            benefitsList.innerHTML = `
                <div class="flex items-center gap-3 text-xs font-bold text-primary-gold">
                    <i data-lucide="zap" class="w-4 h-4"></i>
                    <span>Unlimited Weekly Uploads</span>
                </div>
                <div class="flex items-center gap-3 text-xs font-bold text-primary-gold">
                    <i data-lucide="zap" class="w-4 h-4"></i>
                    <span>Priority processing</span>
                </div>
                <div class="flex items-center gap-3 text-xs font-bold text-primary-gold">
                    <i data-lucide="zap" class="w-4 h-4"></i>
                    <span>Verified Designer Badge</span>
                </div>
            `;
        } else {
            tierDisplay.textContent = window.LuminaI18n ? window.LuminaI18n.text('Free Tier', 'الخطة المجانية') : 'Free Tier';
            tierDisplay.classList.remove('text-primary-gold');
            upgradeBtn.classList.remove('hidden');
        }

        // Render Table
        const tableBody = document.getElementById('finance-table-body');
        if (myTransactions.length === 0) {
            tableBody.innerHTML = `<tr><td colspan="5" class="py-10 text-center text-gray-500 text-[10px] font-black uppercase tracking-widest">${currentLang === 'ar' ? 'لا توجد حركات بعد.' : 'No orders yet.'}</td></tr>`;
        } else {
            tableBody.innerHTML = myTransactions.map(t => `
                <tr class="group hover:bg-white/5 transition-all">
                    <td class="py-6 text-xs font-bold text-white uppercase tracking-tighter"><span dir="ltr">#${t.id}</span></td>
                    <td class="py-6">
                        <span class="px-3 py-1 rounded-full text-[8px] font-black uppercase tracking-widest ${t.transaction_type === 'subscription' ? 'bg-primary-gold/10 text-primary-gold border border-primary-gold/20' : 'bg-primary-cyan/10 text-primary-cyan border border-primary-cyan/20'}">
${TRANSACTION_LABEL(t.transaction_type)}
                        </span>
                    </td>
                    <td class="py-6 text-sm font-black text-white">${formatPrice(t.amount)}</td>
                    <td class="py-6">
                        <div class="flex items-center gap-2 text-green-500">
                            <i data-lucide="check-circle" class="w-3 h-3"></i>
                            <span class="text-[9px] font-black uppercase tracking-widest">${t.status || 'Completed'}</span>
                        </div>
                    </td>
                    <td class="py-6 text-[10px] font-bold text-gray-500">${LuminaDate.dateTimeLong(t.created_at)}</td>
                </tr>
            `).join('');
        }

        if (window.lucide) lucide.createIcons();
    } catch (err) {
        console.error('Finance Init Error:', err);
    }
}

// --- Analytics System ---
let salesChart = null;
let distributionChart = null;
let activityChart = null;

async function initAnalytics() {
    if (!currentUser) return;

    // Fetch products and this designer's sales. /orders/designer returns only the
    // orders that contain this designer's pieces, with only those items, so a
    // designer's own purchases can no longer be counted as their revenue.
    const [products, ordersResponse] = await Promise.all([
        fetchProducts(),
        fetch(`${API_BASE}/orders/designer`, { credentials: 'include' })
    ]);

    const myProducts = products.filter(p => String(p.designer_id) === String(currentUser.id));
    const myOrders = await ordersResponse.json();

    const mySalesItems = [];
    // Only paid orders are sales. A pending order (nothing was charged) and a
    // cancelled one are not revenue.
    const PAID_STATUSES = ['confirmed', 'shipped', 'delivered'];
    (Array.isArray(myOrders) ? myOrders : []).forEach(order => {
        if (!PAID_STATUSES.includes(order.status)) return;
        if (order.items && Array.isArray(order.items)) {
            order.items.forEach(item => {
                mySalesItems.push({
                    ...item,
                    date: order.created_at || order.date
                });
            });
        }
    });

    // Calculate Stats
    const totalRevenue = mySalesItems.reduce((sum, item) => sum + (parseFloat(item.price) * (item.quantity || 1)), 0);
    const totalSold = mySalesItems.reduce((sum, item) => sum + (item.quantity || 1), 0);
    const successRate = myProducts.length > 0 ? (myProducts.filter(p => p.isSold).length / myProducts.length * 100).toFixed(1) : 0;

    document.getElementById('stat-revenue').textContent = `${formatPrice(totalRevenue)}`;
    document.getElementById('stat-sold').textContent = totalSold;
    document.getElementById('stat-rate').textContent = `${successRate}%`;

    renderSalesChart(mySalesItems);
    renderDistributionChart(myProducts);
    renderActivityChart(myProducts);
}

function renderSalesChart(salesItems) {
    const ctx = document.getElementById('salesChart')?.getContext('2d');
    if (!ctx) return;

    if (salesChart) salesChart.destroy();

    // Group sales by date
    const salesByDate = {};
    salesItems.forEach(item => {
        const at = LuminaDate.toDate(item.date || item.created_at);
        const dayKey = at ? at.toISOString().slice(0, 10) : '';
        salesByDate[dayKey] = (salesByDate[dayKey] || 0) + (parseFloat(item.price) * (item.quantity || 1));
    });

    // The key stays a plain day so the sort cannot depend on a month name; the label is
    // the day the way every other date on the page is printed.
    const keys = Object.keys(salesByDate).sort();
    const labels = keys.map(k => (k ? LuminaDate.dateLong(k) : ''));
    const data = keys.map(l => salesByDate[l]);

    salesChart = new Chart(ctx, {
        type: 'line',
        data: {
            labels: labels.length > 0 ? labels : ['No Data'],
            datasets: [{
                label: 'Revenue ($)',
                data: data.length > 0 ? data : [0],
                borderColor: '#8A6A52',
                backgroundColor: 'rgba(201, 179, 156, 0.1 )',
                borderWidth: 3,
                fill: true,
                tension: 0.4,
                pointBackgroundColor: '#8A6A52',
                pointBorderColor: '#fff',
                pointHoverRadius: 6
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false }
            },
            scales: {
                y: {
                    grid: { color: 'rgba(255, 255, 255, 0.05)' },
                    ticks: { color: '#666', font: { weight: 'bold' } }
                },
                x: {
                    grid: { display: false },
                    ticks: { color: '#666', font: { weight: 'bold' } }
                }
            }
        }
    });
}

function renderDistributionChart(products) {
    const ctx = document.getElementById('distributionChart')?.getContext('2d');
    if (!ctx) return;

    if (distributionChart) distributionChart.destroy();

    const sold = products.filter(p => p.isSold || p.is_sold).length;
    const available = products.length - sold;

    distributionChart = new Chart(ctx, {
        type: 'doughnut',
        data: {
            labels: ['Sold', 'Available'],
            datasets: [{
                data: [sold || 1, available || 1], // Demo data if empty
                backgroundColor: ['#5B4636', '#8A6A52'],
                borderWidth: 0,
                hoverOffset: 10
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    position: 'bottom',
                    labels: { color: '#fff', padding: 20, font: { weight: 'bold', size: 10 } }
                }
            },
            cutout: '70%'
        }
    });
}

function renderActivityChart(products) {
    const ctx = document.getElementById('activityChart')?.getContext('2d');
    if (!ctx) return;

    if (activityChart) activityChart.destroy();

    // Group uploads by month
    const activity = {};
    products.forEach(p => {
        const date = new Date(p.date);
        const month = LuminaDate.monthShort(date);
        activity[month] = (activity[month] || 0) + 1;
    });

    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const data = months.map(m => activity[m] || 0);

    activityChart = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: months,
            datasets: [{
                label: 'Uploads',
                data: data,
                backgroundColor: 'rgba(91, 70, 54, 0.12 )',
                borderColor: '#C9B79C',
                borderWidth: 2,
                borderRadius: 8
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false }
            },
            scales: {
                y: {
                    grid: { color: 'rgba(255, 255, 255, 0.05)' },
                    ticks: { color: '#666', stepSize: 1 }
                },
                x: {
                    grid: { display: false },
                    ticks: { color: '#666' }
                }
            }
        }
    });
}

// --- Subscription Logic ---
function showUpgradeModal() {
    if (!currentUser || currentUser.role !== 'designer') {
        showToast(currentLang === 'ar' ? 'هذا الخيار متاح للمصممين فقط' : 'This option is only available for designers', 'error');
        return;
    }
    const modal = document.getElementById('upgrade-modal');
    if (modal) modal.classList.remove('hidden');
}

function hideUpgradeModal() {
    const modal = document.getElementById('upgrade-modal');
    if (modal) modal.classList.add('hidden');
}

async function confirmUpgrade() {
    if (!currentUser || currentUser.role !== 'designer') {
        showToast(currentLang === 'ar' ? 'هذا الخيار متاح للمصممين فقط' : 'This option is only available for designers', 'error');
        return;
    }
    
    // Redirect to Stripe checkout instead of showing simulated payment modal
    processPremiumPayment();
}

async function deleteProduct(productId) {
    if (!confirm('Are you sure you want to purge this asset from the grid?')) return;
    if (!currentUser) return;

    try {
        const response = await fetch(`${API_BASE}/products/${productId}?email=${currentUser.email}`, {
            method: 'DELETE'
        });

        if (response.ok) {
            showToast(currentLang === 'ar' ? 'تم حذف المنتج بنجاح' : 'Piece deleted');
            if (typeof renderDesignerProducts === 'function') {
                renderDesignerProducts();
            } else {
                location.reload();
            }
        } else {
            const error = await response.json();
            showToast(serverMessage(error) || (currentLang === 'ar' ? 'فشل حذف المنتج' : 'That piece did not delete'), 'error');
        }
    } catch (err) {
        console.error('Delete error:', err);
    }
}

// Rename in place. A designer can fix their own listing's title, which is also how
// a title that still carries a street address gets corrected.
function editProduct(productId) {
    startProductRename(productId);
}

function startProductRename(id) {
    const row = document.getElementById('rename-row-' + id);
    const input = document.getElementById('rename-input-' + id);
    const title = document.getElementById('product-title-' + id);
    const error = document.getElementById('rename-error-' + id);
    if (!row || !input) return;
    input.value = title ? title.textContent.trim() : '';
    if (error) error.classList.add('hidden');
    row.classList.remove('hidden');
    row.classList.add('flex');
    input.focus();
    // Select the whole name but keep the start of it in view: a long title that
    // carries a street address would otherwise open scrolled to its end.
    input.setSelectionRange(0, input.value.length);
    input.scrollLeft = 0;
}

function cancelProductRename(id) {
    const row = document.getElementById('rename-row-' + id);
    const error = document.getElementById('rename-error-' + id);
    if (row) { row.classList.add('hidden'); row.classList.remove('flex'); }
    if (error) error.classList.add('hidden');
}

async function saveProductName(id) {
    const input = document.getElementById('rename-input-' + id);
    const error = document.getElementById('rename-error-' + id);
    const showError = (msg) => { if (error) { error.textContent = msg; error.classList.remove('hidden'); } };
    const name = input ? input.value.trim() : '';
    if (!name) return showError(currentLang === 'ar' ? 'اسم التصميم مطلوب' : 'A product name is required');
    try {
        const res = await fetch(`${API_BASE}/products/${id}`, {
            method: 'PUT',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) return showError(serverMessage(data) || (currentLang === 'ar' ? 'فشل تعديل الاسم' : 'Rename failed'));
        const title = document.getElementById('product-title-' + id);
        if (title) title.textContent = data.name;
        cancelProductRename(id);
        showToast(currentLang === 'ar' ? 'تم تعديل اسم التصميم' : 'Product renamed', 'success');
    } catch (err) {
        showError(currentLang === 'ar' ? 'فشل الاتصال' : 'Rename failed: network error');
    }
}

document.addEventListener('DOMContentLoaded', async () => {
    if (window.lucide) lucide.createIcons();
    await initApp();
    if (window.lucide) lucide.createIcons();

    // Check for tab parameter in URL
    const urlParams = new URLSearchParams(window.location.search);
    const tabParam = urlParams.get('tab');
    if (tabParam) {
        showTab(tabParam);
    } else if (document.getElementById('tab-workspace')) {
        // A designer landing on their own portal starts at the workspace: what is
        // waiting, what is being made, what is due, and how much they take on.
        showTab('workspace');
    }

    const user = currentUser;
    if (user && user.id) {
        // The chat launcher only exists for a signed-in visitor.
        if (typeof initChat === 'function') initChat();
        // Dashboard specific UI updates
        const remaining = 10 - (user.productsUploadedToday || 0);
        const countDisplay = document.getElementById('upload-count-remaining');
        if (countDisplay) {
            countDisplay.textContent = Math.max(0, remaining);
            // Highlight color based on remaining count
            if (remaining <= 2) {
                countDisplay.parentElement.classList.remove('text-white');
                countDisplay.parentElement.classList.add('text-primary-magenta');
            } else {
                countDisplay.parentElement.classList.remove('text-primary-magenta');
                countDisplay.parentElement.classList.add('text-white');
            }
        }

        // Weekly Limit and Subscription UI
        const weeklyCountDisplay = document.getElementById('weekly-count-display');
        const weeklyLimitDisplay = document.getElementById('weekly-limit-display');
        const tierDisplay = document.getElementById('tier-display');
        const upgradeBtn = document.getElementById('upgrade-btn');

        if (weeklyCountDisplay) weeklyCountDisplay.textContent = user.weeklyUploadCount || 0;
        if (weeklyLimitDisplay) weeklyLimitDisplay.textContent = user.subscription_tier === 'premium' ? '∞' : '7';
        if (tierDisplay) tierDisplay.textContent = user.subscription_tier || 'Free';
        if (upgradeBtn) {
            if (user.subscription_tier === 'premium') upgradeBtn.classList.add('hidden');
            else upgradeBtn.classList.remove('hidden');
        }

        const container = document.getElementById('designer-upload-container');
        if (container && user.role === 'designer') container.classList.remove('hidden');

        // NEW: Add Admin Portal button to sidebar if user is admin
        const sidebarNav = document.querySelector('aside nav ul');
        if (sidebarNav && user.role === 'admin' && !document.getElementById('sidebar-admin-btn')) {
            const li = document.createElement('li');
            li.id = 'sidebar-admin-btn';
            li.innerHTML = `
                <a href="admin-portal.html" class="flex items-center gap-3 w-full text-center px-4 py-3 rounded-xl bg-primary-gold/10 text-primary-gold border border-primary-gold/20 hover:bg-primary-gold/20 transition-all mb-4">
                    <i data-lucide="shield-check" class="w-4 h-4"></i>
                    <span class="text-xs font-bold uppercase">Admin Control Center</span>
                </a>
            `;
            sidebarNav.insertBefore(li, sidebarNav.firstChild);
        }

        document.querySelectorAll('.user-name').forEach(el => el.textContent = user.username || user.name);
        document.querySelectorAll('.user-role-text').forEach(el => el.textContent = user.role);
        
        // NEW: Add Admin Link to Navigation if user is admin
        if (user.role === 'admin') {
            const menu = document.querySelector('.hidden.xl\\:flex.items-center.space-x-8');
            if (menu && !document.getElementById('nav-admin-link')) {
                const adminLink = document.createElement('a');
                adminLink.id = 'nav-admin-link';
                adminLink.href = 'admin-portal.html';
                adminLink.className = 'font-bold text-[10px] uppercase tracking-[0.2em] text-primary-gold hover:text-white transition-colors';
                adminLink.textContent = 'Admin Portal';
                menu.appendChild(adminLink);
            }
        }
        const photoUrl = user.photo ? (user.photo.startsWith('http') ? user.photo : `${API_BASE.replace('/api', '')}${user.photo}`) : 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&q=80&w=200';
        document.querySelectorAll('.user-photo').forEach(img => img.src = photoUrl);

        if (document.getElementById('input-name')) document.getElementById('input-name').value = user.username || user.name || '';
        if (document.getElementById('input-email')) document.getElementById('input-email').value = user.email || '';
        if (document.getElementById('input-phone')) document.getElementById('input-phone').value = user.phone || '';
        if (document.getElementById('input-address')) document.getElementById('input-address').value = user.address || '';
        if (document.getElementById('input-bio')) document.getElementById('input-bio').value = user.bio || '';

        // Call My Inventory rendering if on designer portal
        if (document.getElementById('my-products-list')) {
            renderDesignerInventory();
        }

        const phoneInput = document.getElementById('input-phone');
        if (phoneInput) {
            phoneInput.value = user.phone || '';
            if (user.phone) {
                phoneInput.readOnly = true;
                phoneInput.classList.add('cursor-not-allowed', 'text-gray-500');
            }
        }

        const addressInput = document.getElementById('input-address');
        if (addressInput) {
            addressInput.value = user.address || '';
            if (user.address) {
                addressInput.readOnly = true;
                addressInput.classList.add('cursor-not-allowed', 'text-gray-500');
            }
        }

        const publishBtn = document.querySelector('#upload-modal button[onclick="initializeAsset()"]');
        if (publishBtn) {
            publishBtn.onclick = (e) => {
                e.preventDefault();
                initializeAsset();
            };
        }
    }
    
    // Inventory Search
    const inventorySearch = document.getElementById('inventory-search');
    if (inventorySearch) {
        inventorySearch.addEventListener('input', (e) => {
            renderDesignerInventory(e.target.value);
        });
    }

    // Reveal animations on scroll
    const observerOptions = {
        threshold: 0.1,
        rootMargin: '0px 0px -50px 0px'
    };

    const revealObserver = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
            if (entry.isIntersecting) {
                entry.target.classList.add('active');
                revealObserver.unobserve(entry.target);
            }
        });
    }, observerOptions);

    document.querySelectorAll('.reveal').forEach(el => revealObserver.observe(el));
});

// --- Cart System ---
function getCart() {
    return currentCart || [];
}

function updateCartBadge() {
    const cart = getCart();
    const count = cart.reduce((sum, item) => sum + (item.quantity || 1), 0);
    const badge = document.getElementById('cart-badge');
    if (badge) {
        badge.textContent = count;
        if (count > 0) {
            badge.classList.remove('hidden');
        } else {
            badge.classList.add('hidden');
        }
    }
}

// A piece with no photo must not draw a broken image frame: the frame stays, the
// picture becomes the LUMINA mark, and nothing pretends a photo exists.
const CART_PLACEHOLDER = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='10' fill='%2314110E'/%3E%3Ctext x='32' y='42' font-family='Helvetica' font-size='26' font-weight='bold' text-anchor='middle' fill='%23C9B79C'%3EL%3C/text%3E%3C/svg%3E";
function cartItemImage(item) {
    const raw = item && item.img ? String(item.img) : '';
    if (!raw) return CART_PLACEHOLDER;
    return raw.startsWith('http') ? raw : API_BASE.replace('/api', '') + raw;
}

async function addToCart(id, name, price, img, architect, quantity = 1, size = null, color = null, measurementProfileId = null) {
    if (!currentUser) {
        showToast(currentLang === 'ar' ? 'يجب أن تكون مسجلاً أولاً للقيام بهذا الإجراء' : 'You must be registered first for this action', 'error');
        goToSignIn();
        return;
    }

    try {
        const response = await fetch(`${API_BASE}/cart`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                user_email: currentUser.email,
                product_id: id,
                name,
                price,
                img,
                architect,
                quantity: quantity || 1,
                selected_size: size,
                selected_color: color,
                measurement_profile_id: measurementProfileId || null
            })
        });

        if (response.ok) {
            currentCart = await response.json();
            updateCartBadge();
            showToast(currentLang === 'ar' ? 'تمت إضافة المنتج للعربة' : 'Product added to cart');
        }
    } catch (err) {
        console.error('Add to Cart Error:', err);
    }
}

async function removeFromCart(productId, size, color, sheet) {
    if (!currentUser) return;
    try {
        // A made-to-measure line has no size and no colour: it is identified by the
        // sheet it is cut from. An empty string is not a variant, so it is left out
        // of the query rather than sent as a value nothing can match.
        const query = new URLSearchParams();
        if (size !== undefined && size !== null && size !== '') query.set('size', size);
        if (color !== undefined && color !== null && color !== '') query.set('color', color);
        if (sheet !== undefined && sheet !== null && sheet !== '') query.set('sheet', sheet);
        const suffix = query.toString() ? `?${query.toString()}` : '';
        const response = await fetch(`${API_BASE}/cart/${currentUser.email}/${productId}${suffix}`, {
            method: 'DELETE'
        });
        if (response.ok) {
            currentCart = await response.json();
            updateCartBadge();
            updateCartUI();
        }
    } catch (err) {
        console.error('Remove from Cart Error:', err);
    }
}

async function updateCartUI() {
    const container = document.getElementById('cart-items-container');
    if (!container) return;

    const cart = currentCart;
    const emptyState = document.getElementById('empty-cart');
    const itemsList = document.getElementById('cart-items-list');
    const orderSummary = document.getElementById('order-summary');

    // The header count and the nav badge are read from the same list that is
    // rendered below them. They used to be left at the 0 written into the markup,
    // so a cart with an item in it still said "0 items".
    const itemCount = cart.reduce((sum, item) => sum + (item.quantity || 1), 0);
    const countEl = document.getElementById('cart-count');
    if (countEl) countEl.textContent = itemCount;
    const countLabel = document.getElementById('cart-count-label');
            if (countLabel) countLabel.textContent = uiLang() === 'ar' ? arabicPieces(itemCount) : (itemCount === 1 ? 'item' : 'items');
    updateCartBadge();

    if (cart.length === 0) {
        if (emptyState) emptyState.classList.remove('hidden');
        if (itemsList) itemsList.classList.add('hidden');
        if (orderSummary) orderSummary.classList.add('hidden');
        return;
    }

    if (emptyState) emptyState.classList.add('hidden');
    if (itemsList) itemsList.classList.remove('hidden');
    if (orderSummary) orderSummary.classList.remove('hidden');

    if (itemsList) {
        itemsList.innerHTML = cart.map(item => `
            <div class="glass p-4 md:p-6 rounded-[2rem] border-white/5 flex gap-4 md:gap-6 animate-fade-in">
                <div class="w-20 h-20 md:w-32 md:h-32 rounded-2xl overflow-hidden shrink-0">
                    <img src="${cartItemImage(item)}" class="w-full h-full object-cover">
                </div>
                <div class="flex-1 min-w-0 flex flex-col justify-between py-1">
                    <div class="flex justify-between items-start gap-2">
                        <div>
                            <h4 class="text-xs md:text-lg font-black text-white uppercase tracking-tighter truncate">${item.name}</h4>
                            ${item.architect ? `<p class="text-[8px] md:text-[10px] font-black text-primary-cyan uppercase tracking-widest">${escapeHtml(item.architect)}</p>` : ''}
                        </div>
                        <button onclick="removeFromCart('${item.product_id}', '${item.selected_size || ''}', '${item.selected_color || ''}', '${item.measurement_profile_id || ''}')" class="text-gray-500 hover:text-red-500 transition-colors">
                            <i data-lucide="trash-2" class="w-4 h-4 md:w-5 md:h-5"></i>
                        </button>
                    </div>
                    <div class="flex justify-between items-end mt-2 md:mt-0">
                        <div class="flex flex-col gap-2">
                            <div class="flex items-center glass rounded-lg px-2 py-1 border-white/5">
                                <span class="text-[10px] md:text-xs font-black text-white px-2">${uiText('Qty', 'الكمية')}: ${item.quantity || 1}</span>
                            </div>
                            <div class="flex flex-wrap gap-2">
                                ${item.selected_size ? `<div class="text-[8px] font-black text-primary-cyan uppercase tracking-widest px-2">${uiText('Size', 'المقاس')}: ${item.selected_size}</div>` : ''}
                                ${item.selected_color ? `<div class="text-[8px] font-black text-primary-magenta uppercase tracking-widest px-2">${uiText('Color', 'اللون')}: ${colourName(item.selected_color)}</div>` : ''}
                            </div>
                        </div>
                        <p class="text-sm md:text-xl font-black text-white">${formatPrice(item.price)}</p>
                    </div>
                </div>
            </div>
        `).join('');
    }

    // Update Summary
    const subtotal = (cart || []).reduce((sum, item) => sum + (parseFloat(item.price) * (item.quantity || 1)), 0);
    const shipping = subtotal > 0 && orderConfig ? orderConfig.shipping : 0;
    const tax = orderConfig ? subtotal * orderConfig.taxRate : 0;
    const total = subtotal + shipping + tax;

    const subtotalEl = document.getElementById('summary-subtotal');
    const shippingEl = document.getElementById('summary-shipping');
    const taxEl = document.getElementById('summary-tax');
    const taxLabelEl = document.getElementById('summary-tax-label');
    const totalEl = document.getElementById('summary-total');
    const checkoutBtn = document.getElementById('checkout-btn');

    if (subtotalEl) subtotalEl.textContent = `${formatPrice(subtotal.toFixed(2))}`;
    if (shippingEl) shippingEl.textContent = !orderConfig ? '\u2014' : (shipping === 0 ? uiText('Free', 'مجانًا') : `${formatPrice(shipping.toFixed(2))}`);
    if (taxEl) taxEl.textContent = `${formatPrice(tax.toFixed(2))}`;
    if (taxLabelEl && orderConfig) taxLabelEl.textContent = `${uiText('Tax', 'الضريبة')} (${Math.round(orderConfig.taxRate * 100)}%)`;
    if (totalEl) totalEl.textContent = `${formatPrice(total.toFixed(2))}`;

    // A made-to-measure line is paid in two parts: half before the workshop cuts,
    // half before it ships. The line appears only when one is in the cart, and it
    // says what is taken now rather than adding a second total.
    const depositEl = document.getElementById('summary-deposit');
    if (depositEl) {
        const split = orderDepositSplit(cart, total);
        if (split) {
            depositEl.textContent = currentLang === 'ar'
                ? `${formatPrice(split.deposit)}، و${formatPrice(split.balance)} قبل الشحن`
                : `${formatPrice(split.deposit)} now, ${formatPrice(split.balance)} before it ships`;
            document.getElementById('summary-deposit-row')?.classList.remove('hidden');
        } else {
            document.getElementById('summary-deposit-row')?.classList.add('hidden');
        }
    }
    // No rates, no checkout: the customer is not sent to a total the server may
    // not agree with.
    if (checkoutBtn) checkoutBtn.disabled = cart.length === 0 || !orderConfig;

    if (window.lucide) lucide.createIcons();
}

function checkout() {
    if (!currentUser) {
        showToast(currentLang === 'ar' ? 'يجب أن تكون مسجلاً أولاً' : 'You must be registered first', 'error');
        goToSignIn();
        return;
    }

    if (currentCart.length === 0) return;

    // Open checkout modal first to ensure elements exist
    const modal = document.getElementById('checkout-modal');
    if (modal) modal.classList.remove('hidden');

    const nameInput = document.getElementById('checkout-name');
    const emailInput = document.getElementById('checkout-email');
    const phoneInput = document.getElementById('checkout-phone');
    const addressInput = document.getElementById('checkout-address');

    if (nameInput) nameInput.value = currentUser.username || currentUser.name || '';
    if (emailInput) emailInput.value = currentUser.email || '';
    if (phoneInput) phoneInput.value = currentUser.phone || '';
    if (addressInput) addressInput.value = currentUser.address || '';

    updateCheckoutPaymentNote();
    renderCheckoutItems();
}

// The note under Place Order has to match what the button will actually do on this
// deployment: a test payment that goes through, or an order that charges nothing.
function updateCheckoutPaymentNote() {
    const note = document.getElementById('checkout-payment-note');
    if (!note) return;
    const simulated = !!(orderConfig && orderConfig.simulatedPayment);
    // 9px with wide tracking is an English treatment: it breaks the joins in Arabic and
    // swallows the word spacing. The note keeps the page's own voice in either language.
    note.className = currentLang === 'ar'
        ? 'text-[12px] text-gray-500 font-bold leading-relaxed pt-2 text-right'
        : 'text-[9px] text-gray-500 font-bold uppercase tracking-widest leading-relaxed pt-2';
    note.dir = currentLang === 'ar' ? 'rtl' : 'ltr';
    note.textContent = simulated
        ? (currentLang === 'ar'
            ? 'وضع تجريبي: يُسجَّل هذا الطلب كدفعة تجريبية كاملة، ولا يُخصم أي مبلغ ولا تُطلب أي بطاقة.'
            : 'TEST MODE: this order completes as a test payment. No money is taken, no card is charged, and the order is marked as a test everywhere.')
        : (currentLang === 'ar'
            ? 'الدفع غير مُفعَّل بعد. تسجيل الطلب يحجز القطعة لك ولا يحصّل أي مبلغ، ويظهر في لوحتك كطلب في انتظار الدفع.'
            : 'Payment is not set up yet. Placing the order holds the piece for you and charges nothing. It shows as Pending in your dashboard.');
}

function closeCheckout() {
    const modal = document.getElementById('checkout-modal');
    if (modal) modal.classList.add('hidden');
}

function renderCheckoutItems() {
    const container = document.getElementById('checkout-items');
    if (!container) return;

    container.innerHTML = currentCart.map(item => `
        <div class="flex items-center gap-4 p-4 bg-white/5 rounded-xl border border-white/10">
            <div class="w-16 h-16 rounded-lg overflow-hidden shrink-0">
                <img src="${cartItemImage(item)}" class="w-full h-full object-cover">
            </div>
            <div class="flex-1 min-w-0">
                <h4 class="text-sm ${currentLang === 'ar' ? 'font-black text-white truncate tracking-tighter' : 'font-black text-white truncate uppercase tracking-tighter'}">${item.name}</h4>
                <p class="text-[10px] text-gray-500 font-bold uppercase tracking-widest">${uiText('Qty', 'الكمية')}: ${item.quantity || 1} ${item.selected_size ? `• ${uiText('Size', 'المقاس')}: ${item.selected_size}` : ''}${item.selected_color ? ` • ${uiText('Color', 'اللون')}: ${colourName(item.selected_color)}` : ''}</p>
            </div>
            <span class="text-sm font-black text-primary-cyan">${formatPrice((parseFloat(item.price) * (item.quantity || 1)).toFixed(2))}</span>
        </div>
    `).join('');

    const subtotal = currentCart.reduce((sum, item) => sum + (parseFloat(item.price) * (item.quantity || 1)), 0);
    const shipping = orderConfig ? orderConfig.shipping : 0;
    const tax = orderConfig ? subtotal * orderConfig.taxRate : 0;
    const total = subtotal + shipping + tax;

    const subtotalEl = document.getElementById('checkout-subtotal');
    const shippingEl = document.getElementById('checkout-shipping');
    const taxEl = document.getElementById('checkout-tax');
    const taxLabelEl = document.getElementById('checkout-tax-label');
    const totalEl = document.getElementById('checkout-total');

    if (subtotalEl) subtotalEl.textContent = `${formatPrice(subtotal.toFixed(2))}`;
    if (shippingEl) shippingEl.textContent = !orderConfig ? '\u2014' : `${formatPrice(shipping.toFixed(2))}`;
    if (taxEl) taxEl.textContent = `${formatPrice(tax.toFixed(2))}`;
    if (taxLabelEl && orderConfig) taxLabelEl.textContent = `${uiText('Tax', 'الضريبة')} (${Math.round(orderConfig.taxRate * 100)}%)`;
    if (totalEl) totalEl.textContent = `${formatPrice(total.toFixed(2))}`;
    const split = orderDepositSplit(currentCart, total);
    const splitEl = document.getElementById('checkout-payment-split');
    if (splitEl) {
        splitEl.hidden = !split;
        if (split) {
            document.getElementById('checkout-deposit').textContent = formatPrice(split.deposit);
            document.getElementById('checkout-balance').textContent = formatPrice(split.balance);
        }
    }
}

async function placeOrder() {
    if (!currentUser) {
        showToast(currentLang === 'ar' ? 'يرجى تسجيل الدخول أولاً' : 'Please Sign In First', 'error');
        return;
    }

    const btn = document.getElementById('place-order-btn');
    if (btn && btn.disabled) return;

    const name = document.getElementById('checkout-name').value;
    const email = document.getElementById('checkout-email').value;
    const phone = document.getElementById('checkout-phone').value;
    const address = document.getElementById('checkout-address').value;

    if (!name || !email || !phone || !address) {
        showToast(currentLang === 'ar' ? 'يرجى ملء جميع الحقول' : 'Please fill all shipping details', 'error');
        return;
    }

    if (!orderConfig) {
        showToast(currentLang === 'ar' ? 'تعذر تحميل تكاليف الشحن. أعد تحميل الصفحة.' : 'Shipping rates could not be loaded. Please reload the page.', 'error');
        return;
    }

    // A made-to-measure line without a sheet cannot be cut, so the checkout stops
    // here rather than at the server: the customer goes and measures, then comes
    // back with the cart intact.
    const needsSheet = (currentCart || []).filter(item => item.product_type === 'made_to_measure' && !item.measurement_profile_id);
    if (needsSheet.length > 0) {
        showToast(currentLang === 'ar'
            ? 'فيه قطعة محتاجة ورقة مقاسات قبل الطلب'
            : 'One piece needs your measurements before this order can be placed', 'error');
        window.location.href = 'measure.html';
        return;
    }

    if (btn) {
        btn.disabled = true;
        btn.innerHTML = `
            <div class="flex items-center gap-3">
                <div class="w-4 h-4 border-2 border-black border-t-transparent rounded-full animate-spin"></div>
                <span>${uiText('Placing your order...', 'جارٍ إرسال طلبك...')}</span>
            </div>
        `;
    }

    // No total and no payment method are sent: the server prices the order from
    // the products table and decides the payment state itself.
    const orderPayload = {
        customer_note: (document.getElementById('checkout-note')?.value || '').trim().slice(0, 500),
        shipping: { name, email, phone, address },
        items: currentCart.map(item => ({
            id: item.product_id,
            quantity: item.quantity || 1,
            selected_size: item.selected_size,
            selected_color: item.selected_color,
            // A made-to-measure line carries the sheet it is cut from; the server
            // refuses the order when it is missing.
            measurement_profile_id: item.measurement_profile_id || null
        }))
    };

    try {
        // One switch decides the whole path: with simulated payment on the order
        // goes through the paid pipeline as a marked test payment, otherwise it is
        // stored as pending and nothing is charged.
        const simulated = !!(orderConfig && orderConfig.simulatedPayment);
        const response = await fetch(`${API_BASE}${simulated ? '/orders/simulate-payment' : '/orders'}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(orderPayload)
        });

        const data = await response.json().catch(() => ({}));

        if (response.ok) {
            await clearCart();
            closeCheckout();
            // Both paths end the same way: a box the customer can read and come back to,
            // with the number on it. A toast that scrolls away leaves no record that they
            // ordered anything, and the dashboard it used to jump to says nothing about the
            // order just placed. Nothing navigates underneath the box: it ends the journey.
            showOrderPlaced(data, simulated);
        } else {
            // The server names the failure with a stable code; the page decides how to say
            // it, so nothing here depends on the server's language.
            const failure = new Error(data.error || 'Order failed');
            failure.publicCode = data.code || null;
            failure.params = data.params || null;
            failure.reference = data.reference || null;
            throw failure;
        }
    } catch (err) {
        console.error('Checkout Error:', err);
        // The server's reason (for example a piece that is already sold) is the useful
        // part, but the server writes it in English. An Arabic customer reading
        // "That request could not be accepted." is being told nothing at all, so the
        // order path's own failures are said in Arabic here, and anything else falls
        // back to a sentence that is true whatever went wrong.
        showToast(currentLang === 'ar'
            ? orderErrorMessage(err)
            : (err.message || 'Could not place the order'), 'error');
        // A refusal the customer can undo on their own: the specification they have to
        // approve lives on the piece page, so the page takes them to it instead of
        // leaving them on a checkout that will refuse the same order again.
        if (err && err.publicCode === 'order_spec_unapproved') {
            const needsApproval = (currentCart || []).find((item) => item.product_type === 'made_to_measure');
            if (needsApproval && needsApproval.product_id) {
                setTimeout(function () {
                    window.location.href = 'product-detail.html?id=' + encodeURIComponent(needsApproval.product_id) + '#design-spec-card';
                }, 2600);
            }
        }
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = `<i data-lucide="check-circle" class="w-5 h-5"></i> ${uiText('Place Order', 'تأكيد الطلب')}`;
            if (window.lucide) lucide.createIcons();
        }
    }
}

// What the order endpoint can refuse, said in Arabic. The server sends a code and the
// values that go in the sentence; the wording lives here, in the language the page is
// being read in. The message-matching below only catches a failure that arrives without
// a code, which should not happen on this route any more.
function orderErrorMessage(err) {
    const code = err && err.publicCode;
    const params = (err && err.params) || {};
    const product = params.product ? '«' + params.product + '»' : '';
    switch (code) {
        case 'order_empty_cart': return 'سلتك فارغة، فلا يوجد ما يُطلب.';
        case 'order_missing_shipping': return 'بيانات الشحن ناقصة، فأكملها ثم أرسل الطلب.';
        case 'order_item_invalid': return 'إحدى القطع في السلة لم تعد صالحة، فاحذفها ثم أعد المحاولة.';
        case 'order_product_gone':
            return product
                ? product + ' لم تعد متاحة، فاحذفها من السلة قبل الطلب.'
                : 'إحدى القطع لم تعد موجودة، فاحذفها من السلة قبل الطلب.';
        case 'order_spec_unapproved':
            return 'القطعة دي محتاجة موافقتك على مواصفات التنفيذ قبل الطلب. هنفتحلك صفحتها، واضغط «وافق على النسخة» وبعدها أعد الطلب.';
        case 'order_designer_capacity':
            return 'المصمم وصل للحد الأقصى من القطع اللي بيشتغل عليها دلوقتي. جرّب تاني بعد شوية، أو اختار قطعة من مصمم تاني.';
        case 'measure_sheet_required':
            return 'القطعة دي تُخاط على مقاسك، فتحتاج ورقة قياس أولاً.';
        case 'measure_sheet_not_found':
            return 'لم نجد ورقة القياس اللي القطعة دي محتاجاها، فاختار ورقة تانية أو اعمل واحدة جديدة.';
        case 'measure_sheet_other_account':
            return 'ورقة القياس دي تخص حساباً آخر.';
        case 'measure_sheet_other_garment':
            return 'ورقة القياس دي لنوع ثياب آخر، فاختار الورقة المناسبة للقطعة دي.';
        case 'measure_sheet_unfinished':
            return 'أكمل ورقة القياس وأرسلها أولاً.';
        case 'order_stock_short':
            return product && params.left
                ? 'لم يتبقَّ من ' + product + ' سوى ' + params.left + '، فقلّل الكمية.'
                : 'الكمية المطلوبة أكبر من المتاح، فقلّلها ثم أعد المحاولة.';
        default: break;
    }
    const text = String((err && err.message) || '');
    if (/Order has no items/i.test(text)) return 'سلتك فارغة، فلا يوجد ما يُطلب.';
    if (/Order is missing shipping details/i.test(text)) return 'بيانات الشحن ناقصة، فأكملها ثم أرسل الطلب.';
    let match = text.match(/^"(.+)" is no longer available$/i);
    if (match) return '«' + match[1] + '» لم تعد متاحة، فاحذفها من السلة قبل الطلب.';
    match = text.match(/^"(.+)" has only (\d+) left$/i);
    if (match) return 'لم يتبقَّ من «' + match[1] + '» سوى ' + match[2] + '، فقلّل الكمية.';
    if (/not found/i.test(text)) return 'إحدى القطع لم تعد موجودة، فاحذفها من السلة قبل الطلب.';
    return 'تعذّر إرسال الطلب، ولم يُسجَّل شيء ولم يُخصم أي مبلغ. جرّب مرة أخرى، وإن تكرر الأمر كلّمنا.';
}

// The order is placed, with or without a payment provider behind it. Either way the
// customer gets the number, one sentence about what happens next, and the way back to
// the order in their account. Nothing here may suggest money moved when it did not.
function showOrderPlaced(data, simulated) {
    const modal = document.getElementById('order-success-modal');
    const idEl = document.getElementById('new-order-id');
    if (idEl) {
        idEl.textContent = '#' + (data.order_id || data.id || '');
        // The number is Latin and the page may be Arabic: without isolation the hash
        // jumps to the far end of the line and reads as part of the number's tail.
        idEl.setAttribute('dir', 'ltr');
        idEl.style.unicodeBidi = 'isolate';
    }
    if (!modal) {
        showToast(currentLang === 'ar'
            ? 'دفعة تجريبية: تم تسجيل الطلب ولم يتم خصم أي مبلغ.'
            : 'Test payment: the order was recorded and nothing was charged.', 'success');
        return;
    }
    const banner = document.getElementById('test-payment-banner');
    if (banner) banner.classList.toggle('hidden', !simulated);
    const title = document.getElementById('order-success-title');
    if (title) {
        title.textContent = simulated
            ? (currentLang === 'ar' ? 'تم تسجيل الطلب - دفعة تجريبية' : 'Order recorded - test payment')
            : (currentLang === 'ar' ? 'تم تسجيل طلبك' : 'Your order is recorded');
    }
    const sub = document.getElementById('order-success-subtitle');
    if (sub) {
        sub.className = currentLang === 'ar'
            ? 'text-[13px] text-gray-400 font-bold leading-relaxed'
            : 'text-gray-500 text-xs font-bold uppercase tracking-widest';
        sub.textContent = simulated
            ? (currentLang === 'ar'
                ? 'هذا طلب تجريبي: لم يتم دفع أي مبلغ، ولم يتم خصم أي مبلغ من أي كارت.'
                : 'This is a test order. No money was taken and no card was charged.')
            : (currentLang === 'ar'
                ? 'لم يُخصم أي مبلغ. الدفع غير مُفعَّل بعد، وسنراجع الطلب ونؤكّده معك قبل التنفيذ.'
                : 'Nothing has been charged. Payment is not set up yet, so we will review the order and confirm it with you before it is made.');
    }
    const link = document.getElementById('order-success-link');
    if (link) {
        link.className = currentLang === 'ar'
            ? 'text-[12px] text-gray-500 font-bold leading-relaxed mb-4'
            : 'text-gray-500 text-[10px] font-bold uppercase tracking-widest mb-4';
        link.textContent = currentLang === 'ar'
            ? 'تجد هذا الطلب في حسابك، في قسم طلباتي، ويمكنك متابعته من هناك.'
            : 'This order is in your account, under My Orders, and you can follow it from there.';
    }
    modal.classList.remove('hidden');
    if (window.lucide) lucide.createIcons();
}

function closeOrderSuccess() {
    const modal = document.getElementById('order-success-modal');
    if (modal) modal.classList.add('hidden');
}

async function openOrderTracking() {
    if (!currentUser) {
        showToast(currentLang === 'ar' ? 'يجب أن تكون مسجلاً أولاً' : 'You must be registered first', 'error');
        goToSignIn();
        return;
    }

    await renderOrdersList();
    const modal = document.getElementById('order-tracking-modal');
    if (modal) modal.classList.remove('hidden');
}

function closeOrderTracking() {
    const modal = document.getElementById('order-tracking-modal');
    if (modal) modal.classList.add('hidden');
}

async function renderOrdersList() {
    if (!currentUser) {
        showToast(currentLang === 'ar' ? 'يجب تسجيل الدخول أولاً' : 'Please login first', 'error');
        goToSignIn();
        return;
    }

    const ordersList = document.getElementById('orders-list');
    const noOrders = document.getElementById('no-orders');
    if (!ordersList || !noOrders) return;

    try {
        const response = await fetch(`${API_BASE}/orders/${currentUser.email}`);
        if (!response.ok) throw new Error('Failed to fetch orders');
        const orders = await response.json();

        if (!Array.isArray(orders) || orders.length === 0) {
            ordersList.classList.add('hidden');
            noOrders.classList.remove('hidden');
            return;
        }

        ordersList.classList.remove('hidden');
        noOrders.classList.add('hidden');

        ordersList.innerHTML = orders.map(order => {
            const statusColors = {
                'pending': 'bg-gray-500/10 text-gray-400 border-gray-500/20',
                'processing': 'bg-yellow-500/10 text-yellow-400 border-yellow-500/20',
                'confirmed': 'bg-blue-500/10 text-blue-400 border-blue-500/20',
                'shipped': 'bg-purple-500/10 text-purple-400 border-purple-500/20',
                'delivered': 'bg-green-500/10 text-green-400 border-green-500/20',
                'cancelled': 'bg-red-500/10 text-red-400 border-red-500/20'
            };

            const statusLabels = {
                'pending': currentLang === 'ar' ? 'بانتظار الدفع' : 'Pending payment',
                'processing': currentLang === 'ar' ? 'قيد المعالجة' : 'Processing',
                'confirmed': currentLang === 'ar' ? 'تم التأكيد' : 'Confirmed',
                'shipped': currentLang === 'ar' ? 'تم الشحن' : 'Shipped',
                'delivered': currentLang === 'ar' ? 'تم التوصيل' : 'Delivered',
                'cancelled': currentLang === 'ar' ? 'ملغي' : 'Cancelled'
            };

            const timelineSteps = [
                { key: 'pending', label: currentLang === 'ar' ? 'بانتظار الدفع' : 'Pending payment' },
                { key: 'processing', label: currentLang === 'ar' ? 'قيد المعالجة' : 'Processing' },
                { key: 'confirmed', label: currentLang === 'ar' ? 'تم التأكيد' : 'Confirmed' },
                { key: 'shipped', label: currentLang === 'ar' ? 'تم الشحن' : 'Shipped' },
                { key: 'delivered', label: currentLang === 'ar' ? 'تم التوصيل' : 'Delivered' }
            ];

            const currentIndex = timelineSteps.findIndex(s => s.key === order.status);
            const isCancelled = order.status === 'cancelled';

            return `
                <div class="glass order-track-card min-w-0 p-4 sm:p-6 rounded-[2.5rem] border-white/5 hover:border-primary-cyan/30 transition-all">
                    <div class="flex flex-col md:flex-row justify-between gap-6 mb-6">
                        <div class="space-y-2">
                            <div class="flex min-w-0 flex-wrap items-center gap-2">
                                <h3 class="w-full break-words text-xl font-black uppercase tracking-tighter"><span dir="ltr">#${escapeHtml(order.order_id)}</span></h3>
                                <span class="px-4 py-1 rounded-full text-[10px] font-black uppercase tracking-widest ${statusColors[order.status]}">
                                    ${statusLabels[order.status]}
                                </span>
                                ${Number(order.payment_simulated) === 1 ? `<span class="px-4 py-1 rounded-full text-[10px] font-black uppercase tracking-widest bg-amber-500/10 text-amber-400 border border-amber-500/30">${currentLang === 'ar' ? 'دفعة تجريبية' : 'Test payment'}</span>` : ''}
                            </div>
                            <p class="text-gray-500 text-[10px] font-bold uppercase tracking-widest">
                                ${LuminaDate.dateLong(order.date)}
                            </p>
                        </div>
                        <div class="flex flex-col items-end gap-2">
                            <p class="text-gray-500 text-[10px] font-black uppercase tracking-widest mb-1">Total</p>
                            <p class="text-2xl font-black text-primary-cyan">${formatPrice(parseFloat(order.total_amount).toFixed(2))}</p>
                            ${Number(order.deposit_amount) > 0 ? `
                            <div class="mt-2 space-y-1">
                                <p class="text-[10px] font-black uppercase tracking-widest ${Number(order.deposit_paid) ? 'text-green-400' : 'text-amber-400'}">
                                    ${Number(order.deposit_paid) ? uiText('Deposit paid', 'العربون مدفوع') : uiText('Deposit due', 'العربون مستحق')} ${formatPrice(order.deposit_amount)}
                                </p>
                                <p class="text-[10px] font-black uppercase tracking-widest text-gray-500">${formatPrice(order.balance_amount)} ${uiText('before it ships', 'قبل الشحن')}</p>
                            </div>` : ''}
                            <a href="https://wa.me/201040777944?text=Hello, I have a question about my order #${order.order_id}" target="_blank" class="flex items-center gap-2 px-4 py-2 bg-green-500/10 text-green-400 border border-green-500/20 rounded-xl text-[8px] font-black uppercase tracking-widest hover:bg-green-500/20 transition-all">
                                <i data-lucide="message-circle" class="w-3 h-3"></i>
                                Contact Support
                            </a>
                        </div>
                    </div>

                    <div class="mb-6">
                        <p class="text-[10px] font-black uppercase tracking-widest text-gray-500 mb-3">${currentLang === 'ar' ? 'العناصر المطلوبة' : 'Order Items'}</p>
                        <div class="flex flex-wrap gap-3">
                            ${order.items.map(item => `
                                <div class="flex items-center gap-3 min-w-0 max-w-full px-4 py-3 rounded-2xl border order-track-item">
                                    <div class="flex min-w-0 flex-col gap-1">
                                        <span class="break-words text-[11px] font-black uppercase tracking-tight">${escapeHtml(garmentLabel(item.product_name))}</span>
                                        <div class="flex flex-wrap items-center gap-3">
                                            ${item.selected_size ? `<span class="text-[8px] font-black text-primary-cyan uppercase tracking-widest flex items-center gap-1"><i data-lucide="ruler" class="w-2.5 h-2.5"></i> ${escapeHtml(item.selected_size)}</span>` : ''}
                                            ${item.selected_color ? `<span class="text-[8px] font-black text-primary-gold uppercase tracking-widest flex items-center gap-1"><i data-lucide="palette" class="w-2.5 h-2.5"></i> ${escapeHtml(colourName(item.selected_color))}</span>` : ''}
                                        </div>
                                    </div>
                                    <div class="w-px h-6 shrink-0 border-l"></div>
                                    <span class="text-[10px] font-black text-gray-500 shrink-0">x${Number(item.quantity) || 0}</span>
                                </div>
                            `).join('')}
                        </div>
                    </div>

                    ${!isCancelled ? `
                    <div>
                        <p class="text-[10px] font-black uppercase tracking-widest text-gray-500 mb-6">${currentLang === 'ar' ? 'تتبع الطلب' : 'Order Timeline'}</p>
                        <ol class="order-track-timeline" aria-label="Order timeline">
                            ${timelineSteps.map((step, idx) => {
                                const isCompleted = idx <= currentIndex;
                                const isCurrent = idx === currentIndex;
                                return `
                                    <li class="order-track-step${isCompleted ? ' is-complete' : ''}" ${isCurrent ? 'aria-current="step"' : ''}>
                                        <span class="order-track-dot" aria-hidden="true">
                                            ${isCompleted ? '<i data-lucide="check" class="w-4 h-4"></i>' : idx + 1}
                                        </span>
                                        <span>${step.label}</span>
                                    </li>
                                `;
                            }).join('')}
                        </ol>
                    </div>
                    ` : ''}
                </div>
            `;
        }).join('');
    } catch (err) {
        console.error('Fetch Orders Error:', err);
    }

    if (window.lucide) lucide.createIcons();
}

async function clearCart() {
    if (!currentUser) return;
    try {
        await fetch(`${API_BASE}/cart/${currentUser.email}`, { method: 'DELETE' });
        currentCart = [];
        updateCartBadge();
        updateCartUI();
    } catch (err) {
        console.error('Clear Cart Error:', err);
    }
}

async function deleteProduct(id) {
    if (!confirm('Are you sure you want to terminate this asset?')) return;
    if (!currentUser) return;
    try {
        const res = await fetch(`${API_BASE}/products/${id}?email=${currentUser.email}`, { method: 'DELETE' });
        if (res.ok) {
            showToast(currentLang === 'ar' ? 'تم حذف المنتج' : 'Asset Terminated', 'success');
            if (typeof renderDesignerInventory === 'function') {
                renderDesignerInventory();
            } else {
                location.reload();
            }
        } else {
            const error = await res.json();
            showToast(serverMessage(error) || (currentLang === 'ar' ? 'فشل الحذف' : 'Delete failed'), 'error');
        }
    } catch (err) {
        console.error('Delete Error:', err);
    }
}

// The home page used to print invented numbers (50K+ designers, 120K syntheses,
// 98% precision). These are the counts the site actually has.
// --- CHAT ---
// One panel for the customer and the designer. What each may see is decided by the
// server; this only draws the list and the thread it is given.
let chatState = { open: false, conversationId: null, conversations: [], pollTimer: null, lastAlertedMessageId: 0 };

function chatEl(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined) el.textContent = text;
    return el;
}

// The panel is a column: a header, a list that scrolls, and a composer pinned under it.
// On a phone that needs three things a fixed height does not give: a list that is allowed
// to shrink (min-height:0, or it pushes the composer off screen), a height that follows the
// browser bar (dvh, not vh), and room at the bottom for the home indicator.
function ensureChatCss() {
    if (document.getElementById('lumina-chat-css')) return;
    const style = document.createElement('style');
    style.id = 'lumina-chat-css';
    style.textContent =
        // Above the tour's help button, which otherwise floats over the Send button.
        '#lumina-chat-panel{z-index:401;height:100vh;height:100dvh;max-height:100vh;max-height:100dvh;}' +
        '#lumina-chat-body{flex:1 1 auto;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch;}' +
        '#lumina-chat-compose{flex:0 0 auto;padding-bottom:calc(0.75rem + env(safe-area-inset-bottom,0px));}' +
        '@media (min-width:640px){#lumina-chat-panel{height:560px;max-height:560px;padding-bottom:0;}' +
        '#lumina-chat-compose{padding-bottom:0.75rem;}}';
    document.head.appendChild(style);
}

function ensureChatDom() {
    if (document.getElementById('lumina-chat-launcher')) return;
    ensureChatCss();
    const launcher = chatEl('button', 'fixed z-[90] bottom-5 right-5 w-14 h-14 rounded-full bg-primary-cyan text-black font-black shadow-2xl flex items-center justify-center', '');
    launcher.id = 'lumina-chat-launcher';
    launcher.setAttribute('aria-label', 'Messages');
    launcher.innerHTML = '<i data-lucide="message-circle" class="w-6 h-6"></i>';
    launcher.style.display = 'none';
    launcher.onclick = function () { toggleChatPanel(); };
    const badge = chatEl('span', 'absolute -top-1 -right-1 min-w-5 h-5 px-1 rounded-full bg-primary-magenta text-white text-[10px] font-black flex items-center justify-center', '');
    badge.id = 'lumina-chat-badge';
    badge.style.display = 'none';
    launcher.appendChild(badge);

    const panel = chatEl('div', 'fixed z-[121] inset-0 sm:inset-auto sm:bottom-24 sm:right-5 sm:w-[380px] sm:h-[560px] bg-dark-bg border border-white/10 sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden');
    panel.id = 'lumina-chat-panel';
    panel.style.display = 'none';
    panel.innerHTML = '<div class="flex items-center justify-between px-5 py-4 border-b border-white/10">' +
        '<span class="text-[11px] font-black uppercase tracking-widest text-white">Messages</span>' +
        '<button id="lumina-chat-close" class="text-gray-400 hover:text-white text-xs font-black uppercase tracking-widest">Close</button></div>' +
        '<div id="lumina-chat-body" class="flex-1 overflow-y-auto p-4 space-y-3"></div>' +
        '<div id="lumina-chat-compose" class="border-t border-white/10 p-3 space-y-2" style="display:none">' +
        '<textarea id="lumina-chat-input" rows="2" placeholder="Write a message" class="w-full bg-white/5 border border-white/10 rounded-xl py-2 px-3 text-sm text-white outline-none focus:border-primary-cyan/40 resize-none"></textarea>' +
        '<button id="lumina-chat-send" class="w-full bg-primary-cyan text-black py-2 rounded-xl text-[10px] font-black uppercase tracking-widest">Send</button>' +
        '</div>';
    document.body.appendChild(launcher);
    document.body.appendChild(panel);

    document.getElementById('lumina-chat-close').onclick = function () { toggleChatPanel(false); };
    document.getElementById('lumina-chat-send').onclick = sendChatMessage;
    document.getElementById('lumina-chat-input').addEventListener('keydown', function (e) {
        if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendChatMessage(); }
    });
    if (window.lucide) lucide.createIcons();
}

function toggleChatPanel(force) {
    const panel = document.getElementById('lumina-chat-panel');
    if (!panel) return;
    const next = typeof force === 'boolean' ? force : panel.style.display === 'none';
    panel.style.display = next ? 'flex' : 'none';
    chatState.open = next;
    if (next) {
        askNotificationPermissionOnce();
        renderChatList();
    } else {
        stopChatPolling();
        chatState.conversationId = null;
    }
}

async function refreshChatUnread() {
    try {
        const res = await fetch(`${API_BASE}/chat/unread`, { credentials: 'include' });
        if (!res.ok) return;
        const data = await res.json();
        const badge = document.getElementById('lumina-chat-badge');
        if (badge) {
            badge.textContent = data.unread > 99 ? '99+' : String(data.unread);
            badge.style.display = data.unread > 0 ? 'flex' : 'none';
        }
        // Every message the customer has not been told about yet gets a toast, the
        // very first one included. The last one announced is remembered per browser,
        // so a message already announced is never announced again, and one that
        // arrived while the panel was open is not announced at all.
        const latest = data.latest;
        const seen = Number(chatState.lastAlertedMessageId) || 0;
        if (latest && Number(latest.id) > seen) {
            chatState.lastAlertedMessageId = Number(latest.id);
            try { localStorage.setItem('lumina_chat_last_alert', String(latest.id)); } catch (err) { /* private mode */ }
            if (!chatState.open) {
                const who = latest.sender_name || 'Someone';
                var newMsgLabel = (window.LuminaI18n ? window.LuminaI18n.text('New message from ', 'رسالة جديدة من ') : 'New message from ');
                showToast(newMsgLabel + who, 'info');
                showBrowserNotification(newMsgLabel + who, latest.body);
            }
        }
    } catch (err) { /* a quiet badge is not worth an error */ }
}

/* ---------- notifications ---------- */

// Asked once, on the first message someone sends, and never again if they say no.
function askNotificationPermissionOnce() {
    try {
        if (!('Notification' in window) || Notification.permission !== 'default') return;
        if (localStorage.getItem('lumina_notify_asked')) return;
        localStorage.setItem('lumina_notify_asked', '1');
        Notification.requestPermission().catch(function () {});
    } catch (err) { /* the site works without it */ }
}

function showBrowserNotification(title, body) {
    try {
        if (!('Notification' in window) || Notification.permission !== 'granted') return;
        new Notification(title, { body: String(body || '').slice(0, 140), tag: 'lumina-chat' });
    } catch (err) { /* a blocked notification is not an error worth showing */ }
}

async function renderChatList() {
    const body = document.getElementById('lumina-chat-body');
    const compose = document.getElementById('lumina-chat-compose');
    if (!body) return;
    compose.style.display = 'none';
    body.innerHTML = '<p class="text-[10px] font-black uppercase tracking-widest text-gray-500">Loading…</p>';
    try {
        const res = await fetch(`${API_BASE}/chat/conversations`, { credentials: 'include' });
        if (!res.ok) { body.innerHTML = '<p class="text-[10px] font-black uppercase tracking-widest text-red-400">Could not load your messages</p>'; return; }
        const conversations = await res.json();
        chatState.conversations = conversations;
        if (!conversations.length) {
            body.innerHTML = '<p class="text-[10px] font-black uppercase tracking-widest text-gray-500">No conversations yet. Contact a designer from a product page to start one.</p>';
            return;
        }
        body.innerHTML = '';
        conversations.forEach(function (c) {
            const other = (currentUser && String(currentUser.email).toLowerCase() === String(c.customer_email).toLowerCase()) ? c.designer_name : (c.kind === 'admin_designer' ? c.designer_name : c.customer_name);
            const row = chatEl('button', 'w-full text-left p-3 rounded-xl bg-white/5 border border-white/10 hover:border-primary-cyan/40');
            row.innerHTML = '<div class="flex items-center justify-between gap-2"><span class="text-[11px] font-black uppercase tracking-widest text-white truncate">' + escapeHtml(other || 'Conversation') + '</span>' +
                (c.unread ? '<span class="px-2 py-0.5 rounded-full bg-primary-magenta text-white text-[9px] font-black">' + c.unread + '</span>' : '') + '</div>' +
                '<p class="text-[10px] text-gray-400 truncate mt-1">' + escapeHtml(c.last_message || 'No messages yet') + '</p>';
            row.onclick = function () { openChatThread(c.id); };
            body.appendChild(row);
        });
    } catch (err) {
        body.innerHTML = '<p class="text-[10px] font-black uppercase tracking-widest text-red-400">Could not load your messages</p>';
    }
}

/* ---------- chat: the thread itself ---------- */

function chatTimeLabel(value) {
    const d = new Date(value);
    if (isNaN(d.getTime())) return '';
    return LuminaDate.time(d);
}

function chatDayLabel(value) {
    const d = new Date(value);
    if (isNaN(d.getTime())) return '';
    const today = new Date();
    const yesterday = new Date(today.getTime() - 86400000);
    const sameDay = function (a, b) {
        return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
    };
    if (sameDay(d, today)) return 'Today';
    if (sameDay(d, yesterday)) return 'Yesterday';
    return LuminaDate.dateLong(d);
}

// Polling runs only while a thread is open on screen.
function stopChatPolling() {
    if (chatState.pollTimer) {
        clearInterval(chatState.pollTimer);
        chatState.pollTimer = null;
    }
}

function chatOtherName(conversation) {
    if (!conversation) return 'Conversation';
    const mine = currentUser ? String(currentUser.email || '').toLowerCase() : '';
    if (conversation.kind === 'admin_designer') return conversation.designer_name || 'Designer';
    return String(conversation.customer_email || '').toLowerCase() === mine
        ? (conversation.designer_name || 'Designer')
        : (conversation.customer_name || 'Customer');
}

function renderThreadMessages(data) {
    const body = document.getElementById('lumina-chat-body');
    if (!body) return;
    const wasAtBottom = body.scrollHeight - body.scrollTop - body.clientHeight < 80;
    body.innerHTML = '';

    const back = chatEl('button', 'text-[9px] font-black uppercase tracking-widest text-gray-400 mb-2', '← All messages');
    back.onclick = function () { stopChatPolling(); renderChatList(); };
    body.appendChild(back);

    const title = chatEl('p', 'text-[11px] font-black uppercase tracking-widest text-white mb-3', escapeHtml(chatOtherName(data.conversation)));
    body.appendChild(title);

    if (!data.messages.length) {
        body.appendChild(chatEl('p', 'text-[10px] font-black uppercase tracking-widest text-gray-500', 'No messages yet. Say hello.'));
    }

    let lastDay = null;
    data.messages.forEach(function (m) {
        const day = chatDayLabel(m.created_at);
        if (day && day !== lastDay) {
            lastDay = day;
            const sep = chatEl('div', 'flex items-center gap-3 my-3');
            sep.innerHTML = '<span class="h-px flex-1 bg-white/10"></span>' +
                '<span class="text-[8px] font-black uppercase tracking-widest text-gray-500">' + escapeHtml(day) + '</span>' +
                '<span class="h-px flex-1 bg-white/10"></span>';
            body.appendChild(sep);
        }
        const mine = currentUser && String(m.sender_email || '').toLowerCase() === String(currentUser.email || '').toLowerCase();
        const who = m.sender_role === 'admin' ? 'LUMINA' : (m.sender_name || m.sender_email || '');
        const wrap = chatEl('div', 'flex flex-col mb-2 ' + (mine ? 'items-end' : 'items-start'));
        const bubble = chatEl('div', 'max-w-[80%] rounded-2xl px-3 py-2 text-[12px] leading-relaxed ' + (mine ? 'bg-primary-cyan text-black' : 'bg-white/10 text-white'));
        // The sender's name and time, and on your own message whether it has been read.
        bubble.innerHTML = (mine ? '' : '<div class="text-[8px] font-black uppercase tracking-widest opacity-70 mb-1">' + escapeHtml(who) + '</div>') +
            '<div class="whitespace-pre-wrap">' + escapeHtml(m.body) + '</div>' +
            '<div class="text-[8px] opacity-60 mt-1">' + escapeHtml(chatTimeLabel(m.created_at)) +
            (mine ? ' · ' + (m.read_at ? 'Read' : 'Sent') : '') + '</div>';
        wrap.appendChild(bubble);
        body.appendChild(wrap);
    });

    if (wasAtBottom) body.scrollTop = body.scrollHeight;
}

async function loadChatThread(conversationId) {
    const body = document.getElementById('lumina-chat-body');
    const compose = document.getElementById('lumina-chat-compose');
    const res = await fetch(`${API_BASE}/chat/conversations/${conversationId}/messages`, { credentials: 'include' });
    if (!res.ok) {
        if (body) body.innerHTML = '<p class="text-[10px] font-black uppercase tracking-widest text-red-400">This conversation is not yours</p>';
        return false;
    }
    const data = await res.json();
    renderThreadMessages(data);
    if (compose) compose.style.display = 'block';
    refreshChatUnread();
    return true;
}

async function openChatThread(conversationId) {
    const body = document.getElementById('lumina-chat-body');
    chatState.conversationId = conversationId;
    stopChatPolling();
    if (body) body.innerHTML = '<p class="text-[10px] font-black uppercase tracking-widest text-gray-500">Loading…</p>';
    try {
        const ok = await loadChatThread(conversationId);
        if (!ok) return;
    } catch (err) {
        if (body) body.innerHTML = '<p class="text-[10px] font-black uppercase tracking-widest text-red-400">Could not load this conversation</p>';
        return;
    }
    // New messages arrive without a refresh while the thread is open, and polling
    // stops as soon as the panel or the thread closes.
    chatState.pollTimer = setInterval(function () {
        if (!chatState.open || !chatState.conversationId) { stopChatPolling(); return; }
        loadChatThread(chatState.conversationId).catch(function () {});
    }, 4000);
}

async function sendChatMessage() {
    const input = document.getElementById('lumina-chat-input');
    const text = (input.value || '').trim();
    if (!text || !chatState.conversationId) return;
    input.value = '';
    askNotificationPermissionOnce();
    try {
        const res = await fetch(`${API_BASE}/chat/conversations/${chatState.conversationId}/messages`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ body: text })
        });
        if (!res.ok) { showToast('Message not sent', 'error'); return; }
        await loadChatThread(chatState.conversationId);
    } catch (err) {
        showToast('Message not sent', 'error');
    }
}

// Called from a product page when the customer picks a designer.
async function openChatWithDesigner(designerId, designerName) {
    // A visitor who is not signed in has no conversation to open. Opening the panel
    // anyway answered "could not load your messages" and "authentication required",
    // which tells them nothing; ask them to sign in instead.
    if (!currentUser) {
        try {
            const res = await fetch(`${API_BASE}/auth/profile`, { credentials: 'include' });
            if (res.ok) currentUser = await res.json();
        } catch (err) { /* falls through to the sign-in prompt */ }
    }
    if (!currentUser) {
        showToast('Sign in to message the designer', 'info');
        goToSignIn();
        return;
    }
    ensureChatDom();
    toggleChatPanel(true);
    try {
        // An administrator has a direct thread with each designer rather than a
        // customer thread, so the same button opens the conversation they can
        // actually use. Without this it answered "an administrator opens a direct
        // thread with the designer" and went nowhere.
        const payload = { designerId: designerId };
        if (currentUser && currentUser.role === 'admin') payload.kind = 'admin_designer';
        const res = await fetch(`${API_BASE}/chat/conversations`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify(payload)
        });
        const data = await res.json().catch(function () { return {}; });
        if (!res.ok) { showToast(serverMessage(data) || 'Could not open the conversation', 'error'); return; }
        await openChatThread(data.id);
    } catch (err) {
        showToast('Could not open the conversation', 'error');
    }
}

async function initChat() {
    if (!currentUser) return;
    ensureChatDom();
    const launcher = document.getElementById('lumina-chat-launcher');
    if (launcher) launcher.style.display = 'flex';
    await refreshChatUnread();
    setInterval(refreshChatUnread, 15000);
}

document.addEventListener('DOMContentLoaded', function () { populateStoreStats(); });

// A storefront that leads with "we have three pieces" reads as an empty shop, and a
// padded number would be a lie. The row stays hidden until the catalogue is worth
// showing, and this is the one place to change that.
const STOREFRONT_STATS_MIN_PIECES = 10;

async function populateStoreStats() {
    const designersEl = document.getElementById('stat-designers');
    const piecesEl = document.getElementById('stat-pieces');
    const rowEl = document.getElementById('store-stats');
    if (!designersEl && !piecesEl) return;
    try {
        const [designersRes, productsRes] = await Promise.all([
            fetch(`${API_BASE}/designers`),
            fetch(`${API_BASE}/products`)
        ]);
        const designers = designersRes.ok ? await designersRes.json() : [];
        const products = productsRes.ok ? await productsRes.json() : [];
        if (designersEl && Array.isArray(designers)) {
            designersEl.textContent = String(designers.length);
            const label = document.getElementById('stat-designers-label');
            if (label) label.textContent = designers.length === 1 ? 'Designer' : 'Designers';
        }
        if (piecesEl && Array.isArray(products)) {
            piecesEl.textContent = String(products.length);
            const label = document.getElementById('stat-pieces-label');
            if (label) label.textContent = products.length === 1 ? 'Piece' : 'Pieces';
        }
        if (rowEl && Array.isArray(products)) {
            rowEl.style.display = products.length >= STOREFRONT_STATS_MIN_PIECES ? 'grid' : 'none';
        }
    } catch (err) {
        console.error('Store stats error:', err);
        if (designersEl) designersEl.textContent = '—';
        if (piecesEl) piecesEl.textContent = '—';
    }
}

async function renderOrdersInDashboard() {
    const container = document.getElementById('orders-list-dashboard');
    if (!container || !currentUser) return;

    container.innerHTML = '<div class="py-20 text-center"><div class="w-8 h-8 border-4 border-primary-cyan border-t-transparent rounded-full animate-spin mx-auto mb-4"></div><p class="text-[10px] font-black text-gray-500 uppercase tracking-widest">Loading your orders...</p></div>';

    try {
        const response = await fetch(`${API_BASE}/orders/${currentUser.email}`);
        const orders = await response.json();

        if (orders.length === 0) {
            container.innerHTML = '<div class="py-20 text-center text-gray-500 font-black uppercase text-[10px] tracking-widest">No transaction records found.</div>';
            return;
        }

        container.innerHTML = orders.map(order => `
            <div class="order-card glass p-8 rounded-[3rem] border border-white/5 space-y-6">
                <div class="flex items-start justify-between gap-3">
                    <a href="order.html?id=${order.id}" class="text-base md:text-xl font-black tracking-tighter text-white hover:text-primary-cyan transition-colors whitespace-nowrap" dir="ltr">#${order.order_id}</a>
                    <span class="shrink-0 px-3 py-1.5 rounded-full text-[8px] font-black uppercase tracking-widest ${order.status === 'delivered' ? 'bg-green-500/10 text-green-500' : 'bg-primary-cyan/10 text-primary-cyan border border-primary-cyan/20'}">
                        ${escapeHtml(typeof orderStatusLabel === 'function' ? orderStatusLabel(order.status) : order.status)}
                    </span>
                </div>
                <div class="flex flex-wrap items-center gap-x-4 gap-y-2">
                    <span class="text-[11px] font-bold text-gray-500">${LuminaDate.dateLong(order.created_at)}</span>
                    <span class="text-lg md:text-2xl font-black text-white whitespace-nowrap">${formatPrice(order.total_amount)}</span>
                    ${Number(order.payment_simulated) === 1 ? `<span class="px-3 py-1 rounded-full text-[8px] font-black uppercase tracking-widest bg-amber-500/10 text-amber-400 border border-amber-500/20">${currentLang === 'ar' ? 'دفعة تجريبية' : 'Test payment'}</span>` : ''}
                    ${Number(order.deposit_amount) > 0 ? `<span class="text-[10px] font-black uppercase tracking-widest ${Number(order.deposit_paid) ? 'text-green-400' : 'text-amber-400'}">${Number(order.deposit_paid) ? (currentLang === 'ar' ? 'تم دفع العربون' : 'Deposit paid') : (currentLang === 'ar' ? 'العربون مستحق' : 'Deposit due')}</span>
                    <span class="text-[10px] font-black uppercase tracking-widest text-gray-500">${formatPrice(order.balance_amount)} ${currentLang === 'ar' ? 'قبل الشحن' : 'before it ships'}</span>` : ''}
                </div>
                <div class="flex flex-wrap gap-3 pt-4 border-t border-white/5">
                    ${order.items.map(item => `
                        <div class="flex flex-col gap-1.5 px-5 py-3 bg-white/5 rounded-2xl border border-white/5 group/item">
                            <div class="flex items-center gap-3">
                                <span class="text-[10px] font-black uppercase text-white tracking-tighter">${escapeHtml(garmentLabel(item.product_name))}</span>
                                <span class="w-px h-3 bg-white/10"></span>
                                <span class="text-[9px] font-bold text-primary-cyan">x${item.quantity}</span>
                            </div>
                            <div class="flex items-center gap-3">
                                ${item.selected_size ? `<span class="text-[7px] font-black text-primary-magenta uppercase tracking-widest flex items-center gap-1"><i data-lucide="ruler" class="w-2.5 h-2.5"></i> ${item.selected_size}</span>` : ''}
                                ${item.selected_color ? `<span class="text-[7px] font-black text-primary-gold uppercase tracking-widest flex items-center gap-1"><i data-lucide="palette" class="w-2.5 h-2.5"></i> ${escapeHtml(colourName(item.selected_color))}</span>` : ''}
                            </div>
                            <p class="text-[8px] font-black uppercase tracking-widest ${String(order.status || '').toLowerCase() === 'cancelled' ? 'text-red-400' : (item.production_stage === 'shipped' ? 'text-green-400' : 'text-gray-400')}">${escapeHtml(String(order.status || '').toLowerCase() === 'cancelled'
                                ? (currentLang === 'ar' ? 'ملغي — ' : 'Cancelled — ') + cancelledStopPhrase(item.production_stage)
                                : (typeof stageLabel === 'function' ? stageLabel(item.production_stage) : ''))}</p>
                        </div>
                    `).join('')}
                </div>
                ${(() => {
                    const ranks = { '': 0, in_production: 1, quality_check: 2, delivery: 3, shipped: 3, delivered: 4 };
                    let stage = '';
                    order.items.forEach(item => {
                        const key = String(item.production_stage || '');
                        if ((ranks[key] || 0) > (ranks[stage] || 0)) stage = key;
                    });
                    const moved = order.items.map(item => item.stage_updated_at).filter(Boolean).sort().pop();
                    // A cancelled order must not read as live work. The stage it reached is
                    // still true and stays in the record, so the customer is told both: that
                    // the order is cancelled, and where it stopped.
                    const cancelledOrder = String(order.status || '').toLowerCase() === 'cancelled';
                    const stageWords = stage ? (typeof stageLabel === 'function' ? stageLabel(stage) : stage) : (currentLang === 'ar' ? 'لم يبدأ التنفيذ' : 'Not started');
                    const now = cancelledOrder
                        ? (currentLang === 'ar' ? 'الطلب ملغي — ' : 'Order cancelled — ') + cancelledStopPhrase(stage)
                        : stageWords;
                    const next = stage
                        ? (currentLang === 'ar' ? 'نتابعها ونبلغك عند أي تغيير.' : 'We follow it and tell you when it changes.')
                        : (currentLang === 'ar' ? 'لن يبدأ التنفيذ قبل تأكيد الطلب.' : 'Work starts once the order is confirmed.');
                    const foot = moved
                        ? (currentLang === 'ar' ? 'آخر حركة: ' : 'Last moved: ') + LuminaDate.dateTimeLong(moved)
                        : (cancelledOrder ? (currentLang === 'ar' ? 'الطلب ملغي، والمرحلة التي وصل إليها محفوظة في سجله.' : 'The order is cancelled; the stage it reached stays in its record.') : next);
                    return '<div class="rounded-2xl bg-white/5 border border-white/5 px-4 py-3 space-y-1">'
                        + '<p class="text-[9px] font-black uppercase tracking-widest text-gray-500">' + (currentLang === 'ar' ? 'المرحلة الحالية' : 'Where it is now') + '</p>'
                        + '<p class="text-[13px] font-black text-white">' + escapeHtml(now) + '</p>'
                        + '<p class="text-[10px] font-bold text-gray-500">' + escapeHtml(foot) + '</p>'
                        + '</div>';
                })()}
                <div class="pt-4 border-t border-white/5 space-y-3">
                    <button type="button" class="text-[9px] font-black uppercase tracking-[0.2em] text-primary-cyan" data-breakdown="${order.id}">
                        ${currentLang === 'ar' ? 'كيف يتكوّن السعر' : 'How this price is made'}
                    </button>
                    <div id="breakdown-${order.id}" class="hidden mt-3 space-y-1"></div>
                    ${order.items.map(item => `
                    <button type="button" class="block text-[9px] font-black uppercase tracking-[0.2em] text-primary-cyan" data-quotation="${item.id}">
                        ${currentLang === 'ar' ? 'عرض السعر' : 'The quotation'} · ${escapeHtml(garmentLabel(item.product_name))}
                    </button>
                    <div id="quote-cust-${item.id}" class="hidden mt-2 space-y-1"></div>
                    <button type="button" class="block text-[9px] font-black uppercase tracking-[0.2em] text-gray-400" data-substitution="${item.id}">
                        ${currentLang === 'ar' ? 'تغيير القماش' : 'A change of fabric'} · ${escapeHtml(garmentLabel(item.product_name))}
                    </button>
                    <div id="sub-cust-${item.id}" class="hidden mt-2 space-y-1"></div>
                    <button type="button" class="block text-[9px] font-black uppercase tracking-[0.2em] text-green-400" data-quality-cust="${item.id}">
                        ${currentLang === 'ar' ? 'سجل الجودة' : 'The quality record'} · ${escapeHtml(garmentLabel(item.product_name))}
                    </button>
                    <div id="qual-cust-${item.id}" class="hidden mt-2 space-y-1"></div>
                    `).join('')}
                    <a href="order.html?id=${order.id}" class="block text-[9px] font-black uppercase tracking-[0.2em] text-primary-gold">
                        ${currentLang === 'ar' ? 'افتح سجل الطلب كامل' : 'Open the full record'}
                    </a>
                    <button type="button" class="block text-[9px] font-black uppercase tracking-[0.2em] text-primary-gold" data-record="${order.id}">
                        ${currentLang === 'ar' ? 'سجل هذا الطلب' : 'The record of this order'}
                    </button>
                    <div id="record-${order.id}" class="hidden mt-2 space-y-1"></div>
                    ${order.status === 'cancelled' ? '' : `
                    <button type="button" class="block text-[9px] font-black uppercase tracking-[0.2em] text-gray-500" data-cancel-request="${order.id}">
                        ${currentLang === 'ar' ? 'طلب إلغاء الطلب' : 'Ask to cancel this order'}
                    </button>
                    <div id="cancel-${order.id}" class="hidden mt-2"></div>`}
                </div>
            </div>
        `).join('');
    } catch (err) {
        container.innerHTML = '<div class="py-20 text-center text-red-500 font-black uppercase text-[10px] tracking-widest">Could not load the data.</div>';
    }
}

// The customer's own view of how a price is made: design, materials, making and
// delivery, adding up to their total. Supplier, unit cost and margin are not in this
// response at all, so there is nothing here to leak.
document.addEventListener('click', async function (event) {
    var button = event.target && event.target.closest ? event.target.closest('[data-breakdown]') : null;
    if (!button) return;
    var orderId = button.getAttribute('data-breakdown');
    var host = document.getElementById('breakdown-' + orderId);
    if (!host) return;
    if (!host.classList.contains('hidden')) { host.classList.add('hidden'); return; }
    host.classList.remove('hidden');
    host.innerHTML = '<p class="text-[9px] font-black uppercase tracking-widest text-gray-500">' + (currentLang === 'ar' ? 'جارٍ الحساب...' : 'Working it out...') + '</p>';
    try {
        var res = await fetch(API_BASE + '/orders/' + encodeURIComponent(orderId) + '/breakdown', { credentials: 'include' });
        var data = await res.json();
        if (!res.ok) throw new Error(serverMessage(data) || 'Could not read the breakdown');
        var items = data.items || [];
        if (!items.length) {
            host.innerHTML = '<p class="text-[10px] font-bold text-gray-500">' + (currentLang === 'ar' ? 'لا يوجد تفصيل سعري على هذا الطلب.' : 'No price breakdown on this order.') + '</p>';
            return;
        }
        host.innerHTML = items.map(function (item) {
            if (item.state !== 'estimated' || !item.customer) {
                return '<p class="text-[10px] font-bold text-amber-400">' + (currentLang === 'ar' ? 'السعر عند الطلب' : 'Price on request') + ' — ' + escapeHtml(item.reason || '') + '</p>';
            }
            var rows = (item.customer.lines || []).map(function (line) {
                var label = currentLang === 'ar' ? (line.label_ar || line.label_en) : line.label_en;
                return '<div class="flex justify-between text-[10px] font-bold text-gray-400"><span>' + escapeHtml(label) + '</span><span>' + formatPrice(line.amount) + '</span></div>';
            }).join('');
            return rows + '<div class="flex justify-between text-[11px] font-black text-white pt-2 border-t border-white/10"><span>' +
                (currentLang === 'ar' ? 'الإجمالي' : 'Total') + '</span><span>' + formatPrice(item.customer.total) + '</span></div>';
        }).join('<div class="h-3"></div>');
    } catch (err) {
        host.innerHTML = '<p class="text-[10px] font-bold text-red-400">' + escapeHtml(err.message || 'Could not read the breakdown') + '</p>';
    }
});

// The customer's own record of the order: what was agreed, and what has happened to
// it since, in their words rather than the console's.
document.addEventListener('click', async function (event) {
    var recordButton = event.target && event.target.closest ? event.target.closest('[data-record]') : null;
    if (recordButton) {
        var orderId = recordButton.getAttribute('data-record');
        var host = document.getElementById('record-' + orderId);
        if (!host) return;
        if (!host.classList.contains('hidden')) { host.classList.add('hidden'); return; }
        host.classList.remove('hidden');
        host.innerHTML = '<p class="text-[9px] font-black uppercase tracking-widest text-gray-500">' + (currentLang === 'ar' ? 'جارٍ التحميل...' : 'Loading...') + '</p>';
        try {
            var res = await fetch(API_BASE + '/orders/' + encodeURIComponent(orderId) + '/passport', { credentials: 'include' });
            var data = await res.json();
            if (!res.ok) throw new Error(serverMessage(data) || 'Could not read the record');
            var lines = (data.agreements || []).map(function (a) {
                var bits = [a.design_name];
                if (a.specification) bits.push((currentLang === 'ar' ? 'المواصفات نسخة ' : 'specification v') + a.specification.version);
                if (a.measurement) bits.push((currentLang === 'ar' ? 'ورقة القياس نسخة ' : 'measurements v') + a.measurement.version);
                if (a.material) bits.push(a.material.name);
                return '<p class="text-[10px] font-bold text-gray-400">' + escapeHtml(bits.join(' · ')) + ' · ' + formatPrice(a.unit_price) +
                    ' · ' + escapeHtml(LuminaDate.dateLong(a.agreed_at)) + '</p>';
            }).join('');
            var stages = ((data.customer && data.customer.stages) || []).map(function (s) {
                var who = s.by === 'you' ? (currentLang === 'ar' ? 'أنت' : 'you') : 'LUMINA';
                // A note that is not a move (asking to cancel) has the same stage on
                // both sides; "Confirmed → Confirmed" reads like a glitch.
                var move = String(s.from_label) === String(s.to_label)
                    ? escapeHtml(s.to_label)
                    : escapeHtml(s.from_label) + ' → ' + escapeHtml(s.to_label);
                return '<p class="text-[9px] font-bold text-gray-500">' + escapeHtml(LuminaDate.dateTimeLong(s.at)) + ' · ' +
                    move + ' · ' + who + '</p>';
            }).join('');
            var request = data.customer && data.customer.cancel_request;
            var requestLine = request
                ? '<p class="text-[9px] font-black uppercase tracking-widest ' + (request.status === 'pending' ? 'text-amber-400' : (request.status === 'declined' ? 'text-gray-500' : 'text-primary-cyan')) + '">' +
                  (request.status === 'pending' ? (currentLang === 'ar' ? 'طلب الإلغاء قيد المراجعة' : 'Cancellation asked, waiting for us')
                    : request.status === 'declined' ? (currentLang === 'ar' ? 'طلب الإلغاء مرفوض' : 'Cancellation declined')
                    : (currentLang === 'ar' ? 'تم الإلغاء' : 'Cancelled at your request')) + '</p>' +
                  (request.decision_note ? '<p class="text-[9px] text-gray-500">' + escapeHtml(request.decision_note) + '</p>' : '')
                : '';
            host.innerHTML = lines + (stages ? '<div class="pt-1 space-y-0.5">' + stages + '</div>' : '') + requestLine;
        } catch (err) {
            host.innerHTML = '<p class="text-[10px] font-bold text-red-400">' + escapeHtml(err.message || 'Could not read the record') + '</p>';
        }
        return;
    }

    var cancelButton = event.target && event.target.closest ? event.target.closest('[data-cancel-request]') : null;
    if (!cancelButton) return;
    var id = cancelButton.getAttribute('data-cancel-request');
    var box = document.getElementById('cancel-' + id);
    if (!box) return;
    if (!box.classList.contains('hidden')) { box.classList.add('hidden'); return; }
    box.classList.remove('hidden');
    box.innerHTML = '<textarea id="cancel-reason-' + id + '" rows="2" placeholder="' + (currentLang === 'ar' ? 'لماذا تريد الإلغاء؟' : 'Why would you like to cancel?') + '" class="w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-xs text-white"></textarea>' +
        '<button type="button" class="mt-2 px-5 py-2 bg-white/10 text-white rounded-xl text-[9px] font-black uppercase tracking-widest" data-send-cancel="' + id + '">' +
        (currentLang === 'ar' ? 'أرسل الطلب' : 'Send the request') + '</button>' +
        '<p class="text-[9px] text-gray-500 mt-1">' + (currentLang === 'ar' ? 'نراجعه ونؤكده، ولن يتغير الطلب وحده.' : 'We review it and confirm. The order does not change on its own.') + '</p>';
});

document.addEventListener('click', async function (event) {
    var send = event.target && event.target.closest ? event.target.closest('[data-send-cancel]') : null;
    if (!send) return;
    var id = send.getAttribute('data-send-cancel');
    var field = document.getElementById('cancel-reason-' + id);
    var reason = field ? field.value.trim() : '';
    var box = document.getElementById('cancel-' + id);
    if (reason.length < 3) { if (box) box.innerHTML = '<p class="text-[10px] font-bold text-amber-400">' + (currentLang === 'ar' ? 'اكتب سبباً قصيراً.' : 'Write a short reason.') + '</p>'; return; }
    send.disabled = true;
    try {
        var res = await fetch(API_BASE + '/orders/' + encodeURIComponent(id) + '/cancel-request', {
            method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reason: reason })
        });
        var data = await res.json();
        if (!res.ok) throw new Error(serverMessage(data) || 'Could not send the request');
        if (box) box.innerHTML = '<p class="text-[10px] font-bold text-primary-cyan">' + (currentLang === 'ar' ? 'وصلنا طلبك. نراجعه ونرد عليك.' : 'We have your request and will come back to you.') + '</p>';
    } catch (err) {
        if (box) box.innerHTML = '<p class="text-[10px] font-bold text-red-400">' + escapeHtml(err.message || 'Could not send the request') + '</p>';
    }
});

// Production stages, in the order a piece moves through them. They sit under the
// order status the admin owns; the designer only ever moves their own piece.
const PRODUCTION_STAGES = ['in_production', 'quality_check', 'delivery'];
const PRODUCTION_STAGE_LABELS = {
    '': 'Not started',
    'in_production': 'In production',
    'quality_check': 'Quality check',
    'delivery': 'Out for delivery'
};
const PRODUCTION_STAGE_LABELS_AR = {
    '': 'لم يبدأ',
    'in_production': 'قيد التنفيذ',
    'quality_check': 'فحص الجودة',
    'delivery': 'خارج للتوصيل'
};

// When an order is cancelled its pieces keep the stage they reached, so the page
// says the order stopped, and where. Each stage gets its own phrase in each
// language instead of the label being dropped into a sentence.
const CANCELLED_STOP_PHRASES = {
    '': { en: 'stopped before it started', ar: 'اتوقف قبل ما يبدأ' },
    'in_production': { en: 'stopped while it was in production', ar: 'اتوقف وهو قيد التنفيذ' },
    'quality_check': { en: 'stopped at the quality check', ar: 'اتوقف عند مرحلة الجودة' },
    'delivery': { en: 'stopped at delivery', ar: 'اتوقف عند التوصيل' },
    // Values older rows still carry from before the stage names changed.
    'accepted': { en: 'stopped while it was in production', ar: 'اتوقف وهو قيد التنفيذ' },
    'ready': { en: 'stopped at the quality check', ar: 'اتوقف عند مرحلة الجودة' },
    'shipped': { en: 'stopped at delivery', ar: 'اتوقف عند التوصيل' },
    'delivered': { en: 'stopped after delivery', ar: 'اتوقف بعد التوصيل' }
};
const CANCELLED_STOP_FALLBACK = {
    en: 'stopped, and the stage it reached stays in its record',
    ar: 'اتوقف، والمرحلة التي وصل إليها محفوظة في سجله'
};

function cancelledStopPhrase(stage) {
    const entry = CANCELLED_STOP_PHRASES[String(stage || '').toLowerCase()] || CANCELLED_STOP_FALLBACK;
    return currentLang === 'ar' ? entry.ar : entry.en;
}

// A transaction row on the designer's finance table, in the reader's language.
function TRANSACTION_LABEL(type) {
    if (currentLang !== 'ar') return type;
    return ({ subscription: 'اشتراك', sale: 'بيع', payout: 'تحويل' })[type] || type;
}

function stageLabel(stage) {
    return (currentLang === 'ar' ? PRODUCTION_STAGE_LABELS_AR : PRODUCTION_STAGE_LABELS)[stage || ''] || 'Not started';
}

function nextProductionStage(stage) {
    const index = PRODUCTION_STAGES.indexOf(stage || '');
    if (index < 0) return PRODUCTION_STAGES[0];
    return index + 1 < PRODUCTION_STAGES.length ? PRODUCTION_STAGES[index + 1] : null;
}

function stageRank(stage) {
    const index = PRODUCTION_STAGES.indexOf(stage || '');
    return index < 0 ? -1 : index;
}

async function advanceItemStage(itemId, stage, button) {
    if (button) {
        button.disabled = true;
        button.textContent = 'Saving...';
    }
    try {
        const response = await fetch(`${API_BASE}/designer/order-items/${itemId}/stage`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ stage: stage })
        });
        const data = await response.json().catch(function () { return {}; });
        if (!response.ok) {
            showToast(serverMessage(data) || 'Could not move this piece', 'error');
            if (button) {
                button.disabled = false;
                button.textContent = 'Move forward';
            }
            return;
        }
        showToast(currentLang === 'ar' ? 'تم تحديث مرحلة القطعة' : 'Piece moved to ' + stageLabel(stage).toLowerCase());
        await renderDesignerOrders();
    } catch (err) {
        console.error('Stage update error:', err);
        showToast(currentLang === 'ar' ? 'خطأ في الاتصال' : 'Connection error, please try again', 'error');
        if (button) {
            button.disabled = false;
            button.textContent = 'Move forward';
        }
    }
}

// The numbers a piece is cut from, shown to the designer who makes it. Numbers
// only: the customer's photos are never sent here, and the sheet is the frozen copy
// taken when the order was placed.
function fitLabelAr(fit) {
    const key = String(fit || 'regular');
    const ar = { regular: 'عادي', slim: 'ضيقة', loose: 'واسعة', relaxed: 'مريحة' };
    return ar[key] || key;
}

async function openCutSheet(itemId) {
    let data;
    try {
        const response = await fetch(`${API_BASE}/designer/order-items/${itemId}/cutsheet`, { credentials: 'include' });
        const body = await response.json().catch(function () { return null; });
        if (!response.ok) throw new Error((body && body.error) || 'Could not read the cut sheet');
        data = body;
    } catch (err) {
        showToast(err.message, 'error');
        return;
    }

    // The sheet is read by the designer who cuts the piece, so it says its own words in
    // the reader's language rather than printing an English dialog at an Arabic reader.
    const sheetAr = currentLang === 'ar';
    const sheetText = function (en, ar) { return sheetAr ? ar : en; };
    const rows = (data.rows || []).map(function (row) {
        return '<div class="cut-sheet-row">'
            + '<dt>' + escapeHtml(sheetAr ? (row.label_ar || row.label) : row.label) + '</dt>'
            + '<dd>' + escapeHtml(String(row.value)) + sheetText(' cm', ' سم') + '</dd></div>';
    }).join('');
    const overlay = document.createElement('div');
    overlay.className = 'cut-sheet-overlay';
    overlay.innerHTML = '<section class="cut-sheet-panel" role="dialog" aria-modal="true" aria-label="Cut sheet">'
        + '<header><div><p class="cut-sheet-meta">' + sheetText('Cut sheet', 'ورقة القص') + '</p>'
        + '<h2>' + escapeHtml(data.product_name) + '</h2>'
        + '<p class="cut-sheet-meta"><span dir="ltr">#' + escapeHtml(data.order_id) + '</span> · ' + escapeHtml(garmentLabel(data.garment_type || '')) + ' · ' + sheetText('fit ', 'القَصّة ') + escapeHtml(sheetAr ? fitLabelAr(data.fit) : (data.fit || 'regular')) + '</p></div>'
        + '<button type="button" data-close aria-label="' + sheetText('Close cut sheet', 'إغلاق ورقة القص') + '">&times;</button></header>'
        + '<dl>' + rows + '</dl>'
        + '<p class="cut-sheet-warning' + (data.can_cut ? ' is-ready' : '') + '">'
        + (data.can_cut
            ? sheetText('Cleared and deposit paid. Safe to cut.', 'الورقة معتمدة والعربون مدفوع. القص آمن.')
            : (data.sheet_status !== 'cleared'
                ? sheetText('Sheet not cleared yet: do not cut.', 'الورقة لم تُعتمد بعد: لا تقص.')
                : sheetText('Deposit not paid yet: do not cut.', 'العربون لم يُدفع بعد: لا تقص.'))) + '</p>'
        + '<p class="cut-sheet-meta">' + sheetText('Frozen ', 'مُجمّدة ') + (data.frozen_at ? escapeHtml(LuminaDate.dateTimeLong(data.frozen_at)) : sheetText('at order', 'عند الطلب')) + (Number(data.lead_time_days) > 0 ? ' · ' + sheetText(Number(data.lead_time_days) + ' day lead time', Number(data.lead_time_days) + ' يومًا للتنفيذ') : '') + '</p>'
        + '</section>';
    overlay.addEventListener('click', function (event) {
        if (event.target === overlay || event.target.hasAttribute('data-close')) overlay.remove();
    });
    document.body.appendChild(overlay);
}

async function renderDesignerOrders() {
    const container = document.getElementById('designer-orders-list');
    if (!container || !currentUser) return;

    container.innerHTML = '<div class="py-10 text-center"><div class="w-8 h-8 border-4 border-primary-cyan border-t-transparent rounded-full animate-spin mx-auto mb-4"></div><p class="text-[10px] font-black text-gray-500 uppercase tracking-widest">Loading orders...</p></div>';

    try {
        // The server reads the designer from the session; the path carries no
        // address, so this can only ever return the signed-in designer's sales.
        const response = await fetch(`${API_BASE}/orders/designer`, { credentials: 'include' });
        if (!response.ok) throw new Error('Failed to load orders');
        const orders = await response.json();

        if (!Array.isArray(orders) || orders.length === 0) {
            container.innerHTML = '<div class="py-20 text-center text-gray-500 font-black uppercase text-[10px] tracking-widest">' + (currentLang === 'ar' ? 'لا توجد طلبات تشمل قطعك بعد.' : 'No orders include your pieces yet.') + '</div>';
            return;
        }

        // The designer's screen is Arabic for an Arabic designer: every label on this
        // card is written once in both languages rather than left in English.
        const tx = function (en, ar) { return currentLang === 'ar' ? ar : en; };
        const statusNames = {
            pending: tx('Pending', 'قيد الانتظار'),
            processing: tx('Processing', 'قيد التنفيذ'),
            confirmed: tx('Confirmed', 'مؤكد'),
            shipped: tx('Shipped', 'تم الشحن'),
            delivered: tx('Delivered', 'تم التسليم'),
            cancelled: tx('Cancelled', 'ملغي')
        };
        const statusColors = {
            'pending': 'bg-gray-500/10 text-gray-400 border border-gray-500/20',
            'processing': 'bg-yellow-500/10 text-yellow-400 border border-yellow-500/20',
            'confirmed': 'bg-blue-500/10 text-blue-400 border border-blue-500/20',
            'shipped': 'bg-purple-500/10 text-purple-400 border border-purple-500/20',
            'delivered': 'bg-green-500/10 text-green-400 border border-green-500/20',
            'cancelled': 'bg-red-500/10 text-red-400 border border-red-500/20'
        };

        // What needs the designer first: the least advanced piece, and among equals
        // the one that has been waiting longest.
        const oldestWait = function (order) {
            return Math.min.apply(null, (order.items || []).map(function (item) {
                return new Date(item.stage_updated_at || order.created_at || 0).getTime();
            }));
        };
        const leastAdvanced = function (order) {
            return Math.min.apply(null, (order.items || []).map(function (item) { return stageRank(item.production_stage); }));
        };
        const sorted = orders.slice().sort(function (a, b) {
            const rankDiff = leastAdvanced(a) - leastAdvanced(b);
            if (rankDiff !== 0) return rankDiff;
            return oldestWait(a) - oldestWait(b);
        });

        container.innerHTML = sorted.map(order => `
            <div class="glass p-6 md:p-8 rounded-2xl md:rounded-[2.5rem] border border-white/5 space-y-4 md:space-y-6">
                <div class="flex flex-wrap justify-between items-start gap-3">
                    <div>
                        <h4 class="text-lg md:text-xl font-black uppercase tracking-tighter text-white"><span dir="ltr">#${escapeHtml(order.order_id)}</span></h4>
                        <p class="text-[10px] font-black text-gray-500 uppercase tracking-widest">${LuminaDate.dateLong(order.created_at)}</p>
                    </div>
                    <div class="flex flex-wrap items-center gap-2">
                        ${Number(order.payment_simulated) === 1 ? `<span class="px-3 py-1.5 rounded-full text-[8px] font-black uppercase tracking-widest bg-amber-500/10 text-amber-400 border border-amber-500/30">${tx('Test order', 'طلب تجريبي')}</span>` : ''}
                        <span class="px-4 py-1.5 rounded-full text-[8px] font-black uppercase tracking-widest ${statusColors[order.status] || 'bg-primary-cyan/10 text-primary-cyan border border-primary-cyan/20'}">
                            ${escapeHtml(statusNames[order.status] || String(order.status || ''))}
                        </span>
                    </div>
                </div>
                ${order.workshop_name || order.workshop_note ? `<div class="px-4 py-3 rounded-xl bg-white/5 border border-white/10">
                    <p class="text-[8px] font-black text-primary-cyan uppercase tracking-widest">${tx('Workshop', 'الورشة')}</p>
                    ${order.workshop_name ? `<p class="text-[11px] font-black text-white uppercase tracking-widest">${escapeHtml(order.workshop_name)}</p>` : ''}
                    ${order.workshop_note ? `<p class="text-[11px] font-bold text-gray-300 leading-relaxed">${escapeHtml(order.workshop_note)}</p>` : ''}
                </div>` : ''}
                ${order.customer_note ? `<div class="px-4 py-3 rounded-xl bg-primary-gold/5 border border-primary-gold/20">
                    <p class="text-[8px] font-black text-primary-gold uppercase tracking-widest">${tx('Customer note', 'ملاحظة العميل')}</p>
                    <p class="text-[11px] font-bold text-gray-200 leading-relaxed">${escapeHtml(order.customer_note)}</p>
                </div>` : ''}
                <div class="space-y-2 pt-4 border-t border-white/5">
                    ${order.items.map(item => {
                        const next = nextProductionStage(item.production_stage);
                        // A cancelled order is not live work, even though its piece still
                        // carries the stage it reached. Say both.
                        const stageText = String(order.status || '').toLowerCase() === 'cancelled'
                            ? tx('Cancelled — ', 'ملغي — ') + cancelledStopPhrase(item.production_stage)
                            : stageLabel(item.production_stage);
                        const stageTone = item.production_stage === 'shipped'
                            ? 'bg-green-500/10 text-green-400 border border-green-500/20'
                            : item.production_stage
                                ? 'bg-primary-cyan/10 text-primary-cyan border border-primary-cyan/20'
                                : 'bg-white/5 text-gray-400 border border-white/10';
                        return `
                        <div class="px-4 py-3 bg-white/5 rounded-xl border border-white/5 space-y-3">
                            <div class="flex items-center justify-between gap-3">
                                <div class="min-w-0">
                                    <p class="text-[11px] font-black uppercase text-white tracking-tighter truncate">${escapeHtml(garmentLabel(item.product_name))}</p>
                                    <p class="text-[8px] font-bold text-gray-500 uppercase tracking-widest">
                                        x${escapeHtml(item.quantity)}${item.selected_size ? ' | ' + escapeHtml(item.selected_size) : ''}${item.selected_color ? ' | ' + escapeHtml(colourName(item.selected_color)) : ''}
                                    </p>
                                </div>
                                <span class="text-[11px] font-black text-primary-cyan">${formatPrice((parseFloat(item.price) * (item.quantity || 1)).toFixed(2))}</span>
                            </div>
                            <div id="quote-host-${item.id}" class="hidden"></div>
                            <div id="sub-host-${item.id}" class="hidden"></div>
                            <div class="flex flex-wrap items-center justify-between gap-2">
                                <span class="px-3 py-1 rounded-full text-[8px] font-black uppercase tracking-widest ${stageTone}">${escapeHtml(stageText)}</span>
                                <button onclick="openQuoteForm(${item.id})" class="px-4 py-2 rounded-xl bg-white/10 text-white border border-white/15 text-[9px] font-black uppercase tracking-widest hover:border-primary-gold transition-all">${tx('Quotation', 'عرض سعر')}</button>
                                ${order.status !== 'cancelled' ? `<button onclick="openSubstitutionForm(${item.id})" class="px-4 py-2 rounded-xl bg-white/10 text-white border border-white/15 text-[9px] font-black uppercase tracking-widest hover:border-primary-cyan transition-all">${tx('Substitute fabric', 'استبدال القماش')}</button>` : ''}
                                ${item.measurement_profile_id ? `<button onclick="openCutSheet(${item.id})" class="px-4 py-2 rounded-xl bg-white/10 text-white border border-white/15 text-[9px] font-black uppercase tracking-widest hover:border-primary-cyan transition-all">${currentLang === 'ar' ? 'ورقة القص' : 'Cut sheet'}</button>` : ''}
                                ${next && order.status !== 'cancelled' ? `<button onclick="advanceItemStage(${item.id}, '${next}', this)" class="px-4 py-2 rounded-xl bg-white text-black text-[9px] font-black uppercase tracking-widest hover:bg-primary-cyan transition-all">${currentLang === 'ar' ? 'سجّل: ' + escapeHtml(stageLabel(next)) : 'Mark ' + escapeHtml(stageLabel(next).toLowerCase())}</button>` : ''}
                            </div>
                        </div>`;
                    }).join('')}
                </div>
                <div class="flex flex-wrap justify-between items-end gap-3 pt-4 border-t border-white/5">
                    <div class="min-w-0">
                        <p class="text-[8px] font-black text-gray-500 uppercase tracking-widest">${tx('Ship to', 'الشحن إلى')}</p>
                        <p class="text-[10px] font-bold text-gray-300 uppercase tracking-widest truncate">${escapeHtml(order.shipping_name)}</p>
                        <p class="text-[10px] font-bold text-gray-400 truncate">${escapeHtml(order.shipping_address)}</p>
                        <p class="text-[10px] font-bold text-gray-400">${escapeHtml(order.shipping_phone)}</p>
                    </div>
                    <div class="space-y-1 text-end">
                        <p class="text-lg font-black text-white">${formatPrice(order.total_amount)} <span class="text-[8px] font-black text-gray-500 uppercase tracking-widest">${tx('Order total', 'إجمالي الطلب')}</span></p>
                        ${Number(order.deposit_amount) > 0 ? `<p class="text-xs font-bold text-white">${Number(order.deposit_paid) ? tx('Deposit paid', 'العربون مدفوع') : tx('Deposit due', 'العربون مستحق')} · ${formatPrice(order.deposit_amount)}</p>
                        <p class="text-xs text-gray-400">${tx('Balance before shipping', 'الباقي قبل الشحن')} · ${formatPrice(order.balance_amount)}</p>` : ''}
                    </div>
                </div>
            </div>
        `).join('');
        if (window.lucide) lucide.createIcons();
    } catch (err) {
        console.error('Designer Orders Error:', err);
        container.innerHTML = '<div class="py-20 text-center text-red-500 font-black uppercase text-[10px] tracking-widest">' + (currentLang === 'ar' ? 'تعذّر تحميل طلباتك.' : 'Could not load your orders.') + '</div>';
    }
}

function renderPremiumStatus() {
    const container = document.getElementById('premium-status-container');
    if (!container || !currentUser) return;

    const isPremium = currentUser.subscription_tier === 'premium';

    if (isPremium) {
        container.innerHTML = `
            <div class="glass p-12 rounded-[4rem] border border-primary-gold/30 text-center space-y-8 relative overflow-hidden">
                <div class="absolute inset-0 bg-primary-gold/5 -z-10 animate-pulse"></div>
                <div class="w-24 h-24 bg-primary-gold text-black rounded-full flex items-center justify-center mx-auto shadow-[0_0_50px_rgba(91, 70, 54, 0.12 )]">
                    <i data-lucide="crown" class="w-12 h-12"></i>
                </div>
                <div class="space-y-2">
                    <h2 class="text-4xl font-black uppercase tracking-tighter text-white">Elite Protocol Active</h2>
                    <p class="text-primary-gold text-[10px] font-black uppercase tracking-[0.5em]">Neural Master Architecture</p>
                </div>
                <div class="grid grid-cols-1 md:grid-cols-3 gap-6 max-w-4xl mx-auto pt-8">
                    <div class="p-6 bg-white/5 rounded-3xl border border-white/5 space-y-2">
                        <p class="text-xl font-black text-white">∞ Assets</p>
                        <p class="text-[8px] font-black text-gray-500 uppercase tracking-widest">Unlimited Design Uploads</p>
                    </div>
                    <div class="p-6 bg-white/5 rounded-3xl border border-white/5 space-y-2">
                        <p class="text-xl font-black text-white">0% Comm</p>
                        <p class="text-[8px] font-black text-gray-500 uppercase tracking-widest">Zero Platform Commissions</p>
                    </div>
                    <div class="p-6 bg-white/5 rounded-3xl border border-white/5 space-y-2">
                        <p class="text-xl font-black text-white">Priority</p>
                        <p class="text-[8px] font-black text-gray-500 uppercase tracking-widest">Featured Architect Grid</p>
                    </div>
                </div>
            </div>
        `;
    } else {
        container.innerHTML = `
            <div class="glass p-12 rounded-[4rem] border border-white/5 text-center space-y-10">
                <div class="space-y-4">
                    <h2 class="text-4xl font-black uppercase tracking-tighter text-white">Upgrade to <span class="text-primary-gold">Premium</span></h2>
                    <p class="text-gray-500 text-xs font-bold uppercase tracking-widest max-w-lg mx-auto leading-relaxed">
                        Unlock the full potential of LUMINA. Elite features for our busiest designers.
                    </p>
                </div>

                <div class="grid grid-cols-1 md:grid-cols-2 gap-8 max-w-5xl mx-auto">
                    <div class="glass p-8 rounded-[3rem] border border-white/5 text-left space-y-6">
                        <h3 class="text-xl font-black uppercase text-white">Standard Neural</h3>
                        <p class="text-3xl font-black text-white">$0 <span class="text-xs text-gray-500 font-bold uppercase tracking-widest">/ Month</span></p>
                        <ul class="space-y-3">
                            <li class="flex items-center gap-3 text-[10px] font-black text-gray-400 uppercase tracking-widest"><i data-lucide="check" class="w-4 h-4 text-green-500"></i> 1 Asset/Day Upload</li>
                            <li class="flex items-center gap-3 text-[10px] font-black text-gray-400 uppercase tracking-widest"><i data-lucide="check" class="w-4 h-4 text-green-500"></i> Standard Grid Listing</li>
                            <li class="flex items-center gap-3 text-[10px] font-black text-gray-400 uppercase tracking-widest"><i data-lucide="check" class="w-4 h-4 text-green-500"></i> Basic Analytics</li>
                        </ul>
                        <button disabled class="w-full py-5 bg-white/5 text-gray-500 rounded-2xl font-black text-[10px] uppercase tracking-widest">Current Protocol</button>
                    </div>

                    <div class="glass p-8 rounded-[3rem] border border-primary-gold/30 text-left space-y-6 relative overflow-hidden">
                        <div class="absolute top-4 right-8 px-4 py-1 bg-primary-gold text-black rounded-full text-[8px] font-black uppercase tracking-widest">Elite</div>
                        <h3 class="text-xl font-black uppercase text-white">Elite Neural</h3>
                        <p class="text-3xl font-black text-white">$29 <span class="text-xs text-gray-500 font-bold uppercase tracking-widest">/ Month</span></p>
                        <ul class="space-y-3">
                            <li class="flex items-center gap-3 text-[10px] font-black text-white uppercase tracking-widest"><i data-lucide="zap" class="w-4 h-4 text-primary-gold"></i> Unlimited Asset Uploads</li>
                            <li class="flex items-center gap-3 text-[10px] font-black text-white uppercase tracking-widest"><i data-lucide="zap" class="w-4 h-4 text-primary-gold"></i> 0% Platform Commission</li>
                            <li class="flex items-center gap-3 text-[10px] font-black text-white uppercase tracking-widest"><i data-lucide="zap" class="w-4 h-4 text-primary-gold"></i> Featured Architect Badge</li>
                            <li class="flex items-center gap-3 text-[10px] font-black text-white uppercase tracking-widest"><i data-lucide="zap" class="w-4 h-4 text-primary-gold"></i> Advanced Neural Analytics</li>
                        </ul>
                        <button onclick="upgradeToPremium()" id="upgrade-btn" class="w-full py-5 bg-primary-gold text-black rounded-2xl font-black text-[10px] uppercase tracking-widest hover:scale-105 transition-all shadow-xl shadow-primary-gold/20">Initialize Upgrade</button>
                    </div>
                </div>
            </div>
        `;
    }
    if (window.lucide) lucide.createIcons();
}

async function upgradeToPremium() {
    if (!currentUser) {
        showToast(currentLang === 'ar' ? 'يرجى تسجيل الدخول أولاً' : 'Please Sign In First', 'error');
        goToSignIn();
        return;
    }
    // Directly trigger Stripe payment instead of showing a modal with manual card input
    processPremiumPayment();
}



// ---------------------------------------------------------------------------
// Module 7: the designer's workspace.
//
// Every number here is counted from real order rows on the server. The earnings
// line is the agreed price of the designer's own pieces; the platform's cost and
// margin are never part of that response, so there is nothing here to leak.
// ---------------------------------------------------------------------------

function wsText(id, value) {
    const el = document.getElementById(id);
    if (el) el.textContent = value;
}

function wsCapacityLine(capacity) {
    if (!capacity) return 'No setting yet.';
    if (capacity.paused) return 'Paused: new orders are refused until you unpause.';
    if (capacity.max_active_pieces === null || capacity.max_active_pieces === undefined) {
        return 'No limit. You are taking work without a cap.';
    }
    const used = capacity.in_progress;
    const limit = capacity.max_active_pieces;
    if (capacity.at_capacity) return 'At capacity: ' + used + ' of ' + limit + ' pieces. New orders are refused.';
    return used + ' of ' + limit + ' pieces in hand. ' + capacity.remaining + ' more before you stop taking orders.';
}

async function loadDesignerWorkspace() {
    const host = document.getElementById('tab-workspace');
    if (!host || !currentUser) return;
    const list = document.getElementById('ws-deadlines');
    try {
        const res = await fetch(`${API_BASE}/designer/workspace`, { credentials: 'include' });
        const data = await res.json().catch(function () { return {}; });
        if (!res.ok) throw new Error(serverMessage(data) || 'Could not read the workspace');

        wsText('ws-new', String(data.counts.new_orders));
        wsText('ws-making', String(data.counts.making));
        wsText('ws-due', String(data.counts.due_soon));
        wsText('ws-late', data.counts.overdue > 0
            ? data.counts.overdue + ' late'
            : 'nothing late');
        const lateEl = document.getElementById('ws-late');
        if (lateEl) lateEl.className = 'text-[8px] font-bold uppercase tracking-widest mt-1 ' + (data.counts.overdue > 0 ? 'text-red-400' : 'text-gray-600');

        // The designer's fee, not the piece's price: a flat royalty on every piece that
        // sells. A piece with no recorded making cost still earns the fee; the line
        // below says how many are waiting on a cost only LUMINA's margin needs.
        wsText('ws-earned', formatPrice(data.earnings.live));
        wsText('ws-earned-delivered', data.earnings.delivered > 0
            ? formatPrice(data.earnings.delivered) + ' already delivered'
            : 'nothing delivered yet');
        var basis = document.getElementById('ws-earned-basis');
        if (basis) {
            var fee = Math.round(data.earnings.fee_per_piece || 150);
            var bits = [LuminaI18n.text(
                'You are paid ' + fee + ' EGP for every piece that sells.',
                'تتقاضى ' + fee + ' جنيهًا عن كل قطعة تُباع.'
            )];
            if (data.earnings.fee_is_launch_rate) {
                bits.push(LuminaI18n.text('This is a launch rate, reviewed after the first ten orders.', 'هذا سعر إطلاق، ويُراجع بعد أول عشرة طلبات.'));
            }
            if (data.earnings.pieces_without_making_cost > 0) {
                bits.push(LuminaI18n.text(
                    data.earnings.pieces_without_making_cost + ' piece(s) have no making cost recorded yet. Your fee is counted; LUMINA\'s margin on them is not known.',
                    data.earnings.pieces_without_making_cost + ' قطعة بلا تكلفة تنفيذ مسجّلة بعد. حصتك محتسبة، وهامش LUMINA عليها غير معروف.'
                ));
            }
            basis.textContent = bits.join(' ');
        }

        if (list) {
            if (!data.deadlines || data.deadlines.length === 0) {
                list.innerHTML = '<p class="text-[10px] font-bold text-gray-500">' + LuminaI18n.text('Nothing with a deadline yet. A deadline appears once an order has a lead time on its listing.', 'لا شيء له موعد نهائي بعد. يظهر الموعد عندما يكون للطلب مدة تنفيذ في صفحته.') + '</p>';
            } else {
                list.innerHTML = data.deadlines.map(function (row) {
                    const when = new Date(row.due_at);
                    const date = LuminaDate.dateLong(when);
                    const stage = row.state === 'making'
                        ? LuminaI18n.text('being made', 'قيد التنفيذ')
                        : LuminaI18n.text('not started', 'لم يبدأ');
                    return '<div class="flex items-center justify-between gap-3 px-4 py-3 bg-white/5 rounded-2xl border border-white/5">' +
                        '<div class="space-y-0.5">' +
                        '<p class="text-[10px] font-black uppercase tracking-tight text-white">' + escapeHtml(row.product_name || LuminaI18n.text('Piece', 'قطعة')) + '</p>' +
                        '<p class="text-[8px] font-bold uppercase tracking-widest text-gray-500"><span dir="ltr">#' + escapeHtml(row.order_code || row.order_id) + '</span> · ' + escapeHtml(stage) + '</p>' +
                        '</div>' +
                        '<span class="text-[9px] font-black uppercase tracking-widest ' + (row.late ? 'text-red-400' : 'text-primary-gold') + '">' +
                        (row.late ? LuminaI18n.text('late · ', 'متأخر · ') : '') + escapeHtml(date) + '</span>' +
                        '</div>';
                }).join('');
            }
        }

        const capacity = data.capacity || {};
        wsText('ws-capacity-state', wsCapacityLine(capacity));
        const input = document.getElementById('ws-capacity-input');
        if (input && document.activeElement !== input) {
            input.value = capacity.max_active_pieces === null || capacity.max_active_pieces === undefined ? '' : String(capacity.max_active_pieces);
        }
        const paused = document.getElementById('ws-capacity-paused');
        if (paused) paused.checked = !!capacity.paused;
        if (window.lucide) lucide.createIcons();
    } catch (err) {
        if (list) list.innerHTML = '<p class="text-[10px] font-bold text-red-400">' + escapeHtml(err.message || 'Could not read the workspace') + '</p>';
        wsText('ws-capacity-state', 'Could not read your capacity setting.');
    }
}

async function saveDesignerCapacity() {
    const saved = document.getElementById('ws-capacity-saved');
    const input = document.getElementById('ws-capacity-input');
    const paused = document.getElementById('ws-capacity-paused');
    const raw = input ? String(input.value || '').trim() : '';
    try {
        const res = await fetch(`${API_BASE}/designer/capacity`, {
            method: 'PUT',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                max_active_pieces: raw === '' ? null : Number(raw),
                paused: paused ? paused.checked : false
            })
        });
        const data = await res.json().catch(function () { return {}; });
        if (!res.ok) throw new Error(serverMessage(data) || 'Could not save the capacity setting');
        if (saved) {
            saved.className = 'text-[9px] font-bold text-green-400';
            saved.textContent = 'Saved.';
        }
        wsText('ws-capacity-state', wsCapacityLine(data.capacity));
        if (window.lucide) lucide.createIcons();
    } catch (err) {
        if (saved) {
            saved.className = 'text-[9px] font-bold text-red-400';
            saved.textContent = err.message || 'Could not save the capacity setting';
        }
    }
}

// ---------------------------------------------------------------------------
// Module 15: designer verification, light.
//
// A portfolio, a person's review, a badge and a review date. Nothing here stops a
// designer publishing a piece or being paid: it is a record, not a gate.
// ---------------------------------------------------------------------------

function verifPieceRow(piece) {
    const row = document.createElement('div');
    row.className = 'glass p-4 rounded-2xl border border-white/5 space-y-2 verif-piece';
    const data = piece || {};
    row.innerHTML =
        '<input type="text" class="verif-title w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-xs text-white" placeholder="Title of the piece" value="' + escapeHtml(data.title || '') + '">' +
        '<input type="text" class="verif-note w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-xs text-white" placeholder="What it is (optional)" value="' + escapeHtml(data.note || '') + '">' +
        '<div class="flex items-center gap-3">' +
        '<input type="file" accept="image/*" class="verif-file text-[9px] text-gray-400">' +
        '<span class="verif-status text-[8px] font-bold uppercase tracking-widest text-gray-500">' + (data.image_url ? 'photo attached' : 'no photo yet') + '</span>' +
        '<button type="button" class="ml-auto text-[9px] font-black uppercase tracking-widest text-red-400 verif-remove">Remove</button>' +
        '</div>' +
        '<input type="hidden" class="verif-image" value="' + escapeHtml(data.image_url || '') + '">';
    row.querySelector('.verif-remove').addEventListener('click', function () { row.remove(); });
    const file = row.querySelector('.verif-file');
    const status = row.querySelector('.verif-status');
    file.addEventListener('change', async function () {
        const chosen = file.files && file.files[0];
        if (!chosen) return;
        status.textContent = 'uploading...';
        try {
            const body = new FormData();
            body.append('image', chosen);
            const res = await fetch(`${API_BASE}/ai/persist-image`, { method: 'POST', credentials: 'include', body: body });
            const json = await res.json().catch(function () { return {}; });
            if (!res.ok) throw new Error(serverMessage(json) || 'Could not upload the photo');
            row.querySelector('.verif-image').value = json.url;
            status.textContent = 'photo attached';
        } catch (err) {
            status.textContent = err.message || 'upload failed';
        }
    });
    return row;
}

function addVerificationPiece(piece) {
    const host = document.getElementById('verif-pieces');
    if (!host) return;
    if (host.querySelectorAll('.verif-piece').length >= 6) return;
    host.appendChild(verifPieceRow(piece));
}

function renderVerification(data) {
    wsText('verif-state', data.label || 'Not verified');
    const since = document.getElementById('verif-since');
    if (since) {
        const bits = [];
        if (data.submitted_at) bits.push('submitted ' + LuminaDate.dateLong(data.submitted_at));
        if (data.verification_date) bits.push('verified ' + LuminaDate.dateLong(data.verification_date));
        if (data.rereview_due_at) bits.push('re-review ' + LuminaDate.dateLong(data.rereview_due_at) + (data.rereview_overdue ? ' (overdue)' : ''));
        since.textContent = bits.join(' · ');
    }
    const note = document.getElementById('verif-note');
    if (note) note.textContent = data.decision_note || '';
    const identity = document.getElementById('verif-identity');
    if (identity && data.identity) identity.textContent = data.identity.label + '. ' + data.identity.detail;

    const statement = document.getElementById('verif-statement');
    if (statement && !statement.value) statement.value = data.statement || '';
    const link = document.getElementById('verif-link');
    if (link && !link.value) link.value = data.portfolio_link || '';
    const host = document.getElementById('verif-pieces');
    if (host && !host.querySelector('.verif-piece')) {
        (data.pieces || []).forEach(function (piece) { addVerificationPiece(piece); });
        if (!host.querySelector('.verif-piece')) addVerificationPiece();
    }
}

async function loadDesignerVerification() {
    const host = document.getElementById('tab-verification');
    if (!host || !currentUser) return;
    try {
        const res = await fetch(`${API_BASE}/designer/verification`, { credentials: 'include' });
        const data = await res.json().catch(function () { return {}; });
        if (!res.ok) throw new Error(serverMessage(data) || 'Could not read your verification');
        renderVerification(data);
    } catch (err) {
        wsText('verif-state', err.message || 'Could not read your verification');
    }
}

async function submitVerificationApplication() {
    const result = document.getElementById('verif-result');
    const pieces = Array.from(document.querySelectorAll('.verif-piece')).map(function (row) {
        return {
            title: (row.querySelector('.verif-title') || {}).value || '',
            note: (row.querySelector('.verif-note') || {}).value || '',
            image_url: (row.querySelector('.verif-image') || {}).value || ''
        };
    }).filter(function (piece) { return (piece.title && piece.title.trim()) || piece.image_url; });
    const payload = {
        statement: (document.getElementById('verif-statement') || {}).value || '',
        link: (document.getElementById('verif-link') || {}).value || '',
        pieces: pieces
    };
    if (result) { result.className = 'text-[10px] font-bold text-gray-500'; result.textContent = 'Sending...'; }
    try {
        const res = await fetch(`${API_BASE}/designer/verification/apply`, {
            method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload)
        });
        const data = await res.json().catch(function () { return {}; });
        if (!res.ok) throw new Error(serverMessage(data) || 'Could not send the application');
        if (result) { result.className = 'text-[10px] font-bold text-green-400'; result.textContent = 'Sent. Your application is in the queue for review.'; }
        await loadDesignerVerification();
    } catch (err) {
        if (result) { result.className = 'text-[10px] font-bold text-red-400'; result.textContent = err.message || 'Could not send the application'; }
    }
}

// ---------------------------------------------------------------------------
// Module 5's quotation promise, on screen.
//
// The designer writes what the piece costs, how long it takes and what that covers.
// The customer accepts the revision they were shown, or asks a question. A change
// after an acceptance opens the next numbered revision, which needs its own
// acceptance; the order keeps the one that was actually agreed.
// ---------------------------------------------------------------------------

function quotationStateTone(state) {
    if (state === 'accepted') return 'text-green-400';
    if (state === 'question') return 'text-primary-gold';
    if (state === 'expired') return 'text-red-400';
    if (state === 'superseded') return 'text-gray-600';
    return 'text-primary-cyan';
}

function quotationLine(rev) {
    const bits = [formatPrice(rev.price)];
    if (rev.lead_time_days) bits.push(rev.lead_time_days + (currentLang === 'ar' ? ' يوم' : ' days'));
    if (rev.expires_at) bits.push((currentLang === 'ar' ? 'ينتهي ' : 'expires ') + LuminaDate.dateLong(rev.expires_at));
    return bits.join(' · ');
}

// The designer's form. One block per piece, opened in place.
async function openQuoteForm(itemId) {
    const host = document.getElementById('quote-host-' + itemId);
    if (!host) return;
    if (!host.classList.contains('hidden')) { host.classList.add('hidden'); return; }
    host.classList.remove('hidden');
    host.innerHTML = '<p class="text-[9px] font-black uppercase tracking-widest text-gray-500">Reading the quotation...</p>';
    let data = {};
    try {
        const res = await fetch(`${API_BASE}/order-items/${itemId}/quotation`, { credentials: 'include' });
        data = await res.json().catch(function () { return {}; });
    } catch (err) { data = {}; }
    const current = data.current;
    const carries = data.carries;
    const history = (data.revisions || []).map(function (rev) {
        return '<p class="text-[8px] font-bold uppercase tracking-widest ' + quotationStateTone(rev.state) + '">' +
            (currentLang === 'ar' ? 'نسخة ' : 'Revision ') + rev.revision + ' · ' + escapeHtml(quotationLine(rev)) + ' · ' + escapeHtml(rev.label) + '</p>';
    }).join('');
    host.innerHTML =
        '<div class="space-y-2 p-3 rounded-xl bg-black/20 border border-white/10">' +
        (history ? '<div class="space-y-1">' + history + '</div>' : '<p class="text-[9px] font-bold text-gray-500">No quotation on this piece yet.</p>') +
        (carries ? '<p class="text-[9px] font-black uppercase tracking-widest text-green-400">The order carries revision ' + carries + '</p>' : '') +
        '<div class="grid grid-cols-2 gap-2 pt-1">' +
        '<input id="q-price-' + itemId + '" type="number" min="1" step="1" placeholder="Price" class="bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-xs text-white">' +
        '<input id="q-lead-' + itemId + '" type="number" min="1" max="365" step="1" placeholder="Days" class="bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-xs text-white">' +
        '</div>' +
        '<input id="q-includes-' + itemId + '" type="text" placeholder="What the price includes" class="w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-xs text-white">' +
        '<input id="q-expiry-' + itemId + '" type="date" class="w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-xs text-white">' +
        '<button type="button" onclick="sendQuotation(' + itemId + ', this)" class="w-full bg-primary-gold text-black py-2 rounded-xl text-[9px] font-black uppercase tracking-widest">' +
        ((current && current.state === 'accepted') ? 'Send a new revision' : 'Send the quotation') + '</button>' +
        '<p id="q-result-' + itemId + '" class="text-[9px] font-bold text-gray-500"></p>' +
        '</div>';
    const priceEl = document.getElementById('q-price-' + itemId);
    const leadEl = document.getElementById('q-lead-' + itemId);
    const incEl = document.getElementById('q-includes-' + itemId);
    if (current) {
        if (priceEl) priceEl.value = current.price;
        if (leadEl) leadEl.value = current.lead_time_days || '';
        if (incEl) incEl.value = current.includes || '';
    }
}

async function sendQuotation(itemId, btn) {
    const out = document.getElementById('q-result-' + itemId);
    const payload = {
        price: (document.getElementById('q-price-' + itemId) || {}).value,
        lead_time_days: (document.getElementById('q-lead-' + itemId) || {}).value,
        includes: (document.getElementById('q-includes-' + itemId) || {}).value,
        expires_at: (document.getElementById('q-expiry-' + itemId) || {}).value || null
    };
    if (btn) btn.disabled = true;
    try {
        const res = await fetch(`${API_BASE}/order-items/${itemId}/quotation`, {
            method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload)
        });
        const data = await res.json().catch(function () { return {}; });
        if (!res.ok) throw new Error(serverMessage(data) || 'Could not send the quotation');
        if (out) { out.className = 'text-[9px] font-bold text-green-400'; out.textContent = 'Revision ' + data.revision + ' sent.'; }
        await openQuoteForm(itemId);
        await openQuoteForm(itemId);
    } catch (err) {
        if (out) { out.className = 'text-[9px] font-bold text-red-400'; out.textContent = err.message || 'Could not send the quotation'; }
        if (btn) btn.disabled = false;
    }
}

// The customer's view of the same thread, with the two things they can do.
async function openCustomerQuotation(itemId) {
    const host = document.getElementById('quote-cust-' + itemId);
    if (!host) return;
    if (!host.classList.contains('hidden')) { host.classList.add('hidden'); return; }
    host.classList.remove('hidden');
    host.innerHTML = '<p class="text-[9px] font-bold text-gray-500">Reading the quotation...</p>';
    let data = {};
    try {
        const res = await fetch(`${API_BASE}/order-items/${itemId}/quotation`, { credentials: 'include' });
        data = await res.json().catch(function () { return {}; });
    } catch (err) { data = {}; }
    const current = data.current;
    const carries = data.carries;
    if (!current) {
        host.innerHTML = '<p class="text-[9px] font-bold text-gray-500">The designer has not sent a quotation for this piece yet.</p>';
        return;
    }
    const history = (data.revisions || []).map(function (rev) {
        return '<p class="text-[8px] font-bold uppercase tracking-widest ' + quotationStateTone(rev.state) + '">' +
            'Revision ' + rev.revision + ' · ' + escapeHtml(quotationLine(rev)) + ' · ' + escapeHtml(rev.label) + '</p>';
    }).join('');
    host.innerHTML =
        '<div class="space-y-1">' + history + '</div>' +
        '<p class="text-[10px] font-bold text-white pt-1">Revision ' + current.revision + ': ' + escapeHtml(quotationLine(current)) + '</p>' +
        (current.includes ? '<p class="text-[10px] font-bold text-gray-400">' + escapeHtml(current.includes) + '</p>' : '') +
        (carries ? '<p class="text-[9px] font-black uppercase tracking-widest text-green-400">You accepted revision ' + carries + '</p>' : '') +
        (current.can_accept ? '<div class="flex flex-wrap gap-2 pt-2">' +
            '<button type="button" onclick="acceptQuotation(' + current.id + ', ' + itemId + ')" class="px-4 py-2 rounded-xl bg-primary-cyan text-black text-[9px] font-black uppercase tracking-widest">Accept revision ' + current.revision + '</button>' +
            '<button type="button" onclick="askQuotationQuestion(' + current.id + ', ' + itemId + ')" class="px-4 py-2 rounded-xl bg-white/10 text-white text-[9px] font-black uppercase tracking-widest">Ask a question</button>' +
            '</div>' : '') +
        '<p id="q-cust-result-' + itemId + '" class="text-[9px] font-bold text-gray-500"></p>';
}

// The customer's own measurement history: every number with where it is now and how it
// got there, and the honest empty state when there is only one sheet. No scores, no
// percentages: the numbers and what the delivered pieces said.
async function renderFitHistory() {
    const host = document.getElementById('fit-history-list');
    if (!host || !currentUser) return;
    let sheets = [];
    try {
        const res = await fetch(`${API_BASE}/measurements/me`, { credentials: 'include' });
        const data = await res.json().catch(function () { return {}; });
        sheets = (data && data.sheets) || [];
    } catch (err) {
        host.innerHTML = '<p class="text-[10px] font-bold text-red-400">' + (currentLang === 'ar' ? 'مقدرناش نقرأ القياسات' : 'Your measurements could not be read just now.') + '</p>';
        return;
    }
    if (!sheets.length) {
        host.innerHTML = '<p class="text-[10px] font-bold text-gray-500">' + (currentLang === 'ar' ? 'مفيش ورقة قياس على حسابك لسه.' : 'No measurement sheet on your account yet.') + '</p>';
        return;
    }
    const cards = [];
    for (const sheet of sheets) {
        let detail = null;
        try {
            const res = await fetch(`${API_BASE}/fit-intel/sheet/${sheet.id}`, { credentials: 'include' });
            if (res.ok) detail = await res.json();
        } catch (err) { detail = null; }
        const garment = (sheet.garment_type || '').toString();
        let rows = '';
        const hasNumbers = !!(detail && detail.history && (detail.history.fields || []).some(function (f) { return f.latest !== null && f.latest !== undefined; }));
        const nextLine = function (detail) {
            if (currentLang !== 'ar') return detail.next;
            const ar = {
                sheet_empty: 'هذه الورقة بلا أرقام بعد. لا بد من ملئها قبل أن نراجع شيئًا.',
                sheet_needs_look: 'بعض الأرقام هنا تحتاج نظرة أخرى. والاستوديو يقرر إن كان سيطلب منك إعادة قياس.',
                sheet_clear: 'لا شيء في هذه الورقة يحتاج نظرة أخرى.'
            };
            return ar[detail.next_code] || detail.next;
        };
        const sheetStatusLabel = function (status) {
            if (currentLang !== 'ar') return String(status || '');
            const ar = {
                draft: 'مسودة',
                submitted: 'مُرسلة',
                cleared: 'معتمدة',
                needs_confirmation: 'تحتاج تأكيدًا',
                recheck_recommended: 'يُنصح بإعادة القياس',
                re_measure: 'إعادة قياس',
                held: 'موقوفة'
            };
            return ar[String(status || '')] || String(status || '');
        };
        const unitFor = function (value) {
            return currentLang === 'ar' ? String(value) + ' سم' : String(value) + ' cm';
        };
        // The server sends the source and the review as codes plus a date, so the page can
        // say the same thing in Arabic instead of printing one English sentence with a
        // date buried inside it.
        const provenanceAr = function (field) {
            const sourceAr = {
                customer_entered: 'قيس وأُدخل من العميل',
                ai_estimated: 'مقدّر من الصور، وليس مقيسًا',
                camera_assisted: 'أدخلها العميل وراجعناها مقابل تقدير من صورة',
                garment: 'مأخوذة من قطعة يملكها العميل',
                recheck: 'أُعيد قياسها بطلب منّا',
                studio_corrected: 'صحّحها الاستوديو'
            };
            const reviewAr = {
                unreviewed: 'لم تُراجع بعد',
                cleared: 'راجعناها واعتمدناها',
                flagged: 'معلّمة لمراجعة',
                held: 'موقوفة قبل القص',
                re_measure: 'طُلب إعادة قياسها'
            };
            const src = sourceAr[field.source] || 'المصدر غير مسجّل';
            const rev = reviewAr[field.review_status] || 'لم تُراجع بعد';
            const when = field.confirmed_at ? LuminaDate.dateLong(field.confirmed_at) : null;
            return src + (when ? ' في ' + when : '') + '. ' + rev + '.';
        };
        const fieldProvenance = (detail && detail.fields) || [];
        if (!hasNumbers && detail) {
            rows = '<p class="text-[10px] font-bold text-gray-500">' + (currentLang === 'ar' ? 'مفيش أرقام على الورقة دي لسه.' : 'No numbers on this sheet yet.') + '</p>';
        } else if (fieldProvenance.length) {
            // Each number with where it came from. An estimate says so on the same line as
            // the value, so a quick read cannot take it for a measurement.
            rows = fieldProvenance.map(function (field) {
                const tone = field.estimated ? 'text-amber-400' : 'text-gray-300';
                return '<div class="py-1">' +
                    '<div class="flex justify-between text-[10px] font-bold ' + tone + '">' +
                    '<span>' + escapeHtml(currentLang === 'ar' ? (field.label_ar || field.label) : field.label) + '</span>' +
                    '<span>' + (field.value === null || field.value === undefined ? '—' : escapeHtml(unitFor(field.value))) + '</span></div>' +
                    '<p class="text-[9px] font-bold ' + (field.estimated ? 'text-amber-500' : 'text-gray-500') + '">' + escapeHtml(currentLang === 'ar' ? provenanceAr(field) : field.provenance) + '</p>' +
                    '</div>';
            }).join('');
        } else if (detail && detail.history && (detail.history.fields || []).length) {
            rows = detail.history.fields.map(function (field) {
                const moves = (field.changes || []).map(function (c) {
                    return c.delta === 0 ? 'no change at v' + c.to_version : (c.delta > 0 ? '+' : '') + c.delta + ' cm at v' + c.to_version;
                }).join(', ');
                return '<div class="flex justify-between text-[10px] font-bold text-gray-300 py-0.5">' +
                    '<span>' + escapeHtml(currentLang === 'ar' ? (field.label_ar || field.label) : field.label) + '</span>' +
                    '<span>' + (field.latest === null || field.latest === undefined ? '—' : escapeHtml(unitFor(field.latest))) +
                    (moves ? ' <span class="text-gray-500">(' + escapeHtml(moves) + ')</span>' : '') + '</span></div>';
            }).join('');
        }
        const problems = ((detail && detail.problems) || []).filter(function (p) {
            return !(p.kind === 'empty_sheet' && !hasNumbers);
        });
        const feedback = (detail && detail.feedback) || null;
        cards.push(
            '<div class="glass p-6 rounded-[2rem] border border-white/5 space-y-3">' +
                '<div class="flex justify-between items-start">' +
                    '<div><p class="text-sm font-black uppercase tracking-tighter text-white">' + escapeHtml(garmentLabel(garment)) + '</p>' +
                    '<p class="text-[9px] font-black uppercase tracking-widest text-gray-500">' +
                    escapeHtml(String(sheet.version || 1)) + (currentLang === 'ar'
                        ? (Number(sheet.version || 1) === 1 ? ' نسخة محفوظة' : ' نسخ محفوظة')
                        : (Number(sheet.version || 1) === 1 ? ' version' : ' versions') + ' on record') + '</p></div>' +
                    '<span class="text-[8px] font-black uppercase tracking-widest text-primary-cyan">' + escapeHtml(sheetStatusLabel(sheet.status)) + '</span>' +
                '</div>' +
                (rows || '<p class="text-[10px] font-bold text-gray-500">No numbers on this sheet.</p>') +
                (problems.length
                    ? '<div class="pt-2 space-y-1">' + problems.map(function (p) {
                        return '<p class="text-[10px] font-bold text-amber-400">' + escapeHtml(p.reason) + '</p>';
                    }).join('') + '</div>'
                    : '') +
                (feedback ? '<p class="text-[10px] font-bold text-gray-400 pt-2">' + escapeHtml(feedback.summary || '') + '</p>' : '') +
                (detail && detail.next ? '<p class="text-[9px] font-black uppercase tracking-widest text-gray-500">' + escapeHtml(nextLine(detail)) + '</p>' : '') +
            '</div>'
        );
    }
    host.innerHTML = cards.join('');
}

// What happened to this piece, in sentences, straight from the record. The missing
// parts are named as missing: a record that is not complete says so rather than
// looking finished.
async function openCustomerQuality(itemId) {
    const host = document.getElementById('qual-cust-' + itemId);
    if (!host) return;
    if (!host.classList.contains('hidden')) { host.classList.add('hidden'); return; }
    host.classList.remove('hidden');
    host.innerHTML = '<p class="text-[9px] font-bold text-gray-500">' + (currentLang === 'ar' ? 'بنقرأ السجل...' : 'Reading the record...') + '</p>';
    try {
        const res = await fetch(`${API_BASE}/quality/order-items/${itemId}/summary`, { credentials: 'include' });
        const data = await res.json().catch(function () { return {}; });
        if (!res.ok) throw new Error(serverMessage(data) || 'Could not read the record');
        const sentences = data.sentences || [];
        host.innerHTML =
            '<p class="text-[9px] font-black uppercase tracking-widest ' + (data.complete ? 'text-green-400' : 'text-amber-400') + '">' +
            (data.complete
                ? (currentLang === 'ar' ? 'كل سطر في السجل وراه مستند' : 'Every line of this record has something behind it')
                : (currentLang === 'ar' ? 'السجل لسه ناقص' : 'This record is not complete yet')) + '</p>' +
            sentences.map(function (sentence) {
                return '<p class="text-[10px] font-bold text-gray-300">' + escapeHtml(sentence) + '</p>';
            }).join('');
    } catch (err) {
        host.innerHTML = '<p class="text-[9px] font-bold text-red-400">' + escapeHtml(err.message || 'Could not read the record') + '</p>';
    }
}

async function acceptQuotation(revisionId, itemId) {
    const out = document.getElementById('q-cust-result-' + itemId);
    try {
        const res = await fetch(`${API_BASE}/quotation-revisions/${revisionId}/accept`, { method: 'POST', credentials: 'include' });
        const data = await res.json().catch(function () { return {}; });
        if (!res.ok) throw new Error(serverMessage(data) || 'Could not accept the quotation');
        if (out) { out.className = 'text-[9px] font-bold text-green-400'; out.textContent = 'Accepted. The order now carries this revision.'; }
        await openCustomerQuotation(itemId);
        await openCustomerQuotation(itemId);
    } catch (err) {
        if (out) { out.className = 'text-[9px] font-bold text-red-400'; out.textContent = err.message || 'Could not accept the quotation'; }
    }
}

async function askQuotationQuestion(revisionId, itemId) {
    const question = window.prompt('What would you like to ask about this quotation?', '');
    if (!question || question.trim().length < 5) return;
    const out = document.getElementById('q-cust-result-' + itemId);
    try {
        const res = await fetch(`${API_BASE}/quotation-revisions/${revisionId}/question`, {
            method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ question: question.trim() })
        });
        const data = await res.json().catch(function () { return {}; });
        if (!res.ok) throw new Error(serverMessage(data) || 'Could not send the question');
        if (out) { out.className = 'text-[9px] font-bold text-primary-gold'; out.textContent = 'Sent. The designer sees your question.'; }
        await openCustomerQuotation(itemId);
        await openCustomerQuotation(itemId);
    } catch (err) {
        if (out) { out.className = 'text-[9px] font-bold text-red-400'; out.textContent = err.message || 'Could not send the question'; }
    }
}

// The two buttons above are wired through one delegated handler.
document.addEventListener('click', function (event) {
    const q = event.target && event.target.closest ? event.target.closest('[data-quotation]') : null;
    if (q) { openCustomerQuotation(q.getAttribute('data-quotation')); }
    const qual = event.target && event.target.closest ? event.target.closest('[data-quality-cust]') : null;
    if (qual) { openCustomerQuality(qual.getAttribute('data-quality-cust')); }
});

// ---------------------------------------------------------------------------
// Fabric substitution: the designer proposes, the customer decides.
//
// The price difference is arithmetic on the library's own numbers. A quote-only
// fabric has no number to compare, so the panel says that instead of showing a zero
// that would read like a saving.
// ---------------------------------------------------------------------------

async function openSubstitutionForm(itemId) {
    const host = document.getElementById('sub-host-' + itemId);
    if (!host) return;
    if (!host.classList.contains('hidden')) { host.classList.add('hidden'); return; }
    host.classList.remove('hidden');
    host.innerHTML = '<p class="text-[9px] font-bold text-gray-500">Reading the fabrics...</p>';
    try {
        const [materialsRes, subRes] = await Promise.all([
            fetch(`${API_BASE}/materials`, { credentials: 'include' }),
            fetch(`${API_BASE}/order-items/${itemId}/substitution`, { credentials: 'include' })
        ]);
        const materials = await materialsRes.json().catch(function () { return []; });
        const sub = await subRes.json().catch(function () { return {}; });
        const onOrder = sub.material_on_order || {};
        const options = (Array.isArray(materials) ? materials : [])
            .filter(function (m) { return Number(m.id) !== Number(onOrder.id); })
            .map(function (m) {
                const price = m.quote_only || m.price_amount === null ? 'quote only' : formatPrice(m.price_amount) + ' ' + (m.price_unit || '');
                return '<option value="' + m.id + '">' + escapeHtml(m.name) + ' · ' + escapeHtml(price) + ' · ' + escapeHtml(m.availability_label || m.availability || '') + '</option>';
            }).join('');
        const current = sub.current;
        host.innerHTML =
            '<div class="space-y-2 p-3 rounded-xl bg-black/20 border border-white/10">' +
            (onOrder.name ? '<p class="text-[9px] font-bold text-gray-400">On the order: ' + escapeHtml(onOrder.name) + '</p>' : '') +
            (current && current.state === 'proposed' ? '<p class="text-[9px] font-bold text-primary-gold">Waiting for the customer: ' + escapeHtml(current.to_name) + '</p>' : '') +
            (current && current.state === 'approved' ? '<p class="text-[9px] font-bold text-green-400">Customer approved ' + escapeHtml(current.to_name) + '</p>' : '') +
            (current && current.state === 'declined' ? '<p class="text-[9px] font-bold text-red-400">Customer declined ' + escapeHtml(current.to_name) + '</p>' : '') +
            '<select id="sub-to-' + itemId + '" class="w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-xs text-white">' + (options || '<option value="">No other fabric in the library</option>') + '</select>' +
            '<textarea id="sub-reason-' + itemId + '" rows="2" placeholder="Why: the customer reads this" class="w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-xs text-white"></textarea>' +
            '<button type="button" onclick="proposeSubstitution(' + itemId + ', this)" class="w-full bg-primary-gold text-black py-2 rounded-xl text-[9px] font-black uppercase tracking-widest">Propose this fabric</button>' +
            '<p id="sub-result-' + itemId + '" class="text-[9px] font-bold text-gray-500"></p>' +
            '</div>';
    } catch (err) {
        host.innerHTML = '<p class="text-[9px] font-bold text-red-400">' + escapeHtml(err.message || 'Could not read the fabrics') + '</p>';
    }
}

async function proposeSubstitution(itemId, btn) {
    const out = document.getElementById('sub-result-' + itemId);
    const payload = {
        to_material_id: (document.getElementById('sub-to-' + itemId) || {}).value,
        reason: (document.getElementById('sub-reason-' + itemId) || {}).value
    };
    if (btn) btn.disabled = true;
    try {
        const res = await fetch(`${API_BASE}/order-items/${itemId}/substitution`, {
            method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload)
        });
        const data = await res.json().catch(function () { return {}; });
        if (!res.ok) throw new Error(serverMessage(data) || 'Could not propose the fabric');
        const impact = data.impact || {};
        if (out) {
            out.className = 'text-[9px] font-bold text-green-400';
            out.textContent = impact.comparable
                ? 'Sent. The customer sees a difference of ' + formatPrice(Math.abs(impact.delta)) + (impact.delta >= 0 ? ' more' : ' less') + '.'
                : 'Sent. ' + (impact.reason || 'No comparable price.');
        }
    } catch (err) {
        if (out) { out.className = 'text-[9px] font-bold text-red-400'; out.textContent = err.message || 'Could not propose the fabric'; }
        if (btn) btn.disabled = false;
    }
}

// The customer's side: what is being changed, what it costs, and two buttons.
async function openCustomerSubstitution(itemId) {
    const host = document.getElementById('sub-cust-' + itemId);
    if (!host) return;
    if (!host.classList.contains('hidden')) { host.classList.add('hidden'); return; }
    host.classList.remove('hidden');
    host.innerHTML = '<p class="text-[9px] font-bold text-gray-500">Reading the proposal...</p>';
    try {
        const res = await fetch(`${API_BASE}/order-items/${itemId}/substitution`, { credentials: 'include' });
        const data = await res.json().catch(function () { return {}; });
        const current = data.current;
        if (!current) {
            host.innerHTML = '<p class="text-[9px] font-bold text-gray-500">No fabric change has been proposed for this piece.</p>';
            return;
        }
        const money = current.comparable
            ? '<p class="text-[10px] font-bold text-white">' + formatPrice(Math.abs(current.delta)) + (current.delta > 0 ? ' more' : (current.delta < 0 ? ' less' : ' the same')) + ' than the fabric on the order</p>'
            : '<p class="text-[10px] font-bold text-amber-400">' + escapeHtml(current.comparison_note || 'The two fabrics cannot be compared on price.') + '</p>';
        host.innerHTML =
            '<p class="text-[10px] font-black uppercase tracking-widest ' + (current.state === 'proposed' ? 'text-primary-gold' : (current.state === 'approved' ? 'text-green-400' : 'text-gray-500')) + '">' + escapeHtml(current.label) + '</p>' +
            '<p class="text-[10px] font-bold text-white">' + escapeHtml(current.from_name || 'the fabric on the order') + ' → ' + escapeHtml(current.to_name) + '</p>' +
            '<p class="text-[10px] font-bold text-gray-400">' + escapeHtml(current.reason || '') + '</p>' + money +
            (current.state === 'proposed' ? '<div class="flex flex-wrap gap-2 pt-2">' +
                '<button type="button" onclick="decideSubstitution(' + current.id + ',' + itemId + ',\'approve\')" class="px-4 py-2 rounded-xl bg-primary-cyan text-black text-[9px] font-black uppercase tracking-widest">Approve the change</button>' +
                '<button type="button" onclick="decideSubstitution(' + current.id + ',' + itemId + ',\'decline\')" class="px-4 py-2 rounded-xl bg-white/10 text-white text-[9px] font-black uppercase tracking-widest">Keep the original fabric</button>' +
                '</div>' : '') +
            '<p id="sub-cust-result-' + itemId + '" class="text-[9px] font-bold text-gray-500"></p>';
    } catch (err) {
        host.innerHTML = '<p class="text-[9px] font-bold text-red-400">' + escapeHtml(err.message || 'Could not read the proposal') + '</p>';
    }
}

async function decideSubstitution(id, itemId, decision) {
    const out = document.getElementById('sub-cust-result-' + itemId);
    try {
        const res = await fetch(`${API_BASE}/substitutions/${id}/decide`, {
            method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ decision: decision })
        });
        const data = await res.json().catch(function () { return {}; });
        if (!res.ok) throw new Error(serverMessage(data) || 'Could not save your answer');
        if (out) {
            out.className = 'text-[9px] font-bold text-green-400';
            out.textContent = decision === 'approve' ? 'Approved. The order now uses this fabric.' : 'Kept as it was.';
        }
        await openCustomerSubstitution(itemId);
    } catch (err) {
        if (out) { out.className = 'text-[9px] font-bold text-red-400'; out.textContent = err.message || 'Could not save your answer'; }
    }
}

document.addEventListener('click', function (event) {
    const s = event.target && event.target.closest ? event.target.closest('[data-substitution]') : null;
    if (s) { openCustomerSubstitution(s.getAttribute('data-substitution')); }
});
