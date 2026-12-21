// LUMINA Arabic layer.
//
// Every page keeps its English in the HTML, which stays the source of truth: this
// file carries the Arabic for each visible string and swaps it in when the visitor
// chooses Arabic. Nothing is duplicated into the markup, so a page cannot end up
// with an English body and an Arabic label, and a string that has no translation
// stays in English rather than turning into a key like "nav_home".
//
// What it translates: every text node on the page, the title, and the placeholder,
// title, aria-label, alt and button-value attributes. What it leaves alone: script
// and style content, anything marked data-no-i18n, and the small set of elements
// the older data-i18n dictionary in script.js owns.
//
// It also translates text that arrives later: cards, order rows and toasts are
// rendered by JavaScript after the page loads, and the observer picks them up.
//
// The choice is kept in the same `lang` cookie the site already used, so the two
// mechanisms cannot disagree, and <html dir> is set before the body paints so the
// page does not flip direction after it is visible.

(function () {
    'use strict';

    var DICT = {
    "AI Creations": "تصاميم الذكاء الاصطناعي",
    "Sales Orders": "طلبات البيع",
    "Your fit passport": "جواز المقاس الخاص بك",
    "Select Designer": "اختر المصمم",
    "Current policy · Updated 20 December 2026": "سياسة سارية · آخر تحديث 20 ديسمبر 2026",
    "Current policy · Updated 19 December 2026": "سياسة سارية · آخر تحديث 19 ديسمبر 2026",
"Current policy · Updated 21 December 2026": "سياسة سارية · آخر تحديث 21 ديسمبر 2026",
"Current policy · Updated 20 December 2026": "سياسة سارية · آخر تحديث 20 ديسمبر 2026",
    "LUMINA is a managed custom-clothing service run from Egypt. LUMINA sets the price of every piece, takes the order, and sees it through: an independent designer designs the piece, a LUMINA-approved workshop makes it, and LUMINA checks it before it ships. You deal with LUMINA, not with the designer. Orders placed today complete as test payments, so nothing is charged and nothing is shipped.": "LUMINA خدمة مُدارة للملابس على المقاس، تعمل من مصر. LUMINA هي التي تحدد سعر كل قطعة، وتستلم الطلب، وتتابعه حتى النهاية: مصمم مستقل يصمم القطعة، وورشة معتمدة من LUMINA تصنعها، وLUMINA تراجعها قبل الشحن. تعاملك مع LUMINA لا مع المصمم. والطلبات اليوم تُكمل كدفع تجريبي، فلا يُحصَّل مبلغ ولا يُشحن شيء.",
    "Designers are independent and they design. They do not make the piece and they do not set its price; LUMINA sets the price of every piece.": "المصممون مستقلون وهم يصممون. لا يصنعون القطعة ولا يحددون سعرها؛ LUMINA هي التي تحدد سعر كل قطعة.",
    "LUMINA runs the site, the order and the check before shipping. The piece itself is made by the designer who listed it, and LUMINA is the one you deal with.": "LUMINA تدير الموقع والطلب والمراجعة قبل الشحن. والقطعة نفسها يصنعها المصمم الذي عرضها، والتعامل مع LUMINA.",
    "Each piece shows its own price, and that price is LUMINA's. The cart adds a flat shipping charge of EGP 50 and shows the total before you submit. No tax is added to an order. The server recalculates the same numbers from the same constants when the order is recorded, so the amount on screen and the amount stored agree.": "كل قطعة تُعرض بسعرها، وهذا السعر تحدده LUMINA. والسلة تضيف شحنًا ثابتًا 50 ج.م وتعرض الإجمالي قبل الإرسال. ولا تُضاف ضريبة على الطلب. والخادم يعيد حساب الأرقام نفسها من الثوابت نفسها عند تسجيل الطلب، فيتفق ما تراه على الشاشة مع ما يُحفظ.",
    "A piece is made for you after you order it. For a made-to-measure piece you record your measurements in the wizard, we check the sheet before anything is cut, and the numbers are frozen with the order. For a piece sold by size, the measurements behind that size are the designer's. Every order moves through five stages, and you follow it in your dashboard: waiting for payment, processing, confirmed, shipped and delivered. The piece itself moves through its own stages as it is made: in production, quality check, and out for delivery. Made-to-measure work takes time, and the time depends on the piece.": "القطعة تُصنع لك بعد أن تطلبها. في القطعة على المقاس تسجّل مقاساتك في المعالج، ونراجع الورقة قبل أي قص، وتُجمَّد الأرقام مع الطلب. وفي القطعة المباعة بالمقاس، المقاسات التي يقف عليها ذلك المقاس هي مقاسات المصمم. كل طلب يمرّ بخمس مراحل وتتابعها في لوحة التحكم: بانتظار الدفع، قيد المعالجة، تم التأكيد، تم الشحن، وتم التوصيل. والقطعة نفسها تمرّ بمراحلها أثناء التصنيع: قيد التنفيذ، فحص الجودة، وخارج للتوصيل. والعمل على المقاس يأخذ وقتًا، والوقت يختلف من قطعة لأخرى.",
    "A piece made for you cannot be returned because you changed your mind once it is in production. A defect is a different matter: you have 30 days from delivery to report one, and we repair or remake the piece at our cost, or refund it if it cannot be put right. If you want to return an unused piece, you have 14 days from delivery. No order is charged anything today, because the checkout still runs test payments.": "القطعة المصنوعة لك لا تُرجع بسبب تغيّر رأيك بعد بدء التنفيذ. أما العيب فحكمه مختلف: لك 30 يومًا من التسليم للإبلاغ عنه، ونصلح القطعة أو نعيد تصنيعها على حسابنا، أو نرد ثمنها إن تعذّر إصلاحها. وإن أردت إرجاع قطعة لم تُستخدم فلك 14 يومًا من التسليم. ولا يُحصَّل أي مبلغ اليوم، لأن الدفع ما زال تجريبيًا.",
    "LUMINA measures you: the wizard walks you through a few numbers, an on-device camera check helps you take them, and the sheet is frozen with the order so the piece is cut from the numbers you confirmed. A made-to-measure piece that misses by more than 1 cm against that frozen sheet is put right at our cost, with one free alteration if the fit needs it.": "LUMINA تقيس لك: المعالج يمشي معك في بضعة أرقام، وفحص الكاميرا على جهازك يساعدك في أخذها، ثم تُثبَّت الورقة مع الطلب لتُقصّ القطعة على الأرقام التي أكدتها. والقطعة التي تختلف بأكثر من 1 سم عن تلك الورقة المثبَّتة تُصلَح على حسابنا، مع تعديل واحد مجاني إن احتاج المقاس.",
    "A size you chose that matches the measurements printed on the product page. Tell us anyway and we will say what can be done, but the fit guarantee covers a piece cut from your own sheet, not a size you picked yourself.": "مقاس اخترته أنت ويطابق المقاسات المطبوعة في صفحة القطعة. أخبرنا على أي حال وسنقول ما يمكن فعله، لكن ضمان المقاس يشمل القطعة المقصوصة على ورقتك، لا مقاسًا اخترته بنفسك.",
"+ Add a piece": "+ أضف قطعة",
", and it appears in your dashboard.": "، وتظهر في لوحة التحكم.",
", and marks it as a test payment in your dashboard, in the confirmation email, in the designer portal and in the admin console. The designer is told the piece is a test and not to ship it.": "، ويُسجَّل كدفعة تجريبية في لوحة التحكم، وفي رسالة التأكيد، وفي بوابة المصمم، وفي لوحة الإدارة. ويُبلَّغ المصمم بأن القطعة تجريبية وألّا يشحنها.",
", and the reply comes from the same address that confirmed the order.": "، ويأتي الرد من نفس العنوان الذي أكّد الطلب.",
", as soon as you want to stop an order. If the piece has not gone into production we cancel it and nothing is charged. If it has already started, we tell you what can still be done.": "، بمجرد أن تريد إيقاف طلب. إذا لم تدخل القطعة التنفيذ نلغيه ولا يُحصَّل شيء. وإذا بدأ التنفيذ، نخبرك بما يمكن فعله.",
". The designer moves it along and you can follow it in your dashboard. Made-to-measure work takes time, and the time depends on the piece.": ". يدفع المصمم الطلب خطوة بخطوة، وتتابعه من لوحة التحكم. العمل على المقاس يحتاج وقتًا، والوقت يختلف من قطعة لأخرى.",
". The designer moves their own piece along and you can follow it in your dashboard. How long a piece takes depends on the piece and on the designer, and it is measured in days rather than hours.": ". يدفع المصمم قطعته خطوة بخطوة، وتتابعها من لوحة التحكم. المدة تعتمد على القطعة وعلى المصمم، وتُحسب بالأيام لا بالساعات.",
". Those numbers come from the designer of that piece, not from a LUMINA size chart, so the same label on two pieces can measure differently. The size has to be chosen before a piece can be added to the cart, and the size you choose is recorded on the order.": ". هذه المقاسات من مصمم القطعة نفسه، لا من جدول مقاسات LUMINA، لذلك قد يختلف المقاس نفسه بين قطعتين. يجب اختيار المقاس قبل إضافة القطعة إلى السلة، والمقاس الذي تختاره يُسجَّل على الطلب.",
"7 Uploads Per Week": "7 رفعات في الأسبوع",
": a one character flag that only tells the page a session probably exists.": ": علامة من حرف واحد تخبر الصفحة فقط أن هناك جلسة على الأرجح.",
": a signed cookie the browser cannot read, holding your account id, which expires after seven days.": ": كوكي موقّع لا يستطيع المتصفح قراءته، يحمل رقم حسابك، وينتهي بعد سبعة أيام.",
": remember your language and your light or dark choice.": ": يحفظ لغتك واختيارك للوضع الفاتح أو الداكن.",
"A bulk request with a deadline and a size distribution, one quotation, a sample the business approves before anything is cut, and delivery in batches where every unit carries a code back to its run. Sizes are counts. This page never asks for anyone's measurements.": "طلب بالجملة له موعد نهائي وتوزيع للمقاسات، وعرض سعر واحد، وعيّنة تعتمدها الشركة قبل قص أي شيء، وتسليم على دفعات تحمل كل قطعة فيها رمزًا يعود إلى دفعتك. المقاسات هنا أعداد. هذه الصفحة لا تطلب مقاسات أي شخص.",
"A change of mind after production has started.": "تغيير الرأي بعد بدء التنفيذ.",
"A deadline is the order date plus the lead time on the listing.": "الموعد النهائي هو تاريخ الطلب مضافًا إليه مدة التنفيذ المعلنة في الإعلان.",
"A delivered order keeps the numbers the piece was cut from, as part of the order record, without the sheet.": "الطلب المُسلَّم يحتفظ بالمقاسات التي قُصّت عليها القطعة، كجزء من سجل الطلب، دون ورقة المقاسات.",
"A designer joins a group with an invite code like everyone else, and proposes from inside it. Proposals are visible to the group only: there is no public marketplace of designers here.": "المصمم ينضم إلى المجموعة برمز دعوة مثل أي شخص آخر، ويقدّم أفكاره من داخلها. الاقتراحات يراها أعضاء المجموعة فقط: لا يوجد سوق عام للمصممين هنا.",
"A few numbers around the body. Best with someone helping with the shoulder and the sleeve.": "بضعة أرقام حول الجسم. الأفضل أن يساعدك أحد في الكتف والكم.",
"A few numbers, about five minutes. We check them before anything is cut.": "بضعة أرقام، نحو خمس دقائق. نراجعها قبل قص أي شيء.",
"A link, if you have one": "رابط، إن كان لديك واحد",
"A listing's pictures are deleted when the listing is deleted. A company logo is deleted when it is replaced or the company is removed.": "صور الإعلان تُحذف عند حذف الإعلان. وشعار الشركة يُحذف عند استبداله أو عند حذف الشركة.",
"A number with no source recorded stays unmarked. We do not fill that in.": "الرقم الذي لا مصدر له يبقى بلا علامة. ولا نملأ ذلك من عندنا.",
"A piece I own that fits": "قطعة أملكها ومقاسها مناسب",
"A piece is made for you after you order it. You choose the size at checkout, and the measurements behind that size are the designer's. Each piece moves through four stages:": "القطعة تُصنع لك بعد طلبها. تختار المقاس عند إتمام الطلب، والمقاسات التي يقف عليها هذا المقاس هي مقاسات المصمم. كل قطعة تمر بأربع مراحل:",
"A piece made for you cannot be returned because you changed your mind once it is in production. If a piece arrives damaged, faulty or not what you agreed, tell us as soon as you can after delivery and we put it right: a repair or a remake at our cost, and a refund if it cannot be put right. No order is charged anything today, because the checkout still runs test payments.": "القطعة المصنوعة لك لا يمكن إرجاعها بسبب تغيير رأيك بعد بدء التنفيذ. إذا وصلت القطعة تالفة أو معيبة أو مختلفة عمّا اتُّفق عليه، أخبرنا في أقرب وقت بعد التسليم ونصلحها: إصلاح أو إعادة تصنيع على حسابنا، واسترداد إن تعذّر إصلاحها. لا يُحصَّل أي مبلغ على أي طلب اليوم، لأن الدفع ما زال تجريبيًا.",
"A piece that arrives damaged, faulty or not as agreed is put right as the": "القطعة التي تصل تالفة أو معيبة أو مختلفة عمّا اتُّفق عليه تُصلَح وفقًا لـ",
"A refund goes back the way the piece was paid for. Today no money is taken, so there is nothing to refund on an order: a test order is simply cancelled, and nothing is collected for it later.": "المبلغ المسترد يعود بنفس طريقة الدفع. اليوم لا يُحصَّل أي مبلغ، فلا يوجد ما يُرد على طلب: الطلب التجريبي يُلغى فقط، ولا يُحصَّل عليه شيء لاحقًا.",
"A size you chose that matches the measurements printed on the product page. Tell us anyway and we will say what can be done, but there is no guarantee.": "مقاس اخترته ويطابق المقاسات المطبوعة في صفحة القطعة. أخبرنا على أي حال وسنقول ما يمكن فعله، لكن دون ضمان.",
"AI Design": "تصميم بالذكاء الاصطناعي",
"AI Studio": "استوديو الذكاء الاصطناعي",
"AI Studio | LUMINA - Generate AI Fashion Designs": "استوديو الذكاء الاصطناعي | LUMINA - صمّم أزياء بالذكاء الاصطناعي",
"AI designs": "تصاميم الذكاء الاصطناعي",
"AI studio": "استوديو الذكاء الاصطناعي",
"About a design or the studio": "بخصوص تصميم أو الاستوديو",
"About a piece or a designer": "بخصوص قطعة أو مصمم",
"About an order": "بخصوص طلب",
"About you": "بخصوصك",
"About your data": "بخصوص بياناتك",
"About your work": "بخصوص عملك",
"Acceptable use": "الاستخدام المقبول",
"Account Type": "نوع الحساب",
"Account details while the account exists.": "بيانات الحساب ما دام الحساب قائمًا.",
"Accounts on the store, their order history and lifetime spend.": "الحسابات على المتجر، وسجل طلباتها، وإجمالي ما أنفقته.",
"Activate Premium Access": "فعّل الوصول المميز",
"Add a material": "أضف خامة",
"Add to Cart": "أضف إلى السلة",
"Address": "العنوان",
"Administrator": "مسؤول",
"After a piece is delivered: what you answer about the fit, and the sheet version the piece was cut from.": "بعد تسليم القطعة: إجابتك عن المقاس، ونسخة ورقة المقاسات التي قُصّت منها القطعة.",
"All listings with their stock and review state. Renaming a listing corrects the title a customer sees, without SQL.": "كل الإعلانات مع مخزونها وحالة مراجعتها. تعديل اسم الإعلان يصحّح العنوان الذي يراه العميل، دون SQL.",
"All pieces": "كل القطع",
"Along the way: your cart, your favourites, any rating or comment you post on a piece, and any design you publish from the studio.": "على الطريق: سلتك، ومفضلاتك، وأي تقييم أو تعليق تنشره على قطعة، وأي تصميم تنشره من الاستوديو.",
"Already have an account?": "لديك حساب بالفعل؟",
"Amount": "المبلغ",
"An order placed today is a test payment: it costs nothing, it is recorded, and the designer is told to make the piece but not to ship it. No delivery service has been chosen yet, so nothing is being shipped.": "الطلب المقدَّم اليوم دفعة تجريبية: لا يكلّف شيئًا، ويُسجَّل، ويُبلَّغ المصمم بأن يصنع القطعة دون أن يشحنها. لم تُختر بعد أي خدمة توصيل، لذا لا شيء يُشحن.",
"Analytics": "التحليلات",
"Any image you upload: a profile photo, the pictures on a listing if you are a designer, a company logo if you use LUMINA for Business, and any image the studio generates for you.": "أي صورة ترفعها: صورة الملف الشخصي، وصور الإعلان إن كنت مصممًا، وشعار الشركة إن كنت تستخدم LUMINA للأعمال، وأي صورة يولّدها الاستوديو لك.",
"Anything the designer should know? (optional)": "هل هناك ما يجب أن يعرفه المصمم؟ (اختياري)",
"Apply Adjustments": "طبّق التعديلات",
"Ask what is stored on your account: email us and we will tell you.": "اسأل عمّا هو محفوظ في حسابك: راسلنا بالبريد وسنخبرك.",
"Asset Distribution": "توزيع القطع",
"Assets Sold": "القطع المبيعة",
"At least 20 characters (0/20)": "20 حرفًا على الأقل (0/20)",
"At least one image": "صورة واحدة على الأقل",
"Athletic": "رياضي",
"Auto-detect or enter address": "تحديد تلقائي أو إدخال العنوان",
"Back": "رجوع",
"Back to the catalogue": "رجوع إلى الكتالوج",
"Back to the collection": "رجوع إلى المجموعة",
"Back to your space": "رجوع إلى مساحتك",
"Balance before shipping": "المتبقي قبل الشحن",
"Before production starts": "قبل بدء التنفيذ",
"Being made": "قيد التصنيع",
"Your share on live orders": "حصتك من الطلبات الجارية",
"Clothing designed by independent designers and made in approved workshops. LUMINA is where the two of you meet.": "ملابس يصممها مصممون مستقلون وتصنعها ورش معتمدة. وفي LUMINA يلتقي الطرفان.",
"Customer note": "ملاحظة العميل",
"Ship to": "الشحن إلى",
"Order total": "إجمالي الطلب",
"Quotation": "عرض سعر",
"Substitute fabric": "استبدال القماش",
"Nothing with a deadline yet. A deadline appears once an order has a lead time on its listing.": "لا شيء له موعد نهائي بعد. يظهر الموعد عندما يكون للطلب مدة تنفيذ في صفحته.",
"A deadline is the order date plus the lead time on the listing.": "الموعد النهائي هو تاريخ الطلب زائد مدة التنفيذ المذكورة في صفحة القطعة.",
"Billing address": "عنوان الفاتورة",
"Body Type": "نوع الجسم",
"Both of these are live and both are published in the footer of every page:": "كلاهما يعمل، وكلاهما منشور في تذييل كل صفحة:",
"Both reach a person, not a ticket queue. We answer as quickly as the day allows, and we do not promise a response time we cannot keep yet.": "كلاهما يصل إلى شخص، لا إلى نظام تذاكر. نرد بأسرع ما يسمح به اليوم، ولا نَعِد بزمن رد لا نستطيع الالتزام به بعد.",
"Branding: embroidery, print, labels, colours": "العلامة: تطريز، طباعة، لافتات، ألوان",
"Browse Collection": "تصفّح المجموعة",
"Browse the collection": "تصفّح المجموعة",
"COLLECTIONS": "مختارة",
"COMPANY PROFILE": "ملف الشركة",
"CREATE THE GROUP": "أنشئ المجموعة",
"CURATED": "مجموعات",
"Changes to these terms": "تغييرات على هذه الشروط",
"Changes to this policy": "تغييرات على هذه السياسة",
"Check it with a photo (optional)": "تحقّق منها بصورة (اختياري)",
"Check the numbers": "راجع الأرقام",
"Check your fit": "راجع مقاسك",
"Checkout": "إتمام الطلب",
"Chest": "الصدر",
"Choose a piece, or bring your own idea": "اختر قطعة، أو ائت بفكرتك",
"A bulk request with a deadline and a size distribution, one quotation, a sample the business approves before anything is cut, and delivery in batches where every unit carries a code back to its run. Sizes are counts. This page never asks for anyone's measurements.": "طلب بالجملة بموعد نهائي وتوزيع للمقاسات، وعرض سعر واحد، وعيّنة تعتمدها الشركة قبل قص أي قطعة، وتسليم على دفعات تحمل كل قطعة فيها رمزًا يعود إلى دورتها. المقاسات هنا أعداد. هذه الصفحة لا تطلب مقاسات أي شخص.",
"A designer joins a group with an invite code like everyone else, and proposes from inside it. Proposals are visible to the group only: there is no public marketplace of designers here.": "ينضم المصمم إلى المجموعة برمز دعوة مثل أي شخص آخر، ويقدّم مقترحه من داخلها. المقترحات يراها أعضاء المجموعة فقط: لا يوجد هنا سوق عام للمصممين.",
"One group, one occasion, one deadline. Each participant records their own measurements and approves their own specification. No other member of the group, and not the organiser, can read your numbers. LUMINA reads them to make the piece, and the designer receives them on a cut sheet without your name or your photos.": "مجموعة واحدة، ومناسبة واحدة، وموعد نهائي واحد. كل مشارك يسجّل مقاساته ويوافق على مواصفاته. لا يقرأ مقاساتك أي عضو آخر في المجموعة، ولا المنظِّم. تقرأها LUMINA لتنفيذ القطعة، ويصل المصمم في ورقة القص بلا اسمك ولا صورك.",
"Choose photo": "اختر صورة",
"Choosing a piece and completing the checkout places an order for that piece at the price shown.": "اختيار قطعة وإتمام الطلب يعني تسجيل طلب لتلك القطعة بالسعر المعروض.",
"Clear": "مسح",
"Close": "إغلاق",
"Close the account: email us and we remove the personal details, keeping only the order record described above.": "إغلاق الحساب: راسلنا بالبريد ونحذف البيانات الشخصية، ونحتفظ فقط بسجل الطلب الموصوف أعلاه.",
"Clothing designed and made by independent designers. LUMINA is where the two of you meet.": "ملابس يصممها مصممون مستقلون وتصنعها ورش معتمدة. LUMINA هي المكان الذي تلتقي فيه أنتما.",
"Clothing designed with you, cut to your measurements, and delivered. Browse the store, or design your own piece in the studio.": "ملابس تُصمَّم معك، وتُقصّ على مقاسك، وتُسلَّم. تصفّح المتجر، أو صمّم قطعتك في الاستوديو.",
"Cloudflare Workers AI generates the images in the studio. The prompt you write is sent to it from our server.": "Cloudflare Workers AI يولّد الصور في الاستوديو. الوصف الذي تكتبه يُرسل إليه من سيرفرنا.",
"Cloudinary hosts the product images.": "Cloudinary تستضيف صور القطع.",
"Collection": "المجموعة",
"Color Palette": "لوحة الألوان",
"Colors": "الألوان",
"Colour": "اللون",
"Commit Changes": "حفظ التغييرات",
"Company name": "اسم الشركة",
"Complete your order": "أكمل طلبك",
"Complete your purchase": "أكمل شراءك",
"Confirm": "تأكيد",
"Confirm Password": "تأكيد كلمة المرور",
"Confirm password": "أكّد كلمة المرور",
"Console": "لوحة الإدارة",
"Console sections": "أقسام لوحة الإدارة",
"Contact": "تواصل",
"Contact LUMINA": "تواصل مع LUMINA",
"Contact LUMINA | LUMINA": "تواصل مع LUMINA | LUMINA",
"Contact person": "الشخص المسؤول",
"Contact us": "راسلنا",
"Continue Shopping": "متابعة التسوق",
"Conversations": "المحادثات",
"Cookies": "الكوكيز",
"Correct your details yourself in your dashboard, or ask us to.": "صحّح بياناتك بنفسك من لوحة التحكم، أو اطلب منا ذلك.",
"Counted from the rows that exist: orders, cancellations and their reasons, feedback, delivery against the lead time each listing promised, and the margin against the estimate the order carried. A rate is only shown as a result once there are at least five records behind it; below that the screen says so instead of printing a number that would read like an answer.": "محسوبة من الصفوف الموجودة فعلًا: الطلبات، والإلغاءات وأسبابها، والتقييمات، والتسليم مقابل مدة التنفيذ التي وعد بها كل إعلان، والهامش مقابل التقدير الذي حمله الطلب. لا يُعرض معدّل كنتيجة إلا إذا كان خلفه خمسة سجلات على الأقل؛ وأقل من ذلك تقول الشاشة ذلك بدلًا من طباعة رقم يبدو كإجابة.",
"Create Account": "إنشاء حساب",
"Create an account": "أنشئ حسابًا",
"Create your LUMINA account": "أنشئ حسابك في LUMINA",
"Creating your design...": "جارٍ إنشاء تصميمك...",
"Creations": "الإبداعات",
"Curated Personal Collection": "مجموعة شخصية مختارة",
"Current policy · Updated 11 December 2026": "السياسة السارية · آخر تحديث 11 ديسمبر 2026",
"Current policy · Updated 19 December 2026": "السياسة السارية · آخر تحديث 19 ديسمبر 2026",
"Custom pieces and production": "القطع المخصصة والتنفيذ",
"Customer": "عميل",
"Customers": "العملاء",
"Cyber-Punk Techwear": "ملابس تقنية بأسلوب سايبر بانك",
"DEADLINE": "الموعد النهائي",
"DESIGNERS": "المصممين",
"Damaged, faulty or not what you ordered is covered on the": "التلف أو العيب أو اختلاف الطلب مشمول في",
"Deep Onyx": "أونيكس غامق",
"Delivered pieces": "القطع المسلَّمة",
"Delivered pieces customers agreed to show. A piece is on the public page only when the customer said yes and you approved it here.": "قطع وافق العملاء على عرضها. لا تظهر القطعة في الصفحة العامة إلا إذا وافق العميل ووافقت أنت هنا.",
"Delivery": "التوصيل",
"Delivery address": "عنوان التوصيل",
"Delivery is not set up yet. There is no courier, no published delivery window, no tracking and no international shipping. The delivery address is collected at checkout and appears on the order, and that is the extent of it today.": "التوصيل غير مُفعّل بعد. لا توجد شركة شحن، ولا مدة توصيل معلنة، ولا تتبّع، ولا شحن دولي. عنوان التوصيل يُجمع عند إتمام الطلب ويظهر على الطلب، وهذا كل ما في الأمر اليوم.",
"Deposit": "العربون",
"Deposit now": "العربون الآن",
"Describe Your Vision": "صف رؤيتك",
"Description": "الوصف",
"Design Image": "صورة التصميم",
"Design Name": "اسم التصميم",
"Design your own piece": "صمّم قطعتك",
"Designer": "المصمم",
"Designer Feedbacks": "تقييمات المصمم",
"Designer Identity Management": "إدارة هوية المصمم",
"Designer Portal": "بوابة المصمم",
"Designer info": "بيانات المصمم",
"Designer piece": "قطعة مصمم",
"Designer | LUMINA": "مصمم | LUMINA",
"Designers": "المصممون",
"Designers and their pieces": "المصممون وقطعهم",
"Designers are independent. They set their own prices, sizes, colours and measurements.": "المصممون مستقلون. يحددون أسعارهم ومقاساتهم وألوانهم وقياساتهم بأنفسهم.",
"Designers create an account and publish from the designer portal. Every listing is reviewed before it appears in the catalogue. LUMINA sets the price of the piece and runs the measurements, and the designer is credited by name. Write to us if you want to know what the review looks at.": "المصممون ينشئون حساباً وينشرون من بوابة المصمم. كل إعلان يُراجَع قبل ظهوره في الكتالوج. وLUMINA هي التي تحدد سعر القطعة وتدير المقاسات، ويُذكر اسم المصمم على القطعة. راسلنا إن أردت معرفة ما تنظره المراجعة.",
"Designs you made in the studio": "تصاميم أنشأتها في الاستوديو",
"Details": "التفاصيل",
"Direct channels": "القنوات المباشرة",
"Discover our collection of one-off pieces": "اكتشف مجموعتنا من القطع الفريدة",
"Do not use the studio to make images of other people's designs or logos, or anything unlawful.": "لا تستخدم الاستوديو لعمل صور لتصاميم أو شعارات الآخرين، أو لأي شيء غير قانوني.",
"Don't have an account?": "ليس لديك حساب؟",
"Drop an image here, or choose a file": "أفلت صورة هنا، أو اختر ملفًا",
"Due this week": "مستحق هذا الأسبوع",
"ELITE DESIGNERS": "نخبة المصممين",
"Each garment needs its own numbers. We keep one sheet per garment.": "كل قطعة تحتاج أرقامها الخاصة. نحتفظ بورقة مقاسات لكل قطعة.",
"Each piece on an order moves through four stages:": "كل قطعة في الطلب تمر بأربع مراحل:",
"Each piece shows its own price. The cart adds a flat shipping charge of EGP 50 and shows the total before you submit. No tax is added to an order. The server recalculates the same numbers from the same constants when the order is recorded, so the amount on screen and the amount stored agree.": "كل قطعة تُظهر سعرها. تضيف السلة رسم شحن ثابتًا 50 جنيهًا وتعرض الإجمالي قبل الإرسال. لا تُضاف ضريبة على الطلب. والسيرفر يعيد حساب نفس الأرقام من نفس الثوابت عند تسجيل الطلب، فيتطابق المعروض مع المحفوظ.",
"Each product page names the designer who made the piece. The contact button there opens their channel for customers who already have an order with that designer. Before an order it stays closed on purpose, because the number is personal.": "كل صفحة قطعة تذكر المصمم الذي صنعها. زر التواصل هناك يفتح قناته للعملاء الذين لديهم طلب معه. قبل الطلب يبقى مغلقًا عن قصد، لأن الرقم شخصي.",
"Earnings": "الأرباح",
"Edit Profile": "تعديل الملف",
"Electric Blue": "أزرق كهربائي",
"Elegant": "أنيق",
"Email": "البريد الإلكتروني",
"Email address": "عنوان البريد الإلكتروني",
"Email and WhatsApp are the two channels LUMINA answers on today. There is no phone line and no contact form yet, and we would rather say so than leave a form that goes nowhere. The bubble in the corner is your messages inside LUMINA, not a live chat with an operator.": "البريد الإلكتروني وواتساب هما القناتان اللتان ترد عليهما LUMINA اليوم. لا يوجد خط هاتف ولا نموذج تواصل بعد، ونفضّل أن نقول ذلك بدلاً من ترك نموذج لا يوصل إلى أحد. والفقاعة في الزاوية هي رسائلك داخل LUMINA، وليست محادثة مباشرة مع موظف.",
"Email us with the order id, which starts": "راسلنا بالبريد مع رقم الطلب، الذي يبدأ بـ",
"Email us, or send a WhatsApp message, using the details in the footer. Include the order id so we can find the order straight away.": "راسلنا بالبريد، أو أرسل رسالة واتساب، باستخدام البيانات في التذييل. اذكر رقم الطلب حتى نجد الطلب فورًا.",
"Emerald Green": "أخضر زمردي",
"Empty Collection": "المجموعة فارغة",
"Enter address (e.g. Cairo, Egypt)": "أدخل العنوان (مثل: طنطا، مصر)",
"Enter design name": "أدخل اسم التصميم",
"Enter password": "أدخل كلمة المرور",
"Enter price": "أدخل السعر",
"Enter your delivery address": "أدخل عنوان التوصيل",
"Enter your email": "أدخل بريدك الإلكتروني",
"Enter your full address": "أدخل عنوانك بالكامل",
"Enter your full name": "أدخل اسمك بالكامل",
"Enter your name": "أدخل اسمك",
"Enter your password": "أدخل كلمة المرور",
"Every listing is reviewed before it appears in the catalogue.": "كل إعلان يُراجَع قبل ظهوره في الكتالوج.",
"Every number you have given us, where it came from, when it was confirmed, what changed between versions, and what the pieces we made said when you wore them. There is no score here: a number is either measured or it is not, and the page says which.": "كل رقم أعطيتنا إياه، ومن أين جاء، ومتى تم تأكيده، وما تغيّر بين النسخ، وما قالته القطع التي صنعناها عندما ارتديتها. لا توجد درجة تقييم هنا: الرقم إما مقيس أو ليس كذلك، والصفحة تقول أيّهما.",
"Every order placed, its items and shipping details. Changing a status here is what the customer sees on their dashboard.": "كل طلب تم تسجيله، وبنوده وبيانات الشحن. تغيير الحالة هنا هو ما يراه العميل في لوحة التحكم.",
"Every piece lists its own measurements in centimetres on the product page, in the form": "كل قطعة تعرض مقاساتها بالسنتيمتر في صفحة القطعة، بالشكل",
"Every piece on LUMINA is made for you, so the rules are different from a shop shelf. Here is what to expect, and what to do if something arrives wrong.": "كل قطعة في LUMINA تُصنع لك، لذلك القواعد تختلف عن رف متجر. هذا ما تتوقعه، وما تفعله إن وصل شيء غير سليم.",
"Every thread between a customer and a designer, plus the direct threads with designers. You are in all of them and can reply.": "كل محادثة بين عميل ومصمم، بالإضافة إلى المحادثات المباشرة مع المصممين. أنت في كلها ويمكنك الرد.",
"Example: A futuristic evening dress with holographic fabric, asymmetric cut, neon blue accents, and flowing silhouette...": "مثال: فستان سهرة مستقبلي بقماش هولوغرافي، قَصّة غير متناظرة، لمسات أزرق نيون، وانسيابية في القوام...",
"Executive": "الإدارة التنفيذية",
"Explore the store": "استكشف المتجر",
"Fast Delivery": "توصيل سريع",
"Favorites": "المفضلة",
"Feedback": "التقييم",
"Fill at least one size": "املأ مقاسًا واحدًا على الأقل",
"Studio pieces": "قطع الاستوديو",
"Studio pieces | LUMINA": "قطع الاستوديو | LUMINA",
"Fit": "المقاس",
"Fit & sizing": "المقاس والقياس",
"Forgot your password?": "نسيت كلمة المرور؟",
"Free Access": "وصول مجاني",
"Free Tier": "الخطة المجانية",
"From 10 units": "من 10 قطع",
"From 50 units": "من 50 قطعة",
"From your measurements": "من مقاساتك",
"From your sheet": "من ورقة مقاساتك",
"Full Name": "الاسم بالكامل",
"Futuristic": "مستقبلي",
"Gallery": "معرض الأعمال",
"Generate Design": "أنشئ تصميمًا",
"Generate New Asset": "أنشئ قطعة جديدة",
"Generate Your Own": "أنشئ تصميمك",
"Generated in the studio and ready to order": "مُصمَّمة في الاستوديو وجاهزة للطلب",
"Give accurate details, and keep them up to date.": "أعطِ بيانات دقيقة وحافظ على تحديثها.",
"Golden Yellow": "أصفر ذهبي",
"Google Fonts, Tailwind and unpkg serve the fonts, styling and icons that the pages load.": "Google Fonts وTailwind وunpkg توفّر الخطوط والتنسيقات والأيقونات التي تحمّلها الصفحات.",
"Groups belong to the account that created or joined them, so this page needs your account.": "المجموعات تنتمي إلى الحساب الذي أنشأها أو انضم إليها، لذا تحتاج هذه الصفحة إلى حسابك.",
"Browse pieces from LUMINA's designers. Every listing is reviewed before it reaches the storefront.": "تصفّح قطعًا من مصممي LUMINA. كل قطعة تُراجَع قبل وصولها إلى المتجر.",
"Height (cm)": "الطول (سم)",
"High detail": "تفاصيل عالية",
"History": "السجل",
"Home": "الرئيسية",
"Home Grid": "الشبكة الرئيسية",
"How LUMINA works | LUMINA": "كيف تعمل LUMINA | LUMINA",
"How a return starts today": "كيف يبدأ الإرجاع اليوم",
"How an order is recorded today": "كيف يُسجَّل الطلب اليوم",
"How did it fit?": "كيف جاء المقاس؟",
"How do you want to measure?": "كيف تحب أن تقيس؟",
"How it is sold": "كيف تُباع",
"How it works": "كيف تعمل",
"How long we keep it": "مدة الاحتفاظ بها",
"How much you take on": "ما تتحمله أنت",
"How should it fit?": "كيف تريد أن يكون المقاس؟",
"How to reach a person, and where to look first if you already have an order in progress.": "كيف تصل إلى شخص، وأين تنظر أولًا إن كان لديك طلب قيد التنفيذ.",
"Identity check": "التحقق من الهوية",
"If a piece arrives wrong": "إذا وصلت القطعة غير سليمة",
"If an image did not come out as expected, tell us what you asked for and roughly when you asked for it. The studio generates from the prompt you write, and a description of the prompt is the only way we can look into it.": "إذا لم تخرج الصورة كما توقعت، أخبرنا بما طلبته ووقتًا تقريبيًا لطلبك. الاستوديو يولّد من الوصف الذي تكتبه، ووصف ذلك الوصف هو الطريقة الوحيدة لمراجعة ما حدث.",
"If something goes wrong": "إذا حدث خطأ",
"If something is wrong": "إذا كان هناك خطأ",
"If you add them: a phone number, a delivery address, and the location your browser shares when you allow it.": "إذا أضفتها: رقم هاتف، وعنوان توصيل، والموقع الذي يشاركه متصفحك عندما تسمح بذلك.",
"Image quality": "جودة الصورة",
"Images are produced by a third-party model from the prompt you write, on request.": "الصور ينتجها نموذج من طرف ثالث من الوصف الذي تكتبه، عند الطلب.",
"Images generated in the studio stay in your studio history while the account exists, and are deleted when it is closed, except an image a published listing still shows.": "الصور المولَّدة في الاستوديو تبقى في سجل استوديوك ما دام الحساب قائمًا، وتُحذف عند إغلاقه، إلا صورة ما زال إعلان منشور يعرضها.",
"In short": "باختصار",
"Independent designer": "مصمم مستقل",
"Independent designers": "مصممون مستقلون",
"Independent designers design the pieces. Approved workshops make them, and LUMINA contracts the workshop, sets the price of every piece, runs the measurements and the check before shipping, and is the one you deal with from the order to the door.": "المصممون المستقلون يصممون القطع، والتصنيع تقوم به ورش معتمدة تتعاقد معها LUMINA. وLUMINA تحدد سعر كل قطعة، وتدير المقاسات والفحص قبل الشحن، وهي الجهة التي تتعامل معها من الطلب حتى الباب.",
"Initialize": "تهيئة",
"Insights Hub": "مركز الرؤى",
"Invalid email format": "صيغة البريد الإلكتروني غير صحيحة",
"It arrived damaged.": "وصلت تالفة.",
"It arrives": "يصل",
"It is not the piece you ordered, or not the size or colour the order records.": "ليست القطعة التي طلبتها، أو ليست المقاس أو اللون المسجَّل في الطلب.",
"JOIN THE": "انضم إلى",
"JOIN THE GROUP": "انضم إلى المجموعة",
"JOIN WITH AN INVITE CODE": "انضم برمز دعوة",
"Join": "انضم",
"Join LUMINA": "انضم إلى LUMINA",
"Keys do not match": "الكلمتان غير متطابقتين",
"LOGO (JPEG, PNG OR WEBP)": "الشعار (JPEG أو PNG أو WEBP)",
"LUMINA for Business": "LUMINA للأعمال",
"LUMINA for Business | Bulk orders, samples, delivery in batches": "LUMINA للأعمال | طلبات بالجملة، عيّنات، وتسليم على دفعات",
"LUMINA is a made-to-measure clothing service. You choose a piece or bring an idea, you send six measurements, and the piece is made for you by a designer and a workshop, checked, and delivered.": "LUMINA خدمة ملابس على المقاس. تختار قطعة أو تأتي بفكرة، وترسل ستة مقاسات، وتُصنع القطعة لك على يد مصمم وورشة، وتُراجَع، ثم تُسلَّم.",
"LUMINA is a marketplace for made-to-measure and custom clothing, run from Egypt. Independent designers list their own pieces at their own prices, and LUMINA runs the site and the order. Orders placed today complete as test payments, so nothing is charged and nothing is shipped.": "LUMINA سوق للملابس على المقاس والمخصصة، تُدار من مصر. المصممون المستقلون يعرضون قطعهم بأسعارهم، وLUMINA تدير الموقع والطلب. الطلبات المقدَّمة اليوم تكتمل كدفعات تجريبية، فلا يُحصَّل مال ولا يُشحن شيء.",
"LUMINA is being built for customers in Egypt. Nothing ships today, so no other country is served yet, and this page will say so plainly when that changes.": "LUMINA تُبنى لعملاء في مصر. لا شيء يُشحن اليوم، لذا لا تُخدم أي دولة أخرى بعد، وستقول هذه الصفحة ذلك بوضوح عندما يتغيّر.",
"LUMINA is operated from Egypt. You reach the operator on the email address and the WhatsApp number published in the footer of every page: email for anything that needs a written record, WhatsApp for anything urgent. Either one is the right place for a question about these terms, an order, or your account.": "LUMINA تُدار من مصر. تصل إلى المسؤول على عنوان البريد ورقم واتساب المنشورين في تذييل كل صفحة: البريد لكل ما يحتاج سجلًا مكتوبًا، وواتساب لكل ما هو عاجل. أي منهما هو المكان الصحيح لسؤال عن هذه الشروط، أو عن طلب، أو عن حسابك.",
"LUMINA is still being built and this policy will change with it. The date at the top of the page is the date of the version in force. When something here changes, the new version replaces this one and carries a new date.": "LUMINA ما زالت قيد البناء وستتغيّر هذه السياسة معها. التاريخ في أعلى الصفحة هو تاريخ النسخة السارية. وعندما يتغيّر شيء هنا، تحل النسخة الجديدة محل هذه وتحمل تاريخًا جديدًا.",
"LUMINA runs the site and the order. The piece itself is made by the designer who listed it.": "LUMINA تدير الموقع والطلب. أما القطعة نفسها فيصنعها المصمم الذي عرضها.",
"LUMINA | Designer Portal - Create & Sell Digital Designs": "LUMINA | بوابة المصمم - أنشئ تصاميمك وبعها",
"LUMINA | Made-to-measure clothing from independent designers": "LUMINA | ملابس على المقاس من مصممين مستقلين",
"LUMINA | My Space": "LUMINA | مساحتي",
"LUMINA | Operations Console": "LUMINA | لوحة العمليات",
"LUMINA | Your fit passport": "LUMINA | جواز مقاسك",
"Lay it flat and measure it. No tape on your body, no second person.": "افردها على سطح مستوٍ وقسها. لا شريط قياس على جسمك، ولا شخص ثانٍ.",
"Lead time, days": "مدة التنفيذ، بالأيام",
"Leave it empty to take work without a limit.": "اتركه فارغًا لاستقبال عمل بلا حد.",
"Legal Identity": "الهوية القانونية",
"Level 4": "المستوى 4",
"Linen trousers": "بنطال كتان",
"Listings waiting for review. Nothing reaches the storefront until it is approved here.": "إعلانات تنتظر المراجعة. لا شيء يصل إلى المتجر قبل اعتماده هنا.",
"Live state of the store: money taken, orders in flight, listings waiting on a decision, and what needs a person today.": "الحالة الحية للمتجر: المال المحصَّل، والطلبات الجارية، والإعلانات التي تنتظر قرارًا، وما يحتاج شخصًا اليوم.",
"Loading orders...": "جارٍ تحميل الطلبات...",
"Loading your collection...": "جارٍ تحميل مجموعتك...",
"Loading your delivered pieces...": "جارٍ تحميل قطعك المسلَّمة...",
"Loading...": "جارٍ التحميل...",
"Loading…": "جارٍ التحميل…",
"Location Access": "الوصول إلى الموقع",
"Location/Address": "الموقع/العنوان",
"Login": "تسجيل الدخول",
"Login | LUMINA": "تسجيل الدخول | LUMINA",
"Logout": "تسجيل الخروج",
"Luxury AI Fashion Design | LUMINA Product Detail": "تصميم أزياء فاخر بالذكاء الاصطناعي | تفاصيل القطعة في LUMINA",
"Luxury fashion design from LUMINA - High-quality designer clothing": "تصميم أزياء فاخر من LUMINA - ملابس عالية الجودة من مصممين",
"Luxury fashion model wearing AI-designed clothing": "عارض أزياء يرتدي ملابس مصممة بالذكاء الاصطناعي",
"MADE TO": "مصنوع",
"MEASURE": "مقاسك",
"MY ACCOUNT": "حسابي",
"Made to measure": "مصنوع على مقاسك",
"Made to measure • Designed by independent designers": "مصنوع على مقاسك • من تصميم مصممين مستقلين",
"Made, delivered, worn.": "صُنعت، وسُلِّمت، وارتُديت.",
"Manage Your Designs": "أدر تصاميمك",
"Manifest ID": "رقم البيان",
"Materials": "الخامات",
"Measure myself with a tape": "أقيس نفسي بشريط قياس",
"Measurements": "المقاسات",
"Measurements, a colour note, a date you need it by": "اكتب ما يهمّك: مقاس معيّن، أو ملاحظة عن اللون، أو التاريخ الذي تحتاجه فيه.",
"Measuring a piece you already own is the easiest if one fits you well.": "قياس قطعة تملكها بالفعل هو الأسهل إن كانت مناسبة لك.",
"Message": "رسالة",
"Message the designer": "راسل المصمم",
"Moderation": "الإشراف",
"Money": "المال",
"Money actually taken. Test payments are shown separately and never counted as revenue.": "المال المحصَّل فعلًا. الدفعات التجريبية تُعرض منفصلة ولا تُحسب أبدًا كإيراد.",
"My": "خاصتي",
"My Collection": "مجموعتي",
"My Favorites": "مفضلتي",
"My Orders": "طلباتي",
"My Products": "قطعي",
"NEW BULK REQUEST": "طلب بالجملة جديد",
"Needed for a made-to-measure piece": "مطلوب للقطعة المصنوعة على المقاس",
"Network": "الشبكة",
"New orders": "طلبات جديدة",
"New password (6 characters or more)": "كلمة مرور جديدة (6 أحرف أو أكثر)",
"Next": "التالي",
"Next deadlines": "المواعيد القادمة",
"No Orders Yet": "لا توجد طلبات بعد",
"No card or wallet payment is connected. Completing the checkout runs a test payment: it charges nothing, records the order as": "لا توجد بطاقة أو محفظة دفع موصولة. إتمام الطلب يشغّل دفعة تجريبية: لا يحصّل شيئًا، ويسجّل الطلب كـ",
"No counterfeit, stolen or infringing pieces, and nothing unlawful.": "لا قطع مقلَّدة أو مسروقة أو منتهكة لحقوق، ولا شيء غير قانوني.",
"No fake accounts, no scraping the site, no attempts to break or overload it.": "لا حسابات وهمية، ولا سحب آلي للبيانات، ولا محاولات لكسر الموقع أو إثقاله.",
"No harassment of a designer, a customer or our team.": "لا مضايقة لمصمم أو عميل أو لفريقنا.",
"No invented percentages. Each number says where it came from and what would make it more reliable.": "لا نسب مُختلقة. كل رقم يقول من أين جاء وما سيجعله أكثر موثوقية.",
"No limit": "بلا حد",
"No photo selected yet": "لم تُختر صورة بعد",
"No products uploaded yet.": "لم تُرفع قطع بعد.",
"No using the studio to produce unlawful images.": "لا استخدام للاستوديو لإنتاج صور غير قانونية.",
"Normal wear, or damage from washing, storage or alterations done elsewhere.": "الاستهلاك العادي، أو التلف الناتج عن الغسيل أو التخزين أو التعديلات التي تمت في مكان آخر.",
"Not available yet.": "غير متاح بعد.",
"Notes...": "ملاحظات...",
"Nothing in these terms takes away a right that the law gives you.": "لا شيء في هذه الشروط يسلُبك حقًا يمنحه لك القانون.",
"Nothing is broken on your side. The address simply is not one of the site's pages.": "لا شيء معطّل من جهتك. العنوان ببساطة ليس من صفحات الموقع.",
"OCCASION STUDIO": "استوديو المناسبات",
"OUR": "نخبة",
"Occasion (wedding, graduation, a shoot)": "المناسبة (زفاف، تخرج، جلسة تصوير)",
"Occasion Studio": "استوديو المناسبات",
"Occasion Studio | LUMINA": "استوديو المناسبات | LUMINA",
"Once an order is delivered you can let LUMINA show the piece on the studio pieces page, with its designer credited. Your name is never shown. Nothing is shown unless you say yes, and you can change your mind here at any time.": "بعد تسليم الطلب يمكنك أن تدع LUMINA تعرض القطعة في صفحة قطع الاستوديو، مع ذكر مصممها. اسمك لا يظهر أبدًا. لا يُعرض شيء إلا بموافقتك، ويمكنك تغيير رأيك هنا في أي وقت.",
"One account per person. Do not share the password or let someone else use the account.": "حساب واحد لكل شخص. لا تشارك كلمة المرور ولا تدع غيرك يستخدم الحساب.",
"One answer per delivered piece. It is stored against the exact measurements it was cut from.": "إجابة واحدة لكل قطعة مسلَّمة. تُحفظ مقابل المقاسات التي قُصّت عليها بالضبط.",
"One group, one occasion, one deadline. Each participant records their own measurements and approves their own specification. Nobody else, including the organiser, can read your numbers.": "مجموعة واحدة، مناسبة واحدة، موعد واحد. كل مشارك يسجّل مقاساته ويعتمد مواصفاته بنفسه. لا يستطيع أحد غيرك، بما في ذلك المنظّم، قراءة أرقامك.",
"One-off pieces": "قطع فريدة",
"Only if you want to": "فقط إن أردت",
"Open sections": "الأقسام المفتوحة",
"Open the full fit passport": "افتح جواز المقاس كاملًا",
"Open the studio": "افتح الاستوديو",
"Operations": "العمليات",
"Order": "الطلب",
"Order ID": "رقم الطلب",
"Order Placed!": "تم تسجيل الطلب!",
"Order Review": "مراجعة الطلب",
"Order Summary": "ملخص الطلب",
"Order Tracking": "تتبّع الطلب",
"Orders": "الطلبات",
"Orders and payments": "الطلبات والمدفوعات",
"Order History": "سجل الطلبات",
"Orders that include your pieces": "الطلبات التي تشمل قطعك",
"Orders, and the delivery details on them, after that as a record of what was sold and made.": "الطلبات وبيانات التوصيل عليها، بعد ذلك، كسجل لما بيع وصُنع.",
"Original": "الأصلي",
"Original Vision": "الرؤية الأصلية",
"Our email provider sends the order and account emails.": "مزوّد البريد لدينا يرسل رسائل الطلب والحساب.",
"Our hosting and database providers store the site and its data on our behalf.": "مزوّدو الاستضافة وقاعدة البيانات يخزّنون الموقع وبياناته نيابة عنا.",
"Oversized": "واسع",
"Oversized t-shirt": "تي شيرت واسع",
"Overview": "نظرة عامة",
"PRICE TIERS (QUANTITY, UNIT PRICE)": "شرائح السعر (الكمية، سعر الوحدة)",
"Page Not Found | LUMINA": "الصفحة غير موجودة | LUMINA",
"Participants, one email per line": "المشاركون، بريد واحد في كل سطر",
"Password": "كلمة المرور",
"Password is too short": "كلمة المرور قصيرة جدًا",
"Pause new orders": "إيقاف الطلبات الجديدة مؤقتًا",
"Payment": "الدفع",
"Payment details": "بيانات الدفع",
"Payment is not set up yet. Placing the order holds the piece for you and charges nothing. It shows as Pending in your dashboard.": "الدفع غير مُفعّل بعد. تسجيل الطلب يحجز القطعة لك ولا يحصّل شيئًا. يظهر كقيد الانتظار في لوحة التحكم.",
"Payout security": "أمان التحصيل",
"Phone": "الهاتف",
"Phone (WhatsApp)": "الهاتف (واتساب)",
"Photos (max 5)": "الصور (5 كحد أقصى)",
"Piece or designer": "قطعة أو مصمم",
"Pieces": "القطع",
"Pieces at once": "قطع في المرة",
"Pieces of your work": "قطع من عملك",
"Pieces that were made on LUMINA and delivered. Each one is here because the customer who received it said yes, and each is credited to the designer who made it.": "قطع صُنعت في LUMINA وسُلِّمت. كل واحدة هنا لأن العميل الذي استلمها قال نعم، وكل واحدة تُنسب إلى المصمم الذي صنعها.",
"Place Order": "تسجيل الطلب",
"Plus Size": "مقاسات كبيرة",
"Premium": "مميز",
"Price ($)": "السعر ($)",
"Priced by LUMINA": "السعر تحدده LUMINA",
"Demo checkout: no payment is taken and nothing ships yet.": "دفع تجريبي: لا يُحصَّل أي مبلغ، ولا شحن بعد.",
"Prices and shipping": "الأسعار والشحن",
"Prices are shown in Egyptian pounds (EGP).": "الأسعار بالجنيه المصري (EGP).",
"Priority Support Line": "خط دعم أولوية",
"Privacy": "الخصوصية",
"Privacy Policy": "سياسة الخصوصية",
"Privacy | LUMINA": "الخصوصية | LUMINA",
"Proceed to Checkout": "المتابعة إلى إتمام الطلب",
"Product Name": "اسم القطعة",
"Production": "التنفيذ",
"Products": "القطع",
"Profile": "الملف الشخصي",
"Profile Details": "بيانات الملف",
"Profile Photo": "صورة الملف",
"Publish New Design Asset": "انشر تصميمًا جديدًا",
"Publish Product": "انشر القطعة",
"Publish design": "انشر التصميم",
"Publishing one puts it in the public catalogue, so only publish what you have the right to sell.": "النشر يضعها في الكتالوج العام، لذا انشر فقط ما تملك حق بيعه.",
"Pure Pearl": "لؤلؤي صافٍ",
"Quantity": "الكمية",
"Questions about a piece, a fit or an order: we answer.": "أسئلة عن قطعة أو مقاس أو طلب: نرد عليها.",
"Quick suggestions:": "اقتراحات سريعة:",
"REFRESH": "تحديث",
"REVOLUTION": "ثورة",
"Radiant Red": "أحمر مشرق",
"Rate this piece": "قيّم هذه القطعة",
"Ratings and comments left on delivered pieces.": "التقييمات والتعليقات على القطع المسلَّمة.",
"Read the privacy page": "اقرأ صفحة الخصوصية",
"Reading your history...": "جارٍ قراءة سجلك...",
"Reading your orders...": "جارٍ قراءة طلباتك...",
"Reading your setting...": "جارٍ قراءة إعداداتك...",
"Reading your sheets...": "جارٍ قراءة أوراق مقاساتك...",
"Reading...": "جارٍ القراءة...",
"Ready stock": "مخزون جاهز",
"Recent orders": "أحدث الطلبات",
"Red shorts": "شورت أحمر",
"Refresh": "تحديث",
"Refunds": "المبالغ المستردة",
"Regular": "عادي",
"Relaxed": "مريح",
"Repeat the new password": "أعد كلمة المرور الجديدة",
"Required": "مطلوب",
"Required, above zero": "مطلوب، أكبر من صفر",
"Returns & Sizing": "الإرجاع والمقاسات",
"Returns & Sizing | LUMINA": "الإرجاع والمقاسات | LUMINA",
"Revenue": "الإيرادات",
"SAVE THE PROFILE": "احفظ الملف",
"SEND THE REQUEST": "أرسل الطلب",
"SHOP": "المتجر",
"SIGN IN": "تسجيل الدخول",
"SIZE DISTRIBUTION (COUNTS, NOT PEOPLE)": "توزيع المقاسات (أعداد، لا أشخاص)",
"START A GROUP": "ابدأ مجموعة",
"Sales": "المبيعات",
"Sales Trajectory": "مسار المبيعات",
"Save capacity": "احفظ السعة",
"Saved only": "المحفوظ فقط",
"Saved.": "تم الحفظ.",
"Scanning for transaction records...": "جارٍ البحث عن سجلات المعاملات...",
"Search clothing designs...": "ابحث في تصاميم الملابس...",
"Search designs...": "ابحث في التصاميم...",
"Search pieces": "ابحث في القطع",
"Search the collection": "ابحث في المجموعة",
"Search your collection...": "ابحث في مجموعتك...",
"Secure": "آمن",
"See all studio pieces": "شاهد كل قطع الاستوديو",
"See all pieces": "شاهد كل القطع",
"Select": "اختر",
"Select Color": "اختر اللون",
"Select Your Fit": "اختر مقاسك",
"Select images": "اختر الصور",
"Selling on LUMINA": "البيع على LUMINA",
"Send the verification email again": "أعد إرسال رسالة التحقق",
"Set a new password": "عيّن كلمة مرور جديدة",
"Set new password": "تعيين كلمة مرور جديدة",
"Share a": "شارك",
"Share a piece": "شارك قطعة",
"Sheets waiting for a decision. Flagged first, then the ones with no photos, then the rest. Clearing a sheet is what lets its pieces into production.": "أوراق تنتظر قرارًا. المعلَّمة أولًا، ثم التي بلا صور، ثم الباقي. اعتماد الورقة هو ما يسمح لقطعها بالدخول إلى التنفيذ.",
"Shipping": "الشحن",
"Shipping & Delivery": "الشحن والتوصيل",
"Shipping & Delivery | LUMINA": "الشحن والتوصيل | LUMINA",
"Shipping Information": "بيانات الشحن",
"Shop": "المتجر",
"Shopping Cart | LUMINA": "سلة الشراء | LUMINA",
"Show your work. A person reads it. The badge is theirs to give.": "اعرض عملك. شخص يقرأه. والشارة يمنحها هو.",
"Sign In": "تسجيل الدخول",
"Sign in": "سجّل الدخول",
"Sign in and open your dashboard for the current state of an order, including the production stage of each piece. If you write to us, quote the order id, which starts": "سجّل الدخول وافتح لوحة التحكم لمعرفة حالة الطلب الحالية، بما في ذلك مرحلة تنفيذ كل قطعة. وإذا راسلتنا، اذكر رقم الطلب، الذي يبدأ بـ",
"Sign in to LUMINA": "سجّل الدخول إلى LUMINA",
"Sign in to open a group project.": "سجّل الدخول لفتح مشروع مجموعة.",
"Sign in to place a bulk request.": "سجّل الدخول لتقديم طلب بالجملة.",
"Sign out": "تسجيل الخروج",
"Sign up": "أنشئ حسابًا",
"Signal Lost": "انقطع الاتصال",
"Signup | LUMINA": "إنشاء حساب | LUMINA",
"Six numbers, about five minutes. You can measure a T-shirt you already own and like, which needs no tape on your body and no second person, or measure yourself with a tape. A made-to-measure piece asks for this before it goes in the cart. The sheet is checked before anything is cut: if a number looks off against the others, you are asked about it.": "ستة أرقام، نحو خمس دقائق. يمكنك قياس تي شيرت تملكه وتحبه، وهذا لا يحتاج شريط قياس على جسمك ولا شخصًا ثانيًا، أو أن تقيس نفسك بشريط. القطعة المصنوعة على المقاس تطلب ذلك قبل إضافتها إلى السلة. وتُراجع الورقة قبل قص أي شيء: وإذا بدا رقم غير متسق مع الباقي، نسألك عنه.",
"Size": "المقاس",
"Size Dimensions (cm)": "أبعاد المقاس (سم)",
"Sizing": "المقاسات",
"Slim": "ضيق",
"Smart Sizing": "مقاسات ذكية",
"Stand a few steps back in good light, whole body in the frame. The photo is read on your phone and never leaves it. It can only check your shoulder width; the tape decides everything else, and it never changes a number you typed without asking.": "قف على بعد خطوات في إضاءة جيدة، والجسم كله في الإطار. الصورة تُقرأ على هاتفك ولا تخرج منه أبدًا. يمكنها التحقق من عرض الكتف فقط؛ الشريط يحدد كل شيء آخر، ولا يغيّر رقمًا كتبته دون أن يسألك.",
"Standard": "قياسي",
"Start Shopping": "ابدأ التسوق",
"Status": "الحالة",
"Stock piece, in sizes": "قطعة جاهزة، بمقاسات",
"Style Controls": "أدوات التنسيق",
"Submit my measurements": "أرسل مقاساتي",
"Submit review": "أرسل التقييم",
"Submit the application": "أرسل الطلب",
"Subscription": "الاشتراك",
"Subscription Status": "حالة الاشتراك",
"Subscription Tier": "فئة الاشتراك",
"Subtotal": "المجموع الفرعي",
"Success Rate": "نسبة النجاح",
"Suppliers": "المورّدون",
"Take the photo": "التقط الصورة",
"Take your measurements": "خذ مقاساتك",
"Talk to us": "تحدّث إلينا",
"Tax": "الضريبة",
"Tax reference, if you have one": "الرقم الضريبي، إن كان لديك",
"Tell the grid about your design vision...": "أخبر الشبكة عن رؤيتك للتصميم...",
"Tell the grid about your fashion vision...": "أخبر الشبكة عن رؤيتك في الموضة...",
"Terms of Service": "شروط الخدمة",
"Terms of Service | LUMINA": "شروط الخدمة | LUMINA",
"Test payment - no money was taken": "دفعة تجريبية - لم يُحصَّل أي مال",
"The AI studio": "استوديو الذكاء الاصطناعي",
"The cart adds a flat shipping charge of": "تضيف السلة رسم شحن ثابتًا قدره",
"The code from your invitation": "الرمز من دعوتك",
"The collection is what independent designers have published. Each piece shows its price, its designer and whether it comes in sizes or is cut to measure. If nothing there is what you have in mind, open the studio, describe the piece and work from a design there. A design you make in the studio can be sent to a designer to be made.": "المجموعة هي ما نشره المصممون المستقلون. كل قطعة تُظهر سعرها ومصممها وهل تأتي بمقاسات أم تُقصّ على المقاس. وإن لم يكن فيها ما يدور في ذهنك، افتح الاستوديو وصف القطعة واعمل من تصميم هناك. والتصميم الذي تصنعه في الاستوديو يمكن إرساله إلى مصمم ليصنعه.",
"The counters behind a \"too many attempts\" message are deleted when their window ends, at most an hour later.": "العدّادات التي تقف خلف رسالة «محاولات كثيرة» تُحذف عند انتهاء نافذتها، بعد ساعة على الأكثر.",
"The date at the top of the page is the date of the version in force. When these terms change, the new version replaces this one and carries a new date. Continuing to use the site after that means the new version applies.": "التاريخ في أعلى الصفحة هو تاريخ النسخة السارية. وعندما تتغيّر هذه الشروط، تحل النسخة الجديدة محل هذه وتحمل تاريخًا جديدًا. واستمرارك في استخدام الموقع بعد ذلك يعني أن النسخة الجديدة تنطبق.",
"The default model. About two seconds an image, and the allowance covers about 57 a day.": "النموذج الافتراضي. نحو ثانيتين للصورة، والحصة تكفي نحو 57 صورة في اليوم.",
"The workshop cuts the piece from your sheet, with the designer's spec beside it. It moves through production, then a quality check, then delivery, and your dashboard shows which stage it is at. You can ask the designer a question about the fit, the fabric or the timing in the thread attached to your order, and the answer stays with the order.": "الورشة تقصّ القطعة من ورقتك، وبجانبها مواصفات المصمم. تمر بالتنفيذ، ثم فحص جودة، ثم التسليم، ولوحة التحكم تُظهر في أي مرحلة هي. ويمكنك أن تسأل المصمم عن المقاس أو القماش أو التوقيت في المحادثة المرتبطة بطلبك، ويبقى الجواب مع الطلب.",
"The designer of a piece you order sees the order as it is recorded, which includes your email address, the size and colour, and the delivery name, phone and address. They need it to make and send the piece.": "مصمم القطعة التي تطلبها يرى الطلب كما هو مسجَّل، بما في ذلك بريدك الإلكتروني، والمقاس واللون، واسم المستلم وهاتفه وعنوانه. يحتاج ذلك ليصنع القطعة ويرسلها.",
"The fabrics LUMINA can cut from, with the price somebody actually saw and the day they saw it. Availability moves on its own, so a fabric can go low or out without the price being rewritten.": "الأقمشة التي يمكن لـ LUMINA القص منها، مع السعر الذي رآه أحدهم فعلًا واليوم الذي رآه فيه. التوفّر يتغيّر وحده، لذا قد ينخفض قماش أو ينتهي دون أن يُعاد كتابة السعر.",
"The future of fashion is here. Design your own.": "مستقبل الموضة هنا. صمّم قطعتك.",
"The measurements in centimetres on a product page are the designer's own, not a LUMINA size chart, so the same label on two pieces can measure differently.": "المقاسات بالسنتيمتر في صفحة القطعة هي مقاسات المصمم نفسه، لا جدول مقاسات LUMINA، لذا قد يختلف المقاس نفسه بين قطعتين.",
"The order is recorded with its own id, which starts": "يُسجَّل الطلب برقمه الخاص، الذي يبدأ بـ",
"The people behind the pieces": "الأشخاص وراء القطع",
"The photo option on the measuring page is different: it is read inside your phone's browser and never uploaded. Only the shoulder width it suggests reaches us, and only as a suggestion you can accept or ignore.": "خيار الصورة في صفحة القياس مختلف: تُقرأ داخل متصفح هاتفك ولا تُرفع أبدًا. لا يصلنا سوى عرض الكتف الذي تقترحه، وكتقدير يمكنك قبوله أو تجاهله.",
"The piece is delivered to the address on your order. You pay a deposit when you order and the balance before it ships; the order history shows both, so you can see what is left. While the store is in test mode, checkout says plainly that no money is taken and the order is marked as a test.": "تُسلَّم القطعة إلى العنوان المسجَّل في طلبك. تدفع عربونًا عند الطلب والمتبقي قبل الشحن؛ وسجل الطلب يُظهر الاثنين، فترى ما تبقّى. وما دام المتجر في الوضع التجريبي، تقول صفحة الطلب بوضوح إنه لا يُحصَّل مال وأن الطلب مُعلَّم كتجربة.",
"The rules for using LUMINA: your account, the pieces, orders and payment, the studio, and what happens when something goes wrong.": "قواعد استخدام LUMINA: حسابك، والقطع، والطلبات والدفع، والاستوديو، وما يحدث عندما يحدث خطأ.",
"The site does not take real money yet. Completing the checkout runs a test payment: it charges nothing, and the order is marked as a test payment in your dashboard, in the confirmation email and in both portals. Nothing is owed on a test order and nothing will be collected for it later.": "الموقع لا يحصّل مالًا حقيقيًا بعد. إتمام الطلب يشغّل دفعة تجريبية: لا تحصّل شيئًا، ويُعلَّم الطلب كدفعة تجريبية في لوحة التحكم، وفي رسالة التأكيد، وفي البوابتين. لا شيء مستحق على طلب تجريبي ولن يُحصَّل عليه شيء لاحقًا.",
"The whole business on one page, from rows that exist: booked against collected money, margin against the estimates, cancellations with their reasons, what had to be fixed, and what each designer and workshop actually delivered. A figure that cannot be computed is named with the reason rather than filled in with a guess.": "العمل كله في صفحة واحدة، من صفوف موجودة: المحجوز مقابل المال المحصَّل، والهامش مقابل التقديرات، والإلغاءات وأسبابها، وما اضطررنا لإصلاحه، وما سلّمه كل مصمم وورشة فعلًا. وأي رقم لا يمكن حسابه يُذكر مع سببه بدلًا من ملئه بتخمين.",
"The workshops and factories that could make a piece, as records rather than a note on an order. Every one starts unverified: the state changes when somebody has actually spoken to them, and the note says what they were told. Assigning a workshop to an order is a person's decision, recorded with who made it and when.": "الورش والمصانع التي يمكنها صنع قطعة، كسجلات لا كملاحظة على طلب. كل واحدة تبدأ غير موثّقة: تتغيّر الحالة عندما يتحدث إليها أحد فعلًا، والملاحظة تقول ما أُخبر به. وإسناد ورشة إلى طلب قرار شخص، يُسجَّل مع من اتخذه ومتى.",
"There is a fault in the making: a seam, a finish, a measurement that does not match the product page.": "يوجد عيب في التصنيع: خياطة، أو تشطيب، أو مقاس لا يطابق صفحة القطعة.",
"There is no advertising cookie, no analytics script and no tracking pixel on the site.": "لا يوجد كوكي إعلاني، ولا سكربت تحليلات، ولا بكسل تتبّع في الموقع.",
"There is no contact form, no support ticket system and no published response time. Email is the only written channel, and WhatsApp is the fastest one.": "لا يوجد نموذج تواصل، ولا نظام تذاكر دعم، ولا زمن رد معلن. البريد هو القناة المكتوبة الوحيدة، وواتساب أسرعها.",
"There is no fit guarantee and no measurement service yet. If the numbers on a product page are not clear, ask before you order.": "لا يوجد ضمان مقاس ولا خدمة قياس بعد. وإن لم تكن الأرقام في صفحة القطعة واضحة، اسأل قبل أن تطلب.",
"There is no returns button in the site yet. A return starts with an email and is handled by a person, and the reply comes from the address that confirmed your order. When the flow is built it will live in your dashboard.": "لا يوجد زر إرجاع في الموقع بعد. الإرجاع يبدأ برسالة بريد ويتولاه شخص، ويأتي الرد من العنوان الذي أكّد طلبك. وعندما تُبنى هذه الخطوات ستكون في لوحة التحكم.",
"There is no self-service export or delete button in the site yet. Until there is, these requests are handled by a person.": "لا يوجد زر تصدير أو حذف ذاتي في الموقع بعد. وإلى أن يوجد، يتولى شخص هذه الطلبات.",
"These are the cases we put right:": "هذه هي الحالات التي نصلحها:",
"These periods are enforced by the site itself: a daily job deletes what has reached its date, and it reports what it removed.": "هذه المدد يفرضها الموقع نفسه: مهمة يومية تحذف ما بلغ تاريخه، وتُبلغ بما حذفته.",
"These terms are governed by the laws of the Arab Republic of Egypt.": "تخضع هذه الشروط لقوانين جمهورية مصر العربية.",
"They are not guaranteed to be unique and can resemble other generated images.": "لا ضمان بأنها فريدة، وقد تشبه صورًا مولَّدة أخرى.",
"This account has not been verified yet.": "هذا الحساب لم يُوثَّق بعد.",
"This address does not match a page on LUMINA. The link may be old, or the page may never have existed.": "هذا العنوان لا يطابق صفحة على LUMINA. قد يكون الرابط قديمًا، أو قد لا تكون الصفحة موجودة أصلًا.",
"This is a separate, later step. Nothing about it affects your work today.": "هذه خطوة منفصلة ولاحقة. لا شيء فيها يؤثر على عملك اليوم.",
"This is what the piece is cut from. Change anything that looks wrong.": "هذه هي ورقة القص. غيّر أي شيء يبدو خاطئًا.",
"This page does not guess a size from height and weight. The size that gets cut comes from your measurement sheet, and the designer confirms it before anything is made.": "هذه الصفحة لا تخمّن مقاسًا من الطول والوزن. المقاس الذي يُقصّ يأتي من ورقة مقاساتك، ويؤكده المصمم قبل تصنيع أي شيء.",
"Timestamp": "الطابع الزمني",
"To answer you when you write to us, and to keep the site working and free of abuse.": "أن نرد عليك عندما تراسلنا، وأن نحفظ الموقع عاملًا وخاليًا من الإساءة.",
"To ask what is stored on your account, to correct it, or to close the account, write to the email address above. The": "للسؤال عمّا هو محفوظ في حسابك، أو لتصحيحه، أو لإغلاق الحساب، راسل عنوان البريد أعلاه. و",
"To let you sign in and see your own orders, cart and favourites.": "لتمكينك من تسجيل الدخول ورؤية طلباتك وسلتك ومفضلاتك.",
"To record and price your order, and to pass the piece to the designer who makes it.": "لتسجيل طلبك وتسعيره، وتسليم القطعة إلى المصمم الذي يصنعها.",
"To send the order confirmation, and to show you where each piece has got to in your dashboard.": "لإرسال تأكيد الطلب، ولإظهار أين وصلت كل قطعة في لوحة التحكم.",
"Today the checkout completes as a test payment. No card, wallet or bank transfer is involved, nothing is charged, and every order is labelled as a test payment in your dashboard and in the confirmation email. When real payments are switched on they will go through a licensed payment provider, which handles the card details. LUMINA will not store a card number.": "اليوم يكتمل الطلب كدفعة تجريبية. لا بطاقة ولا محفظة ولا تحويل بنكي، ولا يُحصَّل شيء، وكل طلب يُعلَّم كدفعة تجريبية في لوحة التحكم وفي رسالة التأكيد. وعندما يُفعَّل الدفع الحقيقي سيمر عبر مزوّد دفع مرخّص يتولى بيانات البطاقة. وLUMINA لن تخزّن رقم بطاقة.",
"Total": "الإجمالي",
"Total Invested in Grid": "إجمالي المستثمر في الشبكة",
"Total Revenue": "إجمالي الإيرادات",
"Track Order": "تتبّع الطلب",
"Track Your Order": "تتبّع طلبك",
"Track your orders in real-time": "تابع طلباتك لحظة بلحظة",
"Transaction Records & Payment Manifests": "سجلات المعاملات وبيانات الدفع",
"Transactions": "المعاملات",
"Transform Ideas Into Wearable Art": "حوّل الأفكار إلى فنّ يُرتدى",
"Type": "النوع",
"Unit price, EGP": "سعر الوحدة، جنيه",
"Units": "الوحدات",
"Unlimited Weekly Uploads": "رفعات أسبوعية بلا حد",
"Unlock unlimited uploads, priority processing, and advanced design analytics.": "افتح رفعات بلا حد، ومعالجة بأولوية، وتحليلات تصميم متقدمة.",
"Up to six pieces. A title and a photograph is enough; the note is where you say what it is.": "حتى ست قطع. يكفي عنوان وصورة؛ والملاحظة مكان تقول فيه ما هي.",
"Upgrade to": "ترقية إلى",
"Upgrade to Premium": "الترقية إلى المميز",
"Upload Design": "ارفع تصميمًا",
"Upload Product": "ارفع قطعة",
"Upload design": "ارفع تصميمًا",
"Uploads over time": "الرفعات عبر الوقت",
"Use my phone's camera app": "استخدم كاميرا هاتفي",
"Use the camera": "استخدم الكاميرا",
"User": "المستخدم",
"Verification": "التحقق",
"Verified Designer Badge": "شارة المصمم الموثّق",
"View order history": "اعرض سجل الطلبات",
"We collect what an order needs: your name, your contact details, the delivery address and the pieces you choose. If you take your measurements, we store the numbers, and if you upload an image, we store the file. Both are named below, with how long each is kept. We do not sell your data, there is no advertising or analytics tracker on the site, and no card details are stored because the checkout does not take real payments yet.": "نجمع ما يحتاجه الطلب: اسمك، وبيانات التواصل، وعنوان التوصيل، والقطع التي تختارها. وإذا أخذت مقاساتك نخزّن الأرقام، وإذا رفعت صورة نخزّن الملف. كلاهما مذكور أدناه، مع مدة الاحتفاظ بكل منهما. لا نبيع بياناتك، ولا يوجد إعلان أو متتبّع تحليلات في الموقع، ولا تُخزَّن بيانات بطاقة لأن الدفع ما زال تجريبيًا.",
"We do not ask for a date of birth, a national ID number or payment card details.": "لا نطلب تاريخ ميلاد، ولا رقم هوية وطنية، ولا بيانات بطاقة دفع.",
"We do not sell or rent your data to anyone.": "لا نبيع بياناتك ولا نؤجّرها لأي أحد.",
"We make it, and check it": "نصنعها، ونفحصها",
"We may cancel an order if the piece is no longer available, if the details on it are wrong, or if we suspect fraud. We tell you when we do.": "قد نلغي طلبًا إن لم تعد القطعة متاحة، أو كانت بياناته خاطئة، أو اشتبهنا في احتيال. ونخبرك عندما نفعل ذلك.",
"We may suspend or close an account that breaks these terms, and we will tell you why.": "قد نوقف حسابًا يخالف هذه الشروط أو نغلقه، وسنخبرك بالسبب.",
"Weekly Output": "الناتج الأسبوعي",
"Weight (kg)": "الوزن (كجم)",
"What LUMINA holds about you, why, who else sees it, and how to have it removed.": "ما تحتفظ به LUMINA عنك، ولماذا، ومن غيرك يراها، وكيف تطلب حذفها.",
"What an order costs": "تكلفة الطلب",
"What an order costs today, how a piece moves through production, and what is not set up yet.": "تكلفة الطلب اليوم، وكيف تمر القطعة في التنفيذ، وما لم يُفعَّل بعد.",
"What are we making? (shirt, apron, blazer)": "ما الذي نصنعه؟ (قميص، مريلة، بليزر)",
"What are we measuring?": "ما الذي نقيسه؟",
"What is not covered": "ما لا يشمله الضمان",
"What is not here yet": "ما ليس هنا بعد",
"What is the group for? (a title)": "ما الغرض من المجموعة؟ (عنوان)",
"What this means": "ماذا يعني هذا",
"What we collect": "ما نجمعه",
"What we know about each number": "ما نعرفه عن كل رقم",
"What we use it for": "ما نستخدمه فيه",
"What you make, how long you have made it, where, and what you would like LUMINA to know.": "ما تصنعه، ومنذ متى تصنعه، وأين، وما تريد أن تعرفه LUMINA عنه.",
"What you publish": "ما تنشره",
"What your numbers have done since the first sheet": "ما فعلته أرقامك منذ أول ورقة",
"What your pieces have sold and earned": "ما باعته قطعك وما كسبته",
"When delivery is running, this page will state the courier, the delivery window, the cost and what happens if a parcel is lost or arrives damaged.": "عندما يعمل التوصيل، ستذكر هذه الصفحة شركة الشحن، ومدة التوصيل، والتكلفة، وما يحدث إن ضاعت شحنة أو وصلت تالفة.",
"When real payments are switched on, this page will say which methods are accepted, and the amount and the currency will be shown before you confirm the order.": "عندما يُفعَّل الدفع الحقيقي، ستقول هذه الصفحة أي وسائل الدفع مقبولة، وسيُعرض المبلغ والعملة قبل تأكيد الطلب.",
"When you create an account: your name, your email address, and a hashed form of your password. We never store the password itself.": "عند إنشاء حساب: اسمك، وبريدك الإلكتروني، وصيغة مشفّرة من كلمة المرور. لا نخزّن كلمة المرور نفسها أبدًا.",
"When you place an order: the pieces, the size and colour you chose, and the delivery name, phone number and address you enter at checkout.": "عند تقديم طلب: القطع، والمقاس واللون الذي اخترته، واسم المستلم ورقم الهاتف والعنوان الذي تدخله عند إتمام الطلب.",
"When you take your measurements: the numbers you enter or accept (chest, waist, hips, shoulder, sleeve, length and the rest), your height, the fit you prefer, the garment the sheet is for, and for each number the source it came from and the date it was recorded. A number the studio confirms or corrects keeps who did it and when.": "عند أخذ مقاساتك: الأرقام التي تدخلها أو تقبلها (الصدر، الوسط، الأرداف، الكتف، الكم، الطول والباقي)، وطولك، والمقاس الذي تفضله، والقطعة التي الورقة من أجلها، ولكل رقم مصدره وتاريخ تسجيله. وأي رقم يؤكده الاستوديو أو يصحّحه يحتفظ بمن فعل ذلك ومتى.",
"Where LUMINA delivers": "إلى أين توصل LUMINA",
"Which law applies": "أي قانون ينطبق",
"Who else sees it": "من غيرك يراها",
"Who makes it": "من يصنعها",
"Who sells on LUMINA, what they have listed, and what their pieces have earned.": "من يبيع على LUMINA، وما عرضه، وما كسبته قطعه.",
"Who the fabric comes from, as its own record: contact, catalogue, the prices they have quoted over time, and what working with them has actually been like. A material points at its supplier, so the same firm is one record across the library.": "من أين يأتي القماش، كسجل خاص به: جهة الاتصال، والكتالوج، والأسعار التي اقترحها عبر الوقت، وكيف كان العمل معهم فعلًا. والخامة تشير إلى مورّدها، فتبقى الشركة نفسها سجلًا واحدًا في المكتبة.",
"Who you are dealing with": "مع من تتعامل",
"Workspace": "مساحة العمل",
"Write to the email address in the footer, or send a WhatsApp message to the number there.": "راسل عنوان البريد في التذييل، أو أرسل رسالة واتساب إلى الرقم الموجود هناك.",
"Write to the email address in the footer, or send a WhatsApp message to the number there. Both reach a person, not a ticket queue.": "راسل عنوان البريد في التذييل، أو أرسل رسالة واتساب إلى الرقم الموجود هناك. كلاهما يصل إلى شخص، لا إلى نظام تذاكر.",
"Write to us and a person answers. The returns page explains what can be sent back, and the contact page has the address that reaches us.": "راسلنا وسيرد عليك شخص. صفحة الإرجاع تشرح ما يمكن إرجاعه، وصفحة التواصل فيها العنوان الذي يصل إلينا.",
"Write to us as soon as you can after delivery, and before the piece is worn, washed or altered. Include the order id and photographs of what is wrong. We repair or remake the piece at our cost. If it cannot be put right, we refund what you paid for that piece.": "راسلنا في أقرب وقت بعد التسليم، وقبل أن تُرتدى القطعة أو تُغسل أو تُعدَّل. اذكر رقم الطلب وصورًا لما هو خاطئ. نصلح القطعة أو نعيد تصنيعها على حسابنا. وإن تعذّر إصلاحها، نرد ما دفعته عن تلك القطعة.",
"YOUR": "على",
"YOUR GROUPS": "مجموعاتك",
"YOUR REQUESTS": "طلباتك",
"You are responsible for what happens under your account. Tell us straight away if you think someone else has got into it.": "أنت مسؤول عمّا يحدث تحت حسابك. أخبرنا فورًا إن ظننت أن أحدًا دخله.",
"This order is in your account, under My Orders, and you can follow it from there.": "تجد هذا الطلب في حسابك، في قسم طلباتي، ويمكنك متابعته من هناك.",
"You confirm that you have the right to sell what you publish, and that it does not copy someone else's work.": "أنت تؤكد أنك تملك حق بيع ما تنشره، وأنه لا ينسخ عمل غيرك.",
"You give LUMINA permission to show them on the site, in the catalogue and in the material that promotes the site, for as long as they are listed.": "أنت تمنح LUMINA إذنًا بعرضها على الموقع، وفي الكتالوج، وفي المواد التي تروّج للموقع، ما دامت معروضة.",
"You keep ownership of the designs you publish.": "تبقى مالكًا للتصاميم التي تنشرها.",
"You receive a confirmation email, and the designer is told which piece to make.": "تصلك رسالة تأكيد بالبريد، ويُبلَّغ المصمم بالقطعة التي يصنعها.",
"Your": "الخاص بك",
"Your Cart": "سلتك",
"Your Cart is Empty": "سلتك فارغة",
"Your Collection": "مجموعتك",
"Your account": "حسابك",
"Your application": "طلبك",
"Your cart and favourites until you remove them.": "سلتك ومفضلاتك حتى تحذفها.",
"Your choices": "خياراتك",
"Your details": "بياناتك",
"Your fit": "مقاسك",
"Your generations": "صورك المولَّدة",
"Your height in cm (optional)": "طولك بالسنتيمتر (اختياري)",
"e.g. 178": "مثال: 178","Your measurement sheet is visible to you and to the LUMINA administrator who reviews it. It is not shown to the designer of the piece.": "ورقة مقاساتك يراها أنت والمسؤول في LUMINA الذي يراجعها. ولا تُعرض لمصمم القطعة.",
"Your measurement sheets, their version history and the fit feedback on them while the account exists. When an account is closed, all of it is deleted within 30 days.": "أوراق مقاساتك وسجل نسخها وتقييمات المقاس عليها، ما دام الحساب قائمًا. وعند إغلاق الحساب يُحذف ذلك كله في خلال 30 يومًا.",
"Your measurements": "المقاسات الخاصة بك",
"Your measurements are with us. We check every sheet before it goes to the workshop, and we will come back to you within 24 hours if anything needs a second look.": "مقاساتك معنا. نراجع كل ورقة قبل أن تذهب إلى الورشة، ونعود إليك خلال 24 ساعة إن احتاج شيء نظرة ثانية.",
"Your measurements | LUMINA": "مقاساتك | LUMINA",
"Your order has been successfully placed": "تم تسجيل طلبك بنجاح",
"Your order history will appear here": "سيظهر سجل طلباتك هنا",
"Your pieces on live orders": "قطعك في الطلبات الجارية",
"Your pieces, your prices, your storefront": "قطعك، وأسعارك، وواجهة متجرك",
"Your profile photo is deleted when the account is closed.": "صورة ملفك تُحذف عند إغلاق الحساب.",
"Your prompt": "الوصف الذي كتبته",
"Your prompt is sent as written. The studio queues four images one at a time; each can take about 45 seconds to start.": "يُرسل وصفك كما هو. يولّد الاستوديو أربع صور واحدة تلو الأخرى؛ وكل صورة قد تستغرق نحو 45 ثانية للبدء.",
"Your sales": "مبيعاتك",
"Your state": "حالتك",
"Your studio, from real orders": "استوديوك، من طلبات حقيقية",
"Your thoughts on this design...": "رأيك في هذا التصميم...",
"accepted": "مقبول",
"and": "و",
"athletic": "رياضي",
"black": "أسود",
"blue": "أزرق",
"cm": "سم",
"confirmed": "مؤكد",
"customer": "عميل",
"cut, checked or shipping": "قصّ، فحص، أو شحن",
"e.g. Cyber-Silk Gown": "مثل: فستان سايبر-سِلك",
"e.g. Red, Blue": "مثل: أحمر، أزرق",
"for anything written.": "لكل ما هو مكتوب.",
"green": "أخضر",
"in production": "قيد التنفيذ",
"in your collection": "في مجموعتك",
"items": "عناصر",
"not started yet": "لم يبدأ بعد",
"nothing delivered yet": "لم يُسلَّم شيء بعد",
"nothing late": "لا شيء متأخر",
"on WhatsApp for anything urgent.": "على واتساب لكل ما هو عاجل.",
"original": "أصلي",
"page describes. The site is under active development, parts of it are incomplete, and it is offered as it is.": "الصفحة تصفه. الموقع قيد التطوير النشط، وبعض أجزائه غير مكتملة، ويُقدَّم كما هو.",
"page. For anything else about an order, write to the email address in the footer with the order id.": "الصفحة. ولأي شيء آخر يخص الطلب، راسل عنوان البريد في التذييل مع رقم الطلب.",
"passport": "جواز المقاس",
"piece": "قطعة",
"plus": "مقاس كبير",
"privacy page": "صفحة الخصوصية",
"ready": "جاهز",
"red": "أحمر",
"regular": "عادي",
"sets out what is held and who sees it.": "تشرح ما هو محفوظ ومن يراه.",
"shipped": "تم الشحن",
"slim": "ضيق",
"stock": "جاهز",
"to the price of the pieces, then shows the total before anything is submitted. No tax is added to an order. The server recalculates the same numbers from the same constants when the order is recorded, so the amount on screen and the amount stored agree.": "إلى سعر القطع، ثم تعرض الإجمالي قبل إرسال أي شيء. لا تُضاف ضريبة على الطلب. والسيرفر يعيد حساب نفس الأرقام من نفس الثوابت عند تسجيل الطلب، فيتطابق المعروض مع المحفوظ.",
"to your door": "حتى بابك",
"white": "أبيض",
"yellow": "أصفر",
"© 2026 LUMINA. FUTURE OF FASHION. ALL RIGHTS RESERVED.": "© 2026 LUMINA. مستقبل الموضة. جميع الحقوق محفوظة.",
"1 number missing or impossible": "رقم واحد ناقص أو غير ممكن",
"1 unusual change": "تغيير غير معتاد واحد",
"1 version on record": "نسخة واحدة مسجّلة",
"A card opens the piece: photographs, sizes or made to measure, and how it is made.": "البطاقة تفتح القطعة: الصور، والمقاسات أو التفصيل على المقاس، وكيف تُصنع.",
"A change of fabric": "تغيير القماش",
"A description needs at least 20 characters, or leave it empty to keep the current one.": "الوصف يحتاج 20 حرفًا على الأقل، أو اتركه فارغًا للإبقاء على الحالي.",
"A listing appears here once a designer submits one.": "يظهر الإعلان هنا عندما يقدّم مصمم واحدًا.",
"A more detailed model that builds garment parts properly. It uses about eight times the allowance, about 7 images a day, and falls back to Standard when that is gone.": "نموذج أكثر تفصيلًا يبني أجزاء القطعة كما ينبغي. يستهلك نحو ثمانية أضعاف الحصة، أي نحو 7 صور في اليوم،",
"A name is required.": "الاسم مطلوب.",
"A new verification link is on its way.": "رابط تحقق جديد في الطريق إليك.",
"A partner record is added by the admin, with where its details came from.": "سجل الشريك يضيفه المسؤول، مع مصدر بياناته.",
"A photo, a name, a price in EGP and a description of at least 20 characters. It reaches the store once it is approved.": "صورة، واسم، وسعر بالجنيه، ووصف من 20 حرفًا على الأقل. تصل إلى المتجر بعد اعتمادها.",
"A piece appears here after a customer answers yes to showing a delivered order.": "تظهر القطعة هنا بعد أن يوافق العميل على عرض طلب مُسلَّم.",
"A product name is required": "اسم القطعة مطلوب",
"A stock piece goes straight into the cart. A made-to-measure piece asks for six measurements first, so it is cut to you.": "القطعة الجاهزة تدخل السلة مباشرة. أما المصنوعة على المقاس فتطلب ستة مقاسات أولًا، لتُقصّ عليك.",
"A supplier is added by hand, or arrives with the fabric library.": "المورّد يُضاف يدويًا، أو يأتي مع مكتبة الأقمشة.",
"A thread opens the moment a customer contacts a designer.": "تُفتح المحادثة لحظة تواصل العميل مع المصمم.",
"A version is current that the customer has not approved.": "هناك نسخة سارية لم يعتمدها العميل.",
"A workshop appears here once an order has been assigned to it.": "تظهر الورشة هنا بعد إسناد طلب إليها.",
"AI design": "تصميم بالذكاء الاصطناعي",
"AI-generated design": "تصميم مولَّد بالذكاء الاصطناعي",
"Accepted. The order now carries this revision.": "تم الاعتماد. الطلب يحمل هذه المراجعة الآن.",
"Account deleted": "تم حذف الحساب",
"Account marked verified": "تم تعليم الحساب كموثّق",
"Across all products": "على كل القطع",
"Add a supplier": "أضف مورّدًا",
"Add material": "أضف خامة",
"Add your height above, then take the photo again, so we can turn the photo into centimetres.": "أضف طولك أعلاه، ثم التقط الصورة مرة أخرى، لنحوّل الصورة إلى سنتيمترات.",
"Added to favorites": "أُضيفت إلى المفضلة",
"Admin Portal": "لوحة الإدارة",
"Approved. The order now uses this fabric.": "تم الاعتماد. الطلب يستخدم هذا القماش الآن.",
"Are you sure you want to delete this product?": "هل تريد بالتأكيد حذف هذه القطعة؟",
"Are you sure you want to mark this item as sold?": "هل تريد بالتأكيد تعليم هذا العنصر كمُباع؟",
"Are you sure you want to purge this asset from the grid?": "هل تريد بالتأكيد إزالة هذه القطعة من الشبكة؟",
"Are you sure you want to terminate this asset?": "هل تريد بالتأكيد إنهاء هذه القطعة؟",
"Ask the designer": "اسأل المصمم",
"Ask to cancel this order": "اطلب إلغاء هذا الطلب",
"Asset Terminated": "تم إنهاء القطعة",
"At capacity:": "بكامل السعة:",
"At least one available size": "مقاس متاح واحد على الأقل",
"Attach anyway": "أرفقه على أي حال",
"Availability updated": "تم تحديث التوفّر",
"Average order": "متوسط الطلب",
"Average rating": "متوسط التقييم",
"Awaiting Authorization": "في انتظار الموافقة",
"Awaiting review": "في انتظار المراجعة",
"Bank transfer": "تحويل بنكي",
"Booked with no payment recorded": "محجوز دون دفعة مسجّلة",
"Browse Designers": "تصفّح المصممين",
"Buy it, or measure first": "اشترها، أو قِس أولًا",
"Cancel order": "إلغاء الطلب",
"Cancel this order?": "إلغاء هذا الطلب؟",
"Cancellation asked, waiting for us": "طُلب الإلغاء، في انتظارنا",
"Cancellation declined": "رُفض الإلغاء",
"Cancelled at your request": "أُلغي بطلبك",
"Cancelled orders value": "قيمة الطلبات الملغاة",
"Capacity saved": "تم حفظ السعة",
"Card payments are not available yet.": "الدفع بالبطاقة غير متاح بعد.",
"Care instructions": "تعليمات العناية",
"Cash on delivery": "الدفع عند الاستلام",
"Catalog unavailable": "الكتالوج غير متاح",
"Change status": "تغيير الحالة",
"Change to the quoted price": "تغيير على السعر المعروض",
"Changes sent to LUMINA.": "أُرسلت التغييرات إلى LUMINA.",
"Check the link or browse the store.": "راجع الرابط أو تصفّح المتجر.",
"Choose a workshop first": "اختر ورشة أولًا",
"Chosen in the workshop list above. Press Assign to record it.": "مختارة من قائمة الورش أعلاه. اضغط إسناد لتسجيلها.",
"Circular requests": "طلبات التدوير",
"Cleared and deposit paid. Safe to cut.": "مُعتمدة والعربون مدفوع. آمن للقص.",
"Company profile saved, logo uploaded.": "تم حفظ ملف الشركة ورفع الشعار.",
"Company profile saved.": "تم حفظ ملف الشركة.",
"Complete: every line has a row behind it.": "مكتمل: كل سطر خلفه صف.",
"Composition and weight, for example cotton 180 gsm": "التركيب والوزن، مثل قطن 180 جرام للمتر المربع",
"Confirmed, shipped or delivered": "مؤكد، أو مشحون، أو مُسلَّم",
"Connection Error, please try again later": "خطأ في الاتصال، حاول لاحقًا",
"Connection error, please try again": "خطأ في الاتصال، حاول مرة أخرى",
"Console refreshed": "تم تحديث اللوحة",
"Conversation deleted": "تم حذف المحادثة",
"Cost recorded": "تم تسجيل التكلفة",
"Could not accept the quotation": "تعذّر اعتماد عرض السعر",
"Could not assign the workshop": "تعذّر إسناد الورشة",
"Could not change the availability": "تعذّر تغيير التوفّر",
"Could not check your measurements": "تعذّر فحص مقاساتك",
"Could not decide the request": "تعذّر البت في الطلب",
"Could not delete the sheet": "تعذّر حذف الورقة",
"Could not load conversations": "تعذّر تحميل المحادثات",
"Could not load designers. Please try again.": "تعذّر تحميل المصممين. حاول مرة أخرى.",
"Could not load pieces. Try again.": "تعذّر تحميل القطع. حاول مرة أخرى.",
"Could not load the gallery.": "تعذّر تحميل المعرض.",
"Could not load the tech pack": "تعذّر تحميل الملف الفني",
"Could not load this designer": "تعذّر تحميل هذا المصمم",
"Could not load this piece": "تعذّر تحميل هذه القطعة",
"Could not load this screen.": "تعذّر تحميل هذه الشاشة.",
"Could not move this piece": "تعذّر نقل هذه القطعة",
"Could not open the conversation": "تعذّر فتح المحادثة",
"Could not open the thread": "تعذّر فتح المحادثة",
"Could not place the order": "تعذّر تسجيل الطلب",
"Could not propose the fabric": "تعذّر اقتراح القماش",
"Could not publish": "تعذّر النشر",
"Could not read the applications": "تعذّر قراءة الطلبات",
"Could not read the breakdown": "تعذّر قراءة التفصيل",
"Could not read the cut sheet": "تعذّر قراءة ورقة القص",
"Could not read the fabrics": "تعذّر قراءة الأقمشة",
"Could not read the proposal": "تعذّر قراءة الاقتراح",
"Could not read the record": "تعذّر قراءة السجل",
"Could not read the supplier": "تعذّر قراءة المورّد",
"Could not read the workspace": "تعذّر قراءة مساحة العمل",
"Could not read your capacity setting.": "تعذّر قراءة إعداد السعة.",
"Could not read your history": "تعذّر قراءة سجلك",
"Could not read your verification": "تعذّر قراءة حالة التحقق",
"Could not record the approval": "تعذّر تسجيل الاعتماد",
"Could not record the payment": "تعذّر تسجيل الدفعة",
"Could not request the re-measure": "تعذّر طلب إعادة القياس",
"Could not save": "تعذّر الحفظ",
"Could not save the capacity setting": "تعذّر حفظ إعداد السعة",
"Could not save the design image, please try again": "تعذّر حفظ صورة التصميم، حاول مرة أخرى",
"Could not save the material": "تعذّر حفظ الخامة",
"Could not save the review": "تعذّر حفظ المراجعة",
"Could not save the workshop": "تعذّر حفظ الورشة",
"Could not save your answer": "تعذّر حفظ إجابتك",
"Could not save your answer. Please try again.": "تعذّر حفظ إجابتك. حاول مرة أخرى.",
"Could not save your changes": "تعذّر حفظ تغييراتك",
"Could not send": "تعذّر الإرسال",
"Could not send the application": "تعذّر إرسال الطلب",
"Could not send the question": "تعذّر إرسال السؤال",
"Could not send the quotation": "تعذّر إرسال عرض السعر",
"Could not send the request": "تعذّر إرسال الطلب",
"Could not send the reset link. Try again.": "تعذّر إرسال رابط إعادة التعيين. حاول مرة أخرى.",
"Could not send the verification email.": "تعذّر إرسال رسالة التحقق.",
"Could not send the verification email. Try again.": "تعذّر إرسال رسالة التحقق. حاول مرة أخرى.",
"Could not set the new password.": "تعذّر تعيين كلمة المرور الجديدة.",
"Could not set the new password. Try again.": "تعذّر تعيين كلمة المرور الجديدة. حاول مرة أخرى.",
"Could not update the stage": "تعذّر تحديث المرحلة",
"Could not upload the photo": "تعذّر رفع الصورة",
"Customer instructions": "تعليمات العميل",
"Customer, method or id": "العميل، أو الطريقة، أو الرقم",
"Customer, product or comment": "العميل، أو القطعة، أو التعليق",
"Customers and designers appear here when they sign up.": "يظهر العملاء والمصممون هنا عند إنشاء حساباتهم.",
"Daily Limit": "الحد اليومي",
"Date unknown": "التاريخ غير معروف",
"Decision saved": "تم حفظ القرار",
"Delete account": "حذف الحساب",
"Delete conversation": "حذف المحادثة",
"Delete failed": "فشل الحذف",
"Delete listing": "حذف الإعلان",
"Delete material": "حذف الخامة",
"Delete piece": "حذف القطعة",
"Delete review": "حذف التقييم",
"Delete this account?": "حذف هذا الحساب؟",
"Delete this conversation?": "حذف هذه المحادثة؟",
"Delete this listing?": "حذف هذا الإعلان؟",
"Delete this material?": "حذف هذه الخامة؟",
"Delete this review?": "حذف هذا التقييم؟",
"Delivered. One answer is enough.": "تم التسليم. إجابة واحدة تكفي.",
"Deposit due": "العربون مستحق",
"Deposit not paid yet: do not cut.": "العربون لم يُدفع بعد: لا تقصّ.",
"Deposit paid": "العربون مدفوع",
"Deposits marked paid": "تم تعليم العربون كمدفوع",
"Design published successfully!": "تم نشر التصميم بنجاح!",
"Design published to store successfully": "نُشر التصميم في المتجر بنجاح",
"Designer accounts appear here once they sign up.": "تظهر حسابات المصممين هنا بعد إنشائها.",
"Designer is still writing version": "المصمم لا يزال يكتب النسخة",
"Designer list unavailable": "قائمة المصممين غير متاحة",
"Designer not found": "المصمم غير موجود",
"Designer revenue": "إيرادات المصمم",
"Designers on LUMINA": "المصممون على LUMINA",
"Detailed Description (min 20 chars)": "وصف تفصيلي (20 حرفًا على الأقل)",
"Direction set.": "تم تثبيت الاتجاه.",
"Due soon": "مستحق قريبًا",
"Ease, length changes, anything beyond the measurements": "الراحة، وتغيير الطول، وأي شيء خارج المقاسات",
"Edit payment": "تعديل الدفعة",
"Edit supplier": "تعديل المورّد",
"Enter AI Studio": "دخول استوديو الذكاء الاصطناعي",
"Enter a number between": "أدخل رقمًا بين",
"Enter a price greater than zero.": "أدخل سعرًا أكبر من صفر.",
"Enter your email address first, then press it again.": "أدخل بريدك الإلكتروني أولًا، ثم اضغطها مرة أخرى.",
"Enter your email address first.": "أدخل بريدك الإلكتروني أولًا.",
"Every line of this record has something behind it": "كل سطر في هذا السجل خلفه شيء",
"Every listing has stock": "كل إعلان له مخزون",
"Every order arrives here with the piece, the customer and the stage it is at.": "كل طلب يصل هنا مع القطعة، والعميل، والمرحلة التي هو فيها.",
"Everyone approved, ready to order": "الجميع اعتمد، جاهز للطلب",
"Everyone who has published a piece here, and how much of their work is on the store.": "كل من نشر قطعة هنا، ومقدار ما لديه على المتجر.",
"Fabric changes": "تغييرات الأقمشة",
"Failed to fetch orders": "تعذّر جلب الطلبات",
"Failed to fetch products": "تعذّر جلب القطع",
"Failed to load orders": "تعذّر تحميل الطلبات",
"Feedback Rejection": "رفض التقييم",
"Feedback left on a product shows up here.": "تظهر هنا التقييمات المكتوبة على القطع.",
"Feedback submitted successfully": "أُرسل التقييم بنجاح",
"Finalize Transaction": "إتمام المعاملة",
"Fit cases": "حالات المقاس",
"Fit history": "سجل المقاس",
"Fit notes": "ملاحظات المقاس",
"Fit, fabric, timing: ask here. The thread stays with the order, so the answer is there later.": "المقاس أو القماش أو التوقيت: اسأل هنا. المحادثة تبقى مع الطلب، فتجد الجواب لاحقًا.",
"Gallery unavailable": "المعرض غير متاح",
"Generate a design first.": "أنشئ تصميمًا أولًا.",
"Generation queue complete.": "انتهت قائمة التوليد.",
"Generation stopped. Please retry.": "توقف التوليد. حاول مرة أخرى.",
"Geolocation is not supported by your browser": "متصفحك لا يدعم تحديد الموقع",
"Get Started Free": "ابدأ مجانًا",
"Group created. Invite codes:": "أُنشئت المجموعة. رموز الدعوة:",
"Group quotation issued.": "صدر عرض سعر المجموعة.",
"Held for a second look before cutting.": "محجوزة لنظرة ثانية قبل القص.",
"High detail was unavailable, so this image is the standard model.": "التفاصيل العالية لم تكن متاحة، فهذه الصورة من النموذج القياسي.",
"Highest amount": "أعلى مبلغ",
"Highest price": "أعلى سعر",
"Highest rating": "أعلى تقييم",
"Highest revenue": "أعلى إيراد",
"Highest spend": "أعلى إنفاق",
"Highest total": "أعلى إجمالي",
"How this price is made": "كيف يتكوّن هذا السعر",
"Identity Updated Successfully": "تم تحديث الهوية بنجاح",
"Identity Verification Failed": "فشل التحقق من الهوية",
"If that address has an account, a reset link is on its way.": "إن كان لهذا العنوان حساب، فرابط إعادة التعيين في الطريق.",
"Image generation failed after": "فشل توليد الصورة بعد",
"Image generation failed.": "فشل توليد الصورة.",
"Image generation failed. Please try again later.": "فشل توليد الصورة. حاول لاحقًا.",
"Image request timed out after 60 seconds. Please retry.": "انتهت مهلة طلب الصورة بعد 60 ثانية. حاول مرة أخرى.",
"Image server unavailable.": "سيرفر الصور غير متاح.",
"In production": "قيد التنفيذ",
"In production, quality check, delivery. The customer sees the same stage you set, so mark it as you go.": "تنفيذ، ثم فحص جودة، ثم تسليم. العميل يرى نفس المرحلة التي تحددها، فسجّلها أولًا بأول.",
"In stock": "متوفر",
"In the payment ledger with no order id": "في سجل المدفوعات دون رقم طلب",
"Inside the warning window before the promised date.": "داخل نافذة التحذير قبل الموعد الموعود.",
"Explore the collection, or start a design in the studio": "استكشف المجموعة، أو ابدأ تصميمك في الاستوديو",
"Just right": "مناسب تمامًا",
"Keep mine": "أبقِ رقمي",
"Keeping your tape number.": "نُبقي رقم الشريط الخاص بك.",
"Kept as it was.": "بقي كما كان.",
"LUMINA Identity Initialized! Check your email.": "تم تهيئة هوية LUMINA! راجع بريدك.",
"LUMINA is a store for made-to-measure clothing and one-off pieces from independent designers. Pick a piece, take your measurements, and the designer makes it for you.": "LUMINA متجر للملابس المصنوعة على المقاس والقطع الفريدة من مصممين مستقلين. اختر قطعة، وخذ مقاساتك، ويصنعها المصمم لك.",
"LUMINA studio": "استوديو LUMINA",
"Lay the T-shirt flat and measure across; we double it.": "افرد التي شيرت على سطح مستوٍ وقس العرض؛ ونضاعفه.",
"Lay the T-shirt flat and measure straight.": "افرد التي شيرت على سطح مستوٍ وقس مباشرة.",
"Length is right": "الطول مناسب",
"Listing deleted": "حُذف الإعلان",
"Live Feed": "البث المباشر",
"Location Access Denied": "تم رفض الوصول إلى الموقع",
"Location Detected Successfully!": "تم تحديد الموقع بنجاح!",
"Login Failed": "فشل تسجيل الدخول",
"Logo on file": "الشعار محفوظ",
"Lowest amount": "أقل مبلغ",
"Lowest price": "أقل سعر",
"Lowest rating": "أقل تقييم",
"Lowest stock": "أقل مخزون",
"Lowest total": "أقل إجمالي",
"Margin against estimate": "الهامش مقابل التقدير",
"Margin rate": "نسبة الهامش",
"Mark this account verified?": "تعليم هذا الحساب كموثّق؟",
"Mark verified": "علّم كموثّق",
"Material added": "أُضيفت الخامة",
"Material deleted": "حُذفت الخامة",
"Material saved": "حُفظت الخامة",
"Message not sent": "لم تُرسل الرسالة",
"Message sent": "أُرسلت الرسالة",
"Most listings": "الأكثر إعلانات",
"Most orders": "الأكثر طلبات",
"Most pieces sold": "الأكثر بيعًا للقطع",
"Move forward": "تقديم",
"Move the stage": "نقل المرحلة",
"Name A–Z": "الاسم أ-ي",
"Name or email": "الاسم أو البريد",
"Name, designer or id": "الاسم، أو المصمم، أو الرقم",
"Name, email or phone": "الاسم، أو البريد، أو الهاتف",
"Neither the estimate nor the tech pack has a material for the piece.": "لا التقدير ولا الملف الفني يحمل خامة لهذه القطعة.",
"Network Disruption": "انقطاع في الشبكة",
"New listings from designers land here for approval.": "تصل الإعلانات الجديدة من المصممين إلى هنا للاعتماد.",
"New message from": "رسالة جديدة من",
"New product name": "اسم قطعة جديد",
"New sheet.": "ورقة جديدة.",
"Newest first": "الأحدث أولًا",
"No Data": "لا بيانات",
"No accounts match": "لا حسابات مطابقة",
"No accounts yet": "لا حسابات بعد",
"No change recorded.": "لا تغيير مسجّل.",
"No comment provided": "لا تعليق",
"No comparable price.": "لا سعر قابل للمقارنة.",
"No conversations yet": "لا محادثات بعد",
"No delivered piece cut from this sheet has feedback yet.": "لا تقييم بعد على قطعة مسلَّمة قُصّت من هذه الورقة.",
"No delivered pieces yet": "لا قطع مسلَّمة بعد",
"No description available": "لا وصف متاح",
"No designer has published a piece yet.": "لم ينشر أي مصمم قطعة بعد.",
"No designer on an order yet": "لا مصمم على أي طلب بعد",
"No designers have published pieces yet.": "لم ينشر المصممون قطعًا بعد.",
"No designers yet": "لا مصممين بعد",
"No detailed data available.": "لا بيانات تفصيلية متاحة.",
"No finished pieces have been shared yet. When a customer receives an order and chooses to share it, it will appear here.": "لم تُشارك قطع منتهية بعد. وعندما يستلم عميل طلبه ويختار مشاركته، ستظهر هنا.",
"No limit. You are taking work without a cap.": "بلا حد. أنت تستقبل عملًا دون سقف.",
"No line items": "لا بنود",
"No listings match": "لا إعلانات مطابقة",
"No listings waiting, no unpaid orders, no low stock.": "لا إعلانات منتظرة، ولا طلبات غير مدفوعة، ولا مخزون منخفض.",
"No listings yet": "لا إعلانات بعد",
"No logo uploaded yet": "لم يُرفع شعار بعد",
"No material recorded": "لا خامة مسجّلة",
"No measurement sheet on this account yet.": "لا توجد ورقة مقاسات على هذا الحساب بعد.",
"No measurement sheet on your account yet.": "لا ورقة مقاسات على حسابك بعد.",
"No measurement sheet yet": "لا ورقة مقاسات بعد",
"No messages yet": "لا رسائل بعد",
"No messages yet. Say hello.": "لا رسائل بعد. ابدأ التحية.",
"No numbers on this sheet yet.": "لا أرقام في هذه الورقة بعد.",
"No orders match": "لا طلبات مطابقة",
"No orders yet": "لا طلبات بعد",
"No price breakdown on this order.": "لا تفصيل سعر على هذا الطلب.",
"No reviews match": "لا تقييمات مطابقة",
"No reviews yet": "لا تقييمات بعد",
"No setting yet.": "لا إعداد بعد.",
"No sizing": "لا مقاسات",
"No statement.": "لا بيان.",
"No suppliers yet": "لا مورّدين بعد",
"No test payments recorded": "لا دفعات تجريبية مسجّلة",
"No transactions match": "لا معاملات مطابقة",
"No transactions yet": "لا معاملات بعد",
"No workshop has been assigned a piece": "لم تُسند أي قطعة إلى ورشة",
"No workshops yet": "لا ورش بعد",
"No, keep it private": "لا، أبقها خاصة",
"Not approved yet.": "لم يُعتمد بعد.",
"Not asked": "لم يُسأل",
"Not set yet": "لم يُضبط بعد",
"Not shown": "غير معروض",
"Not shown until you answer": "لا يُعرض حتى تجيب",
"Not signed in": "غير مسجّل الدخول",
"Not started": "لم يبدأ",
"Not verified": "غير موثّق",
"Nothing here yet": "لا شيء هنا بعد",
"Nothing is waiting for approval.": "لا شيء ينتظر الاعتماد.",
"Nothing is waiting for review right now.": "لا شيء ينتظر المراجعة الآن.",
"Nothing matches that search.": "لا شيء يطابق هذا البحث.",
"Nothing needs attention": "لا شيء يحتاج انتباهًا",
"Nothing published yet.": "لم يُنشر شيء بعد.",
"Nothing sold through a real payment yet.": "لم يُبع شيء عبر دفعة حقيقية بعد.",
"Notifications from designers and the store will show up here.": "تظهر هنا إشعارات المصممين والمتجر.",
"Notifications marked read": "تم تعليم الإشعارات كمقروءة",
"Occasion not set": "المناسبة غير محددة",
"Oldest first": "الأقدم أولًا",
"On time": "في الموعد",
"One piece needs your measurements before this order can be placed": "قطعة واحدة تحتاج مقاساتك قبل تسجيل هذا الطلب",
"One-off pieces uploaded by our designers": "قطع فريدة يرفعها مصممونا",
"Open a piece": "افتح قطعة",
"Order Items": "بنود الطلب",
"Order Timeline": "الجدول الزمني للطلب",
"Order cancelled at the customer request": "أُلغي الطلب بطلب العميل",
"Order failed": "فشل الطلب",
"Order id, customer or phone": "رقم الطلب، أو العميل، أو الهاتف",
"Order linked to the group.": "تم ربط الطلب بالمجموعة.",
"Order placed.": "تم تسجيل الطلب.",
"Order received. Payment is not available yet, so nothing has been charged.": "تم استلام الطلب. الدفع غير متاح بعد، فلم يُحصَّل شيء.",
"Order recorded - test payment": "سُجّل الطلب - دفعة تجريبية",
"Order timeline": "الجدول الزمني للطلب",
"Orders appear here the moment a customer checks out.": "تظهر الطلبات هنا لحظة إتمام العميل للطلب.",
"Out for delivery": "خرج للتوصيل",
"Paid orders": "الطلبات المدفوعة",
"Paid orders with a real payment": "طلبات مدفوعة بدفعة حقيقية",
"Paid, real orders only": "المدفوعة فقط، الطلبات الحقيقية",
"Password must be at least 6 characters.": "كلمة المرور 6 أحرف على الأقل.",
"Password updated. You can sign in now.": "تم تحديث كلمة المرور. يمكنك تسجيل الدخول الآن.",
"Passwords do not match": "كلمتا المرور غير متطابقتين",
"Past the promised date": "تجاوز الموعد الموعود",
"Paused: new orders are refused until you unpause.": "متوقف: تُرفض الطلبات الجديدة حتى تعيد التشغيل.",
"Payment recorded": "سُجّلت الدفعة",
"Pending payment": "في انتظار الدفع",
"Phone Number": "رقم الهاتف",
"Photo check only. Nothing you typed changes unless you tap the number the photo suggests.": "فحص بالصورة فقط. لا يتغير أي رقم كتبته إلا إذا ضغطت على الرقم الذي تقترحه الصورة.",
"Pick how it fitted first.": "اختر أولًا كيف جاء المقاس.",
"Piece deleted": "حُذفت القطعة",
"Piece is not shown": "القطعة غير معروضة",
"Piece is now shown": "القطعة معروضة الآن",
"Piece moved to": "نُقلت القطعة إلى",
"Piece not found": "القطعة غير موجودة",
"Pieces sold": "القطع المبيعة",
"Pieces unavailable": "القطع غير متاحة",
"Please Sign In First": "سجّل الدخول أولًا",
"Please check this number again.": "راجع هذا الرقم مرة أخرى.",
"Please choose your colour first": "اختر لونك أولًا",
"Please choose your size first": "اختر مقاسك أولًا",
"Please enter a description first": "أدخل وصفًا أولًا",
"Please fill all mandatory fields": "املأ كل الحقول المطلوبة",
"Please fill all shipping details": "املأ كل بيانات الشحن",
"Please login first": "سجّل الدخول أولًا",
"Please sign in.": "سجّل الدخول.",
"Please try again in a moment.": "حاول مرة أخرى بعد لحظات.",
"Please try again later.": "حاول لاحقًا.",
"Please write a comment": "اكتب تعليقًا",
"Pollinations fallback (Cloudflare is not configured)": "بديل Pollinations (Cloudflare غير مهيأ)",
"Premium is active.": "الخطة المميزة مفعّلة.",
"Preparing 4 images...": "جارٍ تجهيز 4 صور...",
"Price for this design in EGP": "سعر هذا التصميم بالجنيه",
"Price on request": "السعر عند الطلب",
"Price recorded": "سُجّل السعر",
"Product added to cart": "أُضيفت القطعة إلى السلة",
"Product deleted successfully": "حُذفت القطعة بنجاح",
"Product not found": "القطعة غير موجودة",
"Product renamed": "تم تغيير اسم القطعة",
"Production complexity": "تعقيد التنفيذ",
"Production stage updated": "تم تحديث مرحلة التنفيذ",
"Proposal sent to the group.": "أُرسل الاقتراح إلى المجموعة.",
"Provider limit reached": "بلغنا حد المزوّد",
"Publish a piece": "انشر قطعة",
"Published version": "النسخة المنشورة",
"Quality check": "فحص الجودة",
"Queue is clear": "القائمة فارغة",
"Quotation accepted.": "تم اعتماد عرض السعر.",
"Re-measure requested for": "طُلب إعادة القياس لـ",
"Reading the photo...": "جارٍ قراءة الصورة...",
"Reading the record...": "جارٍ قراءة السجل...",
"Ready in": "جاهز في",
"Ready to save:": "جاهز للحفظ:",
"Ready to upload": "جاهز للرفع",
"Ready to wear": "جاهز للارتداء",
"Real order": "طلب حقيقي",
"Record a price": "سجّل سعرًا",
"Record payment": "سجّل دفعة",
"Refunds recorded": "المبالغ المستردة المسجّلة",
"Remove this generation? The image goes with it.": "حذف هذه الصورة المولَّدة؟ ستُحذف الصورة معها.",
"Removed from favorites": "أُزيلت من المفضلة",
"Rename failed": "فشل تغيير الاسم",
"Rename failed: network error": "فشل تغيير الاسم: خطأ في الشبكة",
"Request declined": "رُفض الطلب",
"Request failed": "فشل الطلب",
"Request failed (": "فشل الطلب (",
"Request something like this": "اطلب شيئًا مثل هذا",
"Revenue by month": "الإيراد شهريًا",
"Review deleted": "حُذف التقييم",
"SOLD OUT": "نفدت الكمية",
"Sales mix": "توزيع المبيعات",
"Sample approved.": "اعتُمدت العيّنة.",
"Save decision": "احفظ القرار",
"Save price": "احفظ السعر",
"Save state": "احفظ الحالة",
"Save status": "احفظ الحالة",
"Save workshop": "احفظ الورشة",
"Saved as version": "حُفظت كنسخة",
"Select up to 5 images": "اختر حتى 5 صور",
"Send a new revision": "أرسل مراجعة جديدة",
"Send feedback": "أرسل التقييم",
"Send the quotation": "أرسل عرض السعر",
"Send the request": "أرسل الطلب",
"Sent. The customer sees a difference of": "أُرسل. يرى العميل فرقًا قدره",
"Sent. The designer sees your question.": "أُرسل. يرى المصمم سؤالك.",
"Sent. Your application is in the queue for review.": "أُرسل. طلبك في قائمة المراجعة.",
"Server connection error": "خطأ في الاتصال بالسيرفر",
"Set the verification state": "حدّد حالة التحقق",
"Share of orders cancelled": "نسبة الطلبات الملغاة",
"Sheet cleared, its pieces can be cut": "اعتُمدت الورقة، ويمكن قص قطعها",
"Sheet deleted": "حُذفت الورقة",
"Sheet marked": "عُلّمت الورقة",
"Sheet not cleared yet: do not cut.": "الورقة لم تُعتمد بعد: لا تقصّ.",
"Shipping rates could not be loaded. Please reload the page.": "تعذّر تحميل أسعار الشحن. أعد تحميل الصفحة.",
"Shoulder set to": "ضُبط الكتف على",
"Show more designs": "اعرض المزيد من التصاميم",
"Show the guided tour": "اعرض الجولة الإرشادية",
"Shown on the studio pieces page": "معروضة في صفحة قطع الاستوديو",
"Sign in first": "سجّل الدخول أولًا",
"Sign in to contact the designer": "سجّل الدخول للتواصل مع المصمم",
"Sign in to message the designer": "سجّل الدخول لمراسلة المصمم",
"Signed in. We keep these numbers for your next order.": "سجّلنا دخولك، وهذه المقاسات محفوظة لطلبك القادم.",
"Sold Out": "نفدت الكمية",
"Sold out": "نفدت الكمية",
"Standard model (high detail unavailable)": "النموذج القياسي (التفاصيل العالية غير متاحة)",
"State saved": "حُفظت الحالة",
"Still missing:": "لا يزال ناقصًا:",
"Still open": "لا يزال مفتوحًا",
"Stitch type, topstitching, hems, pressing": "نوع الخياطة، والخياطة الظاهرة، والحواشي، والكيّ",
"Stitching and finishing": "الخياطة والتشطيب",
"Stop showing it": "أوقف عرضها",
"Subscription cancelled.": "أُلغي الاشتراك.",
"Supplier saved": "حُفظ المورّد",
"System Error": "خطأ في النظام",
"TEST MODE: this order completes as a test payment. No money is taken, no card is charged, and the order is marked as a test everywhere.": "الوضع التجريبي: هذا الطلب يكتمل كدفعة تجريبية. لا يُحصَّل مال، ولا تُخصم بطاقة، ويُعلَّم الطلب كتجربة في كل مكان.",
"Taking an estimate keeps it labelled as an estimate on your sheet. Nothing here is called measured.": "أخذ تقدير يُبقيه مُعلَّمًا كتقدير على ورقتك. لا شيء هنا يُسمّى مقيسًا.",
"Target URL:": "الرابط الهدف:",
"Tech pack": "الملف الفني",
"Tech pack version not approved": "نسخة الملف الفني غير معتمدة",
"Temporary image-service error": "خطأ مؤقت في خدمة الصور",
"Test order": "طلب تجريبي",
"Test payment": "دفعة تجريبية",
"Test payment: the order was recorded and nothing was charged.": "دفعة تجريبية: سُجّل الطلب ولم يُحصَّل شيء.",
"Test payments": "الدفعات التجريبية",
"That design did not publish. Try again, and write to us if it keeps happening.": "لم يُنشر هذا التصميم. حاول مرة أخرى، وراسلنا إن تكرر الأمر.",
"That designer has not applied yet": "هذا المصمم لم يتقدّم بعد",
"That did not work": "لم ينجح ذلك",
"That file is not an image": "هذا الملف ليس صورة",
"That image is larger than 5 MB": "هذه الصورة أكبر من 5 ميجابايت",
"That photo could not be read. Try another one, or keep the tape numbers.": "تعذّرت قراءة تلك الصورة. جرّب صورة أخرى، أو أبقِ أرقام الشريط.",
"That piece did not delete": "لم تُحذف تلك القطعة",
"That workshop is not in the list": "هذه الورشة ليست في القائمة",
"That workshop is not in the list above": "هذه الورشة ليست في القائمة أعلاه",
"The Elite Selection": "النخبة المختارة",
"The analytics could not be read": "تعذّرت قراءة التحليلات",
"The camera has not started yet. Give it a second and try again.": "الكاميرا لم تبدأ بعد. انتظر لحظة وحاول مرة أخرى.",
"The collection": "المجموعة",
"The colour the piece is cut in": "اللون الذي تُقصّ به القطعة",
"The connection dropped. Check your connection and try again.": "انقطع الاتصال. راجع اتصالك وحاول مرة أخرى.",
"The cut sheet": "ورقة القص",
"The designer list could not be read just now.": "تعذّرت قراءة قائمة المصممين الآن.",
"The executive figures could not be read": "تعذّرت قراءة أرقام الإدارة التنفيذية",
"The fit history could not be read": "تعذّرت قراءة سجل المقاس",
"The image could not be generated.": "تعذّر توليد الصورة.",
"The image provider is rate-limiting requests.": "مزوّد الصور يحدّ من الطلبات حاليًا.",
"The image response could not be decoded.": "تعذّر فك ترميز استجابة الصورة.",
"The image server returned no image.": "لم يُعد سيرفر الصور أي صورة.",
"The ledger fills up as customers pay.": "يمتلئ السجل عندما يدفع العملاء.",
"The ledger has no transactions recorded yet.": "لا معاملات مسجّلة في السجل بعد.",
"The library could not be read": "تعذّرت قراءة المكتبة",
"The logo could not be uploaded": "تعذّر رفع الشعار",
"The passport could not be read": "تعذّرت قراءة الجواز",
"The photo agrees with your numbers. Nothing to change.": "الصورة تتفق مع أرقامك. لا شيء يحتاج تغييرًا.",
"The photo check is not available right now. Nothing is lost: your tape numbers are all we need.": "فحص الصورة غير متاح الآن. لا شيء يضيع: أرقام الشريط هي كل ما نحتاجه.",
"The photo gave an unlikely shoulder, so we are ignoring it. Your tape numbers stand.": "أعطت الصورة عرض كتف غير معقول، لذا نتجاهلها. أرقام شريطك هي المعتمدة.",
"The photo suggests": "الصورة تقترح",
"The photo was not clear enough to read a shoulder. Stand straight on in good light, or keep the tape numbers.": "لم تكن الصورة واضحة بما يكفي لقراءة الكتف. قف مستقبلًا في إضاءة جيدة، أو أبقِ أرقام الشريط.",
"The pieces could not be loaded. Please try again in a moment.": "تعذّر تحميل القطع. حاول بعد لحظات.",
"The promised date is the listing lead time counted from the order date.": "الموعد الموعود هو مدة التنفيذ في الإعلان محسوبة من تاريخ الطلب.",
"The provider response was not an image.": "استجابة المزوّد لم تكن صورة.",
"The provider returned a small notice image instead of a generated design.": "أعاد المزوّد صورة تنبيه صغيرة بدلًا من تصميم مولَّد.",
"The provider returned an empty image.": "أعاد المزوّد صورة فارغة.",
"The quality record": "سجل الجودة",
"The quotation": "عرض السعر",
"The record of this order": "سجل هذا الطلب",
"The server returned an incomplete image.": "أعاد السيرفر صورة غير مكتملة.",
"The studio could not generate this image.": "تعذّر على الاستوديو توليد هذه الصورة.",
"The suppliers could not be read": "تعذّرت قراءة المورّدين",
"The two fabrics cannot be compared on price.": "لا يمكن مقارنة القماشين في السعر.",
"The two passwords do not match.": "كلمتا المرور غير متطابقتين.",
"The workshop holding the piece has more open pieces than the limit.": "الورشة التي تحمل القطعة لديها قطع مفتوحة أكثر من الحد.",
"The workshop list is not open on this drawer": "قائمة الورش غير مفتوحة في هذا الدرج",
"The workshops could not be read": "تعذّرت قراءة الورش",
"This designer cannot be reached right now.": "لا يمكن الوصول إلى هذا المصمم الآن.",
"This designer has not listed anything yet.": "هذا المصمم لم يعرض شيئًا بعد.",
"This is a test order. No money was taken and no card was charged.": "هذا طلب تجريبي. لم يُحصَّل مال ولم تُخصم بطاقة.",
"This option is only available for designers": "هذا الخيار متاح للمصممين فقط",
"This order has no stored items.": "لا بنود محفوظة في هذا الطلب.",
"This piece did not load": "لم تُحمَّل هذه القطعة",
"This piece is cut to your measurements, so it needs a measurement sheet before it can go in the cart.": "هذه القطعة تُقصّ على مقاسك، فتحتاج ورقة مقاسات قبل دخولها السلة.",
"This piece needs a measurement sheet first": "هذه القطعة تحتاج ورقة مقاسات أولًا",
"This record is not complete yet": "هذا السجل غير مكتمل بعد",
"This table fills when a piece on a real order carries a designer.": "يمتلئ هذا الجدول عندما تحمل قطعة في طلب حقيقي اسم مصمم.",
"This workshop is not verified": "هذه الورشة غير موثّقة",
"Too loose": "واسع أكثر من اللازم",
"Too tight": "ضيق أكثر من اللازم",
"Try a different search or filter.": "جرّب بحثًا أو تصفية أخرى.",
"Try a different search.": "جرّب بحثًا آخر.",
"Try again": "حاول مرة أخرى",
"Try clearing the search or the filters.": "جرّب إفراغ البحث أو التصفية.",
"Two stars or fewer": "نجمتان أو أقل",
"Update your measurements": "حدّث مقاساتك",
"Upload New Design": "ارفع تصميمًا جديدًا",
"Upload failed": "فشل الرفع",
"Upload your first piece": "ارفع قطعتك الأولى",
"Valid Price": "سعر صالح",
"View their listings": "اعرض إعلاناتهم",
"Waiting for a design direction": "في انتظار اتجاه التصميم",
"Waiting for approvals": "في انتظار الاعتمادات",
"Waiting for everyone to join": "في انتظار انضمام الجميع",
"Waiting for measurements": "في انتظار المقاسات",
"Waiting for the designer": "في انتظار المصمم",
"Waiting for the group quotation": "في انتظار عرض سعر المجموعة",
"Wash and iron": "غسيل وكيّ",
"We could not find a person in the photo. Stand further back so your whole body is in the frame, or keep the tape numbers.": "لم نجد شخصًا في الصورة. قف أبعد قليلًا ليظهر جسمك كله في الإطار، أو أبقِ أرقام الشريط.",
"We could not find that piece": "لم نجد تلك القطعة",
"We have your request and will come back to you.": "وصلنا طلبك وسنعود إليك.",
"We review it and confirm. The order does not change on its own.": "نراجعه ونعتمده. الطلب لا يتغير من تلقاء نفسه.",
"Welcome back.": "مرحبًا بعودتك.",
"What independent designers have published. Every card shows the piece, the price and who made it.": "ما نشره المصممون المستقلون. كل بطاقة تُظهر القطعة والسعر ومن صنعها.",
"What the customer asked for, in their words": "ما طلبه العميل، بكلماته",
"What would you like to ask about this quotation?": "ماذا تريد أن تسأل عن عرض السعر هذا؟",
"What you have earned": "ما كسبته",
"What you pay": "ما تدفعه",
"WhatsApp opened to contact designer": "فُتح واتساب للتواصل مع المصمم",
"Which area?": "أي منطقة؟",
"Why is it staying open? The customer sees this.": "لماذا يبقى مفتوحًا؟ العميل يرى هذا.",
"Why would you like to cancel?": "لماذا تريد الإلغاء؟",
"Working it out...": "جارٍ الحساب...",
"Workshop assigned and recorded": "أُسندت الورشة وسُجّلت",
"Workshop assigned, with the unverified state on the record": "أُسندت الورشة، مع تسجيل حالتها غير الموثّقة",
"Workshop over its open-piece limit": "الورشة تجاوزت حد قطعها المفتوحة",
"Workshop saved": "حُفظت الورشة",
"Worth a personal reply": "يستحق ردًا شخصيًا",
"Would order again": "سيطلب مرة أخرى",
"Write a short reason.": "اكتب سببًا مختصرًا.",
"Write why the order is being cancelled.": "اكتب سبب إلغاء الطلب.",
"You approved version": "اعتمدت النسخة",
"You approved your specification.": "اعتمدت مواصفاتك.",
"You joined": "انضممت",
"You must be registered first": "يجب أن تكون مسجّلًا أولًا",
"You must be registered first for this action": "يجب أن تكون مسجّلًا أولًا لهذا الإجراء",
"You must be registered first to access AI Studio": "يجب أن تكون مسجّلًا أولًا لدخول استوديو الذكاء الاصطناعي",
"You must be registered first to access the Designer Portal": "يجب أن تكون مسجّلًا أولًا لدخول بوابة المصمم",
"You must be registered first to access your dashboard": "يجب أن تكون مسجّلًا أولًا لدخول لوحة التحكم",
"You must be registered first to see your fit passport": "يجب أن تكون مسجّلًا أولًا لرؤية جواز مقاسك",
"You must be registered first to view favorites": "يجب أن تكون مسجّلًا أولًا لرؤية المفضلة",
"You pay a deposit when you order and the balance before the piece ships. The cart and your order history show both.": "تدفع عربونًا عند الطلب والمتبقي قبل شحن القطعة. والسلة وسجل طلباتك يعرضان الاثنين.",
"You said yes. Waiting for LUMINA to check it": "قلت نعم. في انتظار مراجعة LUMINA",
"Your designs will appear here once you upload one.": "تظهر تصاميمك هنا بعد رفع أول تصميم.",
"Your instructions": "تعليماتك",
"Your measurements are on file": "مقاساتك محفوظة",
"Your measurements are saved. Only you can read them.": "مقاساتك محفوظة. أنت وحدك من يقرأها.",
"Your measurements could not be read just now.": "تعذّرت قراءة مقاساتك الآن.",
"Your measurements were submitted on": "أُرسلت مقاساتك في",
"Your orders": "طلباتك",
"Your piece": "قطعتك",
"Your revenue and uploads, counted from the orders that went through.": "إيرادك ورفعاتك، محسوبة من الطلبات التي تمت.",
"Your tiers give": "فئتك تمنحك",
"Zero Matches": "لا نتائج",
"No transaction records found.": "لا توجد سجلات معاملات.",
"Send": "إرسال",
"measurements": "المقاسات",
"Messages": "الرسائل",
"Nothing with a deadline yet. A deadline appears once an order has a lead time on its listing.": "لا شيء له موعد نهائي بعد. يظهر الموعد النهائي عندما يكون لطلب ما مدة تنفيذ في إعلانه.",
"Nothing to share yet. A piece shows up here once its order is delivered.": "لا شيء للمشاركة بعد. تظهر القطعة هنا بعد تسليم طلبها.",
"No favorites curated yet.": "لا توجد قطع مفضلة بعد.",
"free": "مجاني",
"Free": "مجاني",
"designer": "مصمم",
"pending": "بانتظار الدفع",
"Pending": "بانتظار الدفع",
"processing": "قيد المعالجة",
"Processing": "قيد المعالجة",
"Confirmed": "مؤكد",
"cancelled": "ملغي",
"Cancelled": "ملغي",
"Shipped": "تم الشحن",
"delivered": "تم التوصيل",
"Delivered": "تم التوصيل",
"draft": "مسودة",
"Draft": "مسودة",
"Shoulder": "الكتف",
"Length": "الطول",
"Sleeve": "الكم",
"Upper arm": "أعلى الذراع",
"Neck": "الرقبة",
"Not reviewed yet": "لم تُراجع بعد",
"Measured and entered by the customer. Not reviewed yet.": "قيس وأُدخل من العميل، ولم تُراجع بعد.",
"Sleeve is not on this sheet. It is required for a t-shirt.": "الكم غير مسجّل في هذه الورقة، وهو مطلوب للتي شيرت.",
"Some numbers here need another look. The studio decides whether to ask you for a re-measure.": "بعض الأرقام هنا تحتاج مراجعة. يقرر الاستوديو ما إذا كان سيطلب منك إعادة القياس.",
"Account": "الحساب",
"Actions": "إجراءات",
"Area": "المنطقة",
"Availability": "التوفر",
"Capacity": "الطاقة",
"Catalogue": "الكتالوج",
"Category": "الفئة",
"Comment": "التعليق",
"Customer said": "رأي العميل",
"Date": "التاريخ",
"Days": "الأيام",
"Defects": "العيوب",
"Estimator": "المقدّر",
"Garment": "القطعة",
"In review": "قيد المراجعة",
"Items": "القطع",
"Last message": "آخر رسالة",
"Last price": "آخر سعر",
"Left": "التاريخ",
"Listings": "الإعلانات",
"Material": "الخامة",
"Method": "الطريقة",
"Minimum": "الحد الأدنى",
"Ordered": "تاريخ الطلب",
"Piece": "القطعة",
"Placed": "تاريخ الطلب",
"Price": "السعر",
"Prices": "الأسعار",
"Product": "المنتج",
"Rating": "التقييم",
"Reason": "السبب",
"Reference": "المرجع",
"Reliability": "الموثوقية",
"Review": "المراجعة",
"Role": "الدور",
"Seen": "آخر ظهور",
"Spend": "الإنفاق",
"State": "الحالة",
"Stock": "المخزون",
"Suits": "يناسب",
"Supplier": "المورّد",
"Tier": "الفئة",
"Times": "المرات",
"Unread": "غير مقروء",
"Value sold": "قيمة المبيعات",
"Verified": "موثّق",
"Waiting": "الانتظار",
"What it has done": "ما نُفّذ",
"With": "مع",
"Workshop": "الورشة",
"Add price": "أضف سعرًا",
"All orders": "كل الطلبات",
"Assign": "إسناد",
"Choose below": "اختر من الأسفل",
"Confirm cancellation": "تأكيد الإلغاء",
"Decline": "رفض",
"Delete": "حذف",
"Edit": "تعديل",
"Flag": "تعليم",
"Hold": "تعليق",
"Mark read": "تعليم كمقروء",
"Open the order": "افتح الطلب",
"Set state": "تعيين الحالة",
"CANCELLED": "ملغي",
"CONFIRMED": "مؤكد",
"SHIPPED": "تم الشحن",
"DELIVERED": "تم التوصيل",
"PENDING": "بانتظار الدفع",
"PROCESSING": "قيد المعالجة",
"DRAFT": "مسودة",
"PAID": "مدفوع",
"UNPAID": "غير مدفوع",
"REFUNDED": "مُسترد",
"APPROVED": "معتمد",
"REJECTED": "مرفوض",
"OPEN": "مفتوح",
"CLOSED": "مغلق",
"ACTIVE": "نشط",
"INACTIVE": "غير نشط",
"Open": "افتح",
"View": "عرض",
"Total revenue": "إجمالي الإيرادات",
"ADMIN CONTROL CENTER": "مركز الإدارة",
"No source recorded for this number, so it cannot be called measured or estimated.": "لا يوجد مصدر مسجّل لهذا الرقم، فلا يمكن اعتباره مقيسًا أو مقدّرًا.",
"No delivered piece cut from this sheet has feedback yet, so there is nothing to compare.": "لا توجد بعد قطعة مسلّمة قُصّت من هذه الورقة ولها ملاحظات، فلا شيء للمقارنة.",
"Admin control center": "مركز الإدارة",
"Admin Control Center": "مركز الإدارة",
"Test": "تجريبي",
"A document: the image plus the text printed on it. The text is what every value is checked against, so nothing can be invented.": "مستند: الصورة مع النص المطبوع عليها. والنص هو ما تُراجع عليه كل قيمة، فلا يمكن اختراع شيء.",
"A question about a piece, a material or a deadline.": "سؤال عن قطعة، أو خامة، أو موعد.",
"A question, a correction, or something that went wrong.": "سؤال، أو تصحيح، أو شيء لم يسِر كما ينبغي.",
"A run of pieces for a company: a request, a quotation, a sample, then batches.": "دفعة قطع لشركة: طلب، ثم عرض سعر، ثم عيّنة، ثم دفعات.",
"Back to the studio": "رجوع إلى الاستوديو",
"Business requests": "طلبات الأعمال",
"Cart and checkout": "السلة والدفع",
"Choose an image first.": "اختر صورة أولًا.",
"Circular (resale and repair) — the rules exist in the server, but there is no page to open it from yet, so it is not listed as something you can use.": "إعادة التدوير (البيع الثاني والإصلاح) — القواعد موجودة في الخادم، لكن لا توجد صفحة تُفتح منها بعد، فليست مذكورة كشيء يمكنك استخدامه.",
"Circular and quotations — both exist as server routes with no console view, so neither is listed as available.": "إعادة التدوير وعروض الأسعار — كلاهما موجود كمسارات في الخادم بلا شاشة في لوحة الإدارة، فلم يُذكر أي منهما كمتاح.",
"Describe a piece and generate four design images. Standard or High detail.": "صِف قطعة وولّد أربع صور تصميم. بجودة عادية أو عالية.",
"Design image": "صورة تصميم",
"Every entry here opens a page that works signed in.": "كل مدخل هنا يفتح صفحة تعمل بعد تسجيل الدخول.",
"Every number, its source and date, who confirmed it, what is missing and what changed.": "كل رقم، ومصدره وتاريخه، ومن أكّده، وما هو ناقص، وما تغيّر.",
"Everything you": "كل ما",
"Fit Passport": "جواز المقاس",
"Garment analysis": "تحليل القطعة",
"Generate design images, standard or high detail, with the fallback named.": "ولّد صور تصميم، بجودة عادية أو عالية، مع ذكر البديل عند التعذّر.",
"LUMINA": "LUMINA",
"LUMINA | Everything you can use": "LUMINA | كل ما هو متاح لك",
"LUMINA | Garment analysis": "LUMINA | تحليل القطعة",
"Nobody has confirmed these values yet.": "لم يؤكّد أحد هذه القيم بعد.",
"Not read. The reason is above.": "لم يُقرأ. السبب أعلاه.",
"Nothing typed to save.": "لا يوجد ما كُتب ليُحفظ.",
"One page that says what is available to you and where each thing lives. If something is not on this page, it is not open to you yet, and this page says so rather than leaving you to guess.": "صفحة واحدة تقول لك ما هو متاح لك وأين تجد كل شيء. وما ليس في هذه الصفحة ليس مفتوحًا لك بعد، وهذه الصفحة تقول ذلك بدلًا من أن تدعك تخمّن.",
"Overview, orders, products, measurements, materials, suppliers, production, analytics, moderation, gallery, designers, customers, conversations, feedback, money.": "نظرة عامة، والطلبات، والقطع، والمقاسات، والخامات، والمورّدون، والتنفيذ، والتحليلات، والإشراف، ومعرض الأعمال، والمصممون، والعملاء، والمحادثات، والتقييم، والمال.",
"Pieces already made, ready to order as they are.": "قطع جاهزة بالفعل، تُطلب كما هي.",
"Quotations and pricing — the engine answers an estimate, but there is no signed-in page for a designer to ask it yet.": "عروض الأسعار والتسعير — المحرك يعطي تقديرًا، لكن لا توجد صفحة بعد لمصمم مسجّل ليسأله.",
"Read a tech pack or a design image, see what was read and what was refused, and correct it.": "اقرأ ملفًا تقنيًا أو صورة تصميم، واعرف ما قُرئ وما رُفض، وصحّحه.",
"Read a tech pack or design image, with the text-layer guard and the refusal shown.": "اقرأ ملفًا تقنيًا أو صورة تصميم، مع حماية طبقة النص وإظهار ما رُفض.",
"Read this garment": "اقرأ هذه القطعة",
"Read. Check the values below before anything is cut.": "قُرئ. راجع القيم أدناه قبل قص أي شيء.",
"Saved as yours: ": "حُفظ باسمك: ",
"Send a tech pack or a design sheet and this reads the measurements and the construction notes. Every value is checked against the document's own text: anything the document does not say is refused and shown as missing, never filled in. A generated design image has no text to check against, so it is read for what it shows and never for a measurement.": "أرسل ملفًا تقنيًا أو ورقة تصميم، فيقرأ هذا المقاسات وملاحظات التنفيذ. وكل قيمة تُراجع على نص المستند نفسه: وما لا يقوله المستند يُرفض ويُعرض كناقص، ولا يُملأ أبدًا. والصورة المولّدة ليس لها نص تُراجع عليه، فتُقرأ لما تُظهره ولا تُقرأ لأي مقاس.",
"Start from an occasion rather than a garment: a wedding, a work week, a trip.": "ابدأ من مناسبة لا من قطعة: زفاف، أو أسبوع عمل، أو رحلة.",
"Studio design image": "صورة تصميم من الاستوديو",
"Tech pack or design sheet": "ملف تقني أو ورقة تصميم",
"The buyer side of a run: request, quotation, sample, batches, unit codes.": "جانب المشتري في الدفعة: الطلب، وعرض السعر، والعيّنة، والدفعات، وأكواد الوحدات.",
"The console": "لوحة الإدارة",
"The correction was not saved.": "لم يُحفظ التصحيح.",
"The document could not be sent.": "تعذّر إرسال المستند.",
"The image": "الصورة",
"The refusal is the feature: a value nobody can point to on the document is not a value.": "الرفض هو الميزة: القيمة التي لا يستطيع أحد الإشارة إلى مكانها في المستند ليست قيمة.",
"The same passport the customer sees, so both read one page.": "نفس الجواز الذي يراه العميل، فيقرأ الاثنان صفحة واحدة.",
"The sheet a piece is cut from, with a tape, a garment you own, or a photo estimate.": "الورقة التي تُقص منها القطعة، بشريط قياس، أو بقطعة تملكها، أو بتقدير من صورة.",
"The site as a customer sees it.": "الموقع كما يراه العميل.",
"The text printed on it": "النص المطبوع عليها",
"There is no stored reading to correct.": "لا توجد قراءة محفوظة لتصحيحها.",
"These values do not appear on the document, so they are not kept.": "هذه القيم لا تظهر في المستند، فلا تُحفظ.",
"This document was not read.": "لم يُقرأ هذا المستند.",
"What a customer is shown about their own numbers.": "ما يُعرض للعميل عن أرقامه.",
"What is waiting, what is being made, what is due, and your earnings.": "ما هو في الانتظار، وما يُصنع الآن، وما حلّ موعده، وأرباحك.",
"What you are buying, the shipping charge, and the test payment that takes no money.": "ما تشتريه، ورسوم الشحن، والدفعة التجريبية التي لا تأخذ مالًا.",
"Working out what you can use...": "جارٍ تحديد ما يمكنك استخدامه...",
"You must be registered first to read a garment": "يجب أن تكون مسجّلًا أولًا لتقرأ قطعة",
"Your measurements view": "عرض مقاساتك",
"Your orders, favourites, profile and the pieces you have shared.": "طلباتك، ومفضلتك، وملفك، والقطع التي شاركتها.",
"Your space": "مساحتك",
"Your workspace": "مساحة عملك",
"analysis": "تحليل",
"can use": "هو متاح لك",
"A generated design has no printed text to check against, so it is read for the garment, the colour and the details it shows. No measurement is accepted from it.": "التصميم المولّد ليس له نص مطبوع تُراجع عليه، فيُقرأ للقطعة واللون والتفاصيل التي يُظهرها. ولا يُقبل منه أي مقاس.",
"Signed in as customer": "مسجّل الدخول كعميل",
"Not open yet": "غير مفتوح بعد",
"Paste the measurements and notes as they are printed on the sheet": "الصق المقاسات والملاحظات كما هي مطبوعة على الورقة",
"Reading a tech pack or a design sheet": "قراءة ملف تقني أو ورقة تصميم",
"A designer can send a tech pack, a design sheet or a photo of one so that the measurements and the construction notes on it can be read. When that happens:": "يمكن للمصمم أن يرسل ملفًا تقنيًا أو ورقة تصميم أو صورة لأحدهما، لتُقرأ منها المقاسات وملاحظات التنفيذ. وحين يحدث ذلك:",
"The page image goes from our server to Cloudflare Workers AI, which reads it. Cloudflare keeps nothing from that request and does not train any model on it.": "تنتقل صورة الصفحة من خادمنا إلى Cloudflare Workers AI ليقرأها. ولا تحتفظ Cloudflare بشيء من ذلك الطلب، ولا تدرّب أي نموذج عليه.",
"The text printed on the document stays on our server. It is not sent anywhere, and it is used only to check the reading against the document itself: a value the document does not contain is refused rather than kept.": "النص المطبوع في المستند يبقى على خادمنا. لا يُرسل إلى أي جهة، ويُستخدم فقط لمطابقة القراءة على المستند نفسه: وأي قيمة لا يحتويها المستند تُرفض ولا تُحفظ.",
"We do not store the image, and we do not store the document's text.": "لا نحتفظ بالصورة، ولا نحتفظ بنص المستند.",
"What we do record is that a reading happened: the account it belongs to, the file name it was given, which model read it, whether it was accepted or refused and why, the values that were read and the ones that were refused, and when. That record is what lets a designer correct a reading and what lets us answer a question about one afterwards.": "الذي نسجّله هو أن قراءة حدثت: الحساب الذي تتبعه، واسم الملف الذي أُعطي، والنموذج الذي قرأه، وهل قُبلت القراءة أو رُفضت ولماذا، والقيم التي قُرئت والتي رُفضت، ومتى. هذا السجل هو ما يتيح للمصمم تصحيح قراءة، ويتيح لنا الإجابة عن سؤال حولها لاحقًا.",
"Reading is off at the moment. Nothing is sent to Cloudflare until it is switched on deliberately, and this page will say so when it is.": "القراءة متوقفة في الوقت الحالي. لا يُرسل شيء إلى Cloudflare حتى تُشغَّل بقرار صريح، وستقول هذه الصفحة ذلك حين تُشغَّل.",
"Everything you can use": "كل ما هو متاح لك",
"Storefront": "واجهة المتجر",
"Every number we hold, where it came from, who confirmed it, what is still missing, and what the pieces we made said when you wore them. There is no score here: a number is either measured or it is not, and this page says which.": "كل رقم نحتفظ به، ومصدره، ومن أكّده، وما هو ناقص بعد، وما قالته القطع التي صنعناها حين لبستها. لا توجد درجة هنا: الرقم إما مقيس أو ليس مقيسًا، وهذه الصفحة تقول أيّهما.",
"Measured and entered by the customer": "قيس وأُدخل من العميل",
"Estimated from photos. Not measured.": "مقدّر من صور. غير مقيس.",
"Entered by the customer, checked against a photo estimate": "أدخله العميل، ورُوجع على تقدير من صورة",
"Taken from a garment the customer already owns": "مأخوذ من قطعة يملكها العميل",
"Re-measured by the customer when asked": "أعاد العميل القياس حين طُلب منه",
"Corrected by the studio": "صحّحه الاستوديو",
"Source not recorded": "المصدر غير مسجّل",
"No source recorded": "لا يوجد مصدر مسجّل",
"not recorded": "غير مسجّل",
"nothing to confirm": "لا شيء للتأكيد",
"Reviewed and cleared": "رُوجعت واعتُمدت",
"Flagged for a check": "معلّمة للمراجعة",
"Held before cutting": "موقوفة قبل القص",
"Re-measure asked for": "طُلبت إعادة قياس",
"Every measurement this garment needs is recorded. A designer still confirms them before cutting.": "كل مقاس تحتاجه هذه القطعة مسجّل. ويؤكّدها المصمم قبل القص.",
"No number recorded for this measurement, so nothing is cut from it.": "لا يوجد رقم مسجّل لهذا المقاس، فلا يُقص منه شيء.",
"T-SHIRT": "تي شيرت",
"T-Shirt": "تي شيرت",
"T-Shirt (Emoji)": "تي شيرت (إيموجي)",
"T-SHIRT (EMOJI)": "تي شيرت (إيموجي)",
"T-shirt": "تي شيرت",
"tshirt": "تي شيرت",
"Dress": "فستان",
"DRESS": "فستان",
"dress": "فستان",
"Measurement": "المقاس",
"Value": "القيمة",
"Source": "المصدر",
"What changed": "ما تغيّر",
"One version only, so there is nothing to compare yet.": "نسخة واحدة فقط، فلا شيء للمقارنة بعد.",
"After a delivered piece": "بعد تسليم قطعة",
"Each number carries its own source. Where a number has no source recorded, this page says so rather than calling it measured.": "كل رقم يحمل مصدره. وحين لا يكون لرقم مصدر مسجّل، تقول هذه الصفحة ذلك بدلًا من اعتباره مقيسًا."
};

// The admin console renders most of its frame after load, so its dialogs, buttons,
// table headers, empty states and toasts reach the page later than the dictionary
// pass that ran on the document. These are the frame strings that were still English
// in an Arabic console. The pass at the bottom of this file translates them as they
// appear, which is why they live here and not in admin.js.
Object.assign(DICT, {
    "25 kg roll": "لفة 25 كجم",
    "95% cotton, 5% elastane": "قطن 95%، إيلاستين 5%",
    "A batch is refused until the company has approved the sample. That is the rule the product promises, not a preference.": "تُرفض الدفعة حتى تعتمد الشركة العيّنة. هذه هي القاعدة التي وعد بها المنتج، وليست تفضيلاً.",
    "A batch needs a number of units": "الدفعة تحتاج عدد قطع",
    "A material is either priced with the day it was seen, or marked quote only. It is never both.": "الخامة إمّا بسعر ويوم رُئي فيه، وإمّا «عرض سعر فقط». لا تكون الاثنين معًا.",
    "A page, a call, a quote": "صفحة، أو مكالمة، أو عرض سعر",
    "A quotation needs a total above zero": "عرض السعر يحتاج إجماليًا أكبر من صفر",
    "A simulated test payment is stored so the checkout can be walked end to end. It is reported on its own line and excluded from every revenue figure on this page.": "يُخزَّن دفع تجريبي محاكى حتى يمكن تجربة الدفع من أوله إلى آخره. يُعرض في سطر مستقل، ويُستبعد من كل رقم إيراد في هذه الصفحة.",
    "Agreement": "الاتفاق",
    "All roles": "كل الأدوار",
    "All types": "كل الأنواع",
    "Any stock": "أي مخزون",
    "Anything the customer and the designer should know": "أي شيء يجب أن يعرفه العميل والمصمم",
    "Anything worth remembering about this payment": "أي شيء يستحق التذكّر عن هذا الدفع",
    "Approve": "اعتماد",
    "Ask for a re-measure of these": "اطلب إعادة قياس هذه",
    "Assign a workshop": "إسناد ورشة",
    "Available": "متاح",
    "Batch recorded": "سُجّلت الدفعة",
    "Being made by ": "قيد التنفيذ عند ",
    "Bio": "نبذة",
    "Black, White, Sand": "أسود، أبيض، رملي",
    "Booked is what was ordered; collected is what has a payment recorded against it. They are different numbers, and neither is profit.": "المحجوز هو ما طُلب، والمحصّل هو ما سُجّل له دفع. رقمان مختلفان، وليس أيٌّ منهما ربحًا.",
    "Bulk requests": "طلبات الجملة",
    "Business": "الأعمال",
    "Cancel": "إلغاء",
    "Cancel group": "إلغاء المجموعة",
    "Cancel the group": "إلغاء المجموعة",
    "Cancel this group": "إلغاء هذه المجموعة",
    "Cancellation requested": "طُلب الإلغاء",
    "Cancellations": "الإلغاءات",
    "Cancelled at ": "أُلغي في ",
    "Care notes": "ملاحظات العناية",
    "Catalogue link": "رابط الكتالوج",
    "Charged minus the cost lines the order carried. Only pieces with a real estimate are counted; a quote-only estimate is skipped and counted as skipped.": "المحصّل ناقص بنود التكلفة التي حملها الطلب. تُحتسب القطع التي لها تقدير حقيقي فقط، ويُستبعد تقدير «عرض سعر فقط» ويُعدّ مستبعدًا.",
    "Colours ": "الألوان ",
    "Company": "الشركة",
    "Composition": "التركيب",
    "Confirming records that you attached an unverified workshop, with your name and the time.": "التأكيد يسجّل أنك أسندت ورشة غير موثّقة، باسمك والوقت.",
    "Contact name": "اسم جهة الاتصال",
    "Conversation": "المحادثة",
    "Correct": "تصحيح",
    "Correct ": "تصحيح ",
    "Correction recorded": "سُجّل التصحيح",
    "Cotton lycra single": "قطن ليكرا سنجل",
    "Could not read the quality record for this piece.": "تعذّرت قراءة سجل الجودة لهذه القطعة.",
    "Could not read the suggestions for this piece, so none are shown.": "تعذّرت قراءة الاقتراحات لهذه القطعة، لذلك لا تظهر أي اقتراحات.",
    "Counting the rows…": "جارٍ عدّ السجلات…",
    "Counting…": "جارٍ العدّ…",
    "Counts only: on-time and quality per designer need the delivered pieces above to reach five before they mean anything.": "أعداد فقط: الالتزام بالموعد والجودة لكل مصمم لا يعنيان شيئًا قبل أن تبلغ القطع المسلّمة أعلاه خمسًا.",
    "Customer changed their mind, fabric unavailable, duplicate order…": "العميل غيّر رأيه، الخامة غير متاحة، طلب مكرر…",
    "Date the price was seen": "تاريخ رؤية السعر",
    "Deadline": "الموعد النهائي",
    "Each group with its organiser, how far its members have got, its quotation, and the numbers LUMINA cuts from.": "كل مجموعة مع منظّمها، ومدى تقدّم أعضائها، وعرض سعرها، والأرقام التي تُحسب منها LUMINA.",
    "Each number, and where it came from": "كل رقم، ومن أين جاء",
    "Each of these is a figure a dashboard usually shows. None of them has rows behind it here, so none of them is on the page.": "كل واحد من هذه رقم تعرضه لوحة التحكم عادة. لا سجلات خلف أي منها هنا، لذلك لا يظهر أي منها في الصفحة.",
    "Edit listing #": "تعديل القطعة #",
    "Edit the name and description": "عدّل الاسم والوصف",
    "Every line comes from a row. A line with no row behind it is listed as missing, not as pending.": "كل سطر يأتي من سجل. والسطر الذي لا سجل خلفه يُعرض ناقصًا، لا معلّقًا.",
    "Every number this garment needs is present, in range, and possible next to the others.": "كل رقم تحتاجه هذه القطعة موجود، وفي مداه، وممكن مع الأرقام الأخرى.",
    "Every request a company has placed, with the state it is actually in. A quotation is issued here, not by hand in the database.": "كل طلب قدّمته شركة، وحالته الحقيقية. عرض السعر يُصدر من هنا، لا يدويًا في قاعدة البيانات.",
    "Fabric name": "اسم الخامة",
    "Group": "المجموعة",
    "Group cancelled": "أُلغيت المجموعة",
    "How these numbers are built": "كيف تُبنى هذه الأرقام",
    "Identity verification stays unavailable and is not part of this.": "التحقق من الهوية يبقى غير متاح وليس جزءًا من هذا.",
    "Issue a quotation · ": "إصدار عرض سعر · ",
    "Issue it": "أصدره",
    "Issue quotation": "إصدار عرض السعر",
    "Issue the group quotation": "إصدار عرض سعر المجموعة",
    "Leave empty if nobody has said": "اتركه فارغًا إن لم يقل أحد",
    "Listed": "معروضة",
    "Listing ": "القطعة ",
    "Listing name": "اسم القطعة",
    "Loading": "جارٍ التحميل",
    "Loading conversations…": "جارٍ تحميل المحادثات…",
    "Loading pieces…": "جارٍ تحميل القطع…",
    "Loading the library…": "جارٍ تحميل المكتبة…",
    "Loading the passport…": "جارٍ تحميل بطاقة القطعة…",
    "Loading the split…": "جارٍ تحميل التوزيع…",
    "Low stock": "مخزون منخفض",
    "Machine wash 30, iron inside out": "غسيل آلي 30، كي على الوجه الداخلي",
    "Manual payment": "دفع يدوي",
    "Margin against the estimate": "الهامش مقابل التقدير",
    "Marked as test": "معلَّم كتجربة",
    "Measured from stage records: pieces assigned, delivered, on time against the listing lead time, and defect cases.": "مقيس من سجلات المراحل: القطع المسندة، والمسلّمة، والملتزمة بموعد القطعة، وحالات العيب.",
    "Members": "الأعضاء",
    "Minimum order": "أقل كمية للطلب",
    "Missing or impossible": "ناقص أو مستحيل",
    "Name": "الاسم",
    "New status": "الحالة الجديدة",
    "No agreement recorded on this order.": "لا اتفاق مسجّل على هذا الطلب.",
    "No cancellation reason has been recorded.": "لم يُسجَّل سبب للإلغاء.",
    "No materials yet. Add the first fabric and it becomes available to designers.": "لا خامات بعد. أضف أول قماش ليصبح متاحًا للمصممين.",
    "No messages yet.": "لا رسائل بعد.",
    "No numbers on this sheet.": "لا أرقام في هذه الورقة.",
    "No paid orders in this period": "لا طلبات مدفوعة في هذه الفترة",
    "No pieces attached.": "لا قطع مرفقة.",
    "No sheets waiting. A sheet appears here as soon as a customer submits one.": "لا أوراق بالانتظار. تظهر الورقة هنا بمجرد أن يرسلها العميل.",
    "No stage changes yet.": "لا تغييرات في المرحلة بعد.",
    "No workshop assigned yet.": "لم تُسند ورشة بعد.",
    "No workshops on record": "لا ورش مسجّلة",
    "Not set": "غير محدد",
    "Note": "ملاحظة",
    "Note ": "ملاحظة ",
    "Notes": "ملاحظات",
    "Nothing changes. The record says LUMINA checked these numbers, and the member can see who did and when.": "لا شيء يتغير. السجل يقول إن LUMINA راجعت هذه الأرقام، ويمكن للعضو أن يرى من راجعها ومتى.",
    "Nothing is flagged: every open piece has a material, a promised date that has not passed, and an approved specification.": "لا شيء مُعلَّم: كل قطعة مفتوحة لها خامة، وموعد موعود لم يمرّ، ومواصفة معتمدة.",
    "Numbers verified": "الأرقام مُتحقَّق منها",
    "Occasion groups": "مجموعات المناسبات",
    "Occasions": "المناسبات",
    "Only a paid order counts as revenue. Moving an order to Cancelled puts its pieces back on sale.": "الطلب المدفوع وحده يُحتسب إيرادًا. نقل الطلب إلى «ملغى» يعيد قطعه إلى البيع.",
    "Organiser": "المنظّم",
    "Other": "أخرى",
    "Out of stock": "نفد المخزون",
    "Paid orders only": "الطلبات المدفوعة فقط",
    "Paid sales": "المبيعات المدفوعة",
    "Payments": "المدفوعات",
    "Pieces a month": "قطع شهريًا",
    "Pieces by designer": "القطع حسب المصمم",
    "Pieces, delivery against the promise, ratings and the value of the pieces sold. On-time and ratings are stated as counts first.": "القطع، والتسليم مقابل الموعد الموعود، والتقييمات، وقيمة القطع المبيعة. يُذكر الالتزام بالموعد والتقييمات كأعداد أولًا.",
    "Price is for": "السعر مقابل",
    "Price seen": "السعر المرئي",
    "Production watch": "متابعة التنفيذ",
    "Production workshop": "ورشة التنفيذ",
    "Put back on the storefront": "أعِدها إلى المتجر",
    "Quality record": "سجل الجودة",
    "Quotation issued": "أُصدر عرض السعر",
    "Quotation sent": "أُرسل عرض السعر",
    "Quote only, no published price": "عرض سعر فقط، دون سعر منشور",
    "Ranked on what is recorded: garment match, area, verification, and completed pieces where any exist. Nothing is assigned from here.": "الترتيب على ما هو مسجّل: مطابقة القطعة، والمنطقة، والتوثيق، والقطع المنجزة إن وُجدت. لا يُسند شيء من هنا.",
    "Re-measure": "إعادة قياس",
    "Re-review in (days) ": "إعادة المراجعة بعد (أيام) ",
    "Reading the bulk requests…": "جارٍ قراءة طلبات الجملة…",
    "Reading the groups…": "جارٍ قراءة المجموعات…",
    "Reading the suppliers…": "جارٍ قراءة المورّدين…",
    "Reading the versions…": "جارٍ قراءة الإصدارات…",
    "Reading the workshops…": "جارٍ قراءة الورش…",
    "Real and test": "حقيقي وتجريبي",
    "Record a delivery batch": "تسجيل دفعة تسليم",
    "Record it": "سجّله",
    "Record payment · ": "تسجيل دفع · ",
    "Record the batch": "سجّل الدفعة",
    "Record the check": "سجّل الفحص",
    "Record the sample as sent": "سجّل إرسال العيّنة",
    "Refunds are read from the ledger. The store records a refund entry when an order is cancelled; it is not netted off the revenue total here.": "المبالغ المستردة تُقرأ من السجل. يسجّل المتجر قيد استرداد عند إلغاء الطلب، ولا يُخصم من إجمالي الإيراد هنا.",
    "Reject": "رفض",
    "Reply": "رد",
    "Request": "الطلب",
    "Revenue counts an order only once it is ": "لا يُحتسب الطلب إيرادًا إلا بعد أن يكون ",
    "Reviewed the portfolio on this date. What you saw, and what would change the answer.": "راجعت أعماله في هذا التاريخ. ما رأيته، وما قد يغيّر الجواب.",
    "Reviews": "التقييمات",
    "Sample": "العيّنة",
    "Sample recorded": "سُجّلت العيّنة",
    "Sample sent": "أُرسلت العيّنة",
    "Save": "حفظ",
    "Save the correction": "احفظ التصحيح",
    "Saved “": "حُفظ «",
    "Seeded from the names already in the fabric library. Contact, catalogue and terms are added as they are learned.": "مبدئيًا من الأسماء الموجودة في مكتبة الأقمشة. تُضاف جهة الاتصال والكتالوج والشروط كلما عُرفت.",
    "Seen on": "رُئي في",
    "Set stage": "تحديد المرحلة",
    "Set the stage": "حدّد المرحلة",
    "Shirt": "قميص",
    "Sourcing": "التوريد",
    "Spoke to X on this date. Minimum is N pieces, sample costs Y, N working days.": "تحدّثت مع X في هذا التاريخ. الحد الأدنى N قطعة، والعيّنة تكلفتها Y، وN يوم عمل.",
    "Spoke to X on this date. They take N pieces a month, N working days.": "تحدّثت مع X في هذا التاريخ. يستوعبون N قطعة شهريًا، وN يوم عمل.",
    "Stage": "المرحلة",
    "Stage history": "سجل المراحل",
    "Stage set": "حُدّدت المرحلة",
    "Suggested workshops": "ورش مقترحة",
    "Suits these garments": "يناسب هذه القطع",
    "Supplier quote, 13 Dec 2026": "عرض مورّد، 13 ديسمبر 2026",
    "Suppliers on record": "مورّدون مسجّلون",
    "Take off the storefront": "اسحبها من المتجر",
    "Texly": "تكسلي",
    "That group is not in the list any more": "هذه المجموعة لم تعد في القائمة",
    "The chart fills in as orders are confirmed and paid.": "يمتلئ المخطط كلما تأكدت الطلبات ودُفعت.",
    "The company accepts it from their own page. Nothing is charged here.": "الشركة تعتمده من صفحتها. لا يُحصَّل أي مبلغ هنا.",
    "The company approves or asks for changes from their own page. This records that the sample went out; it does not decide for them.": "الشركة تعتمد أو تطلب تعديلات من صفحتها. هذا يسجّل أن العيّنة أُرسلت، ولا يقرّر بدلاً عنها.",
    "The figures below are what could be read. Nothing was filled in to cover the gap.": "الأرقام أدناه هي ما أمكن قراءته. لم يُملأ شيء لتغطية النقص.",
    "The group stays on record with its members and numbers, marked cancelled. It is not deleted, and nothing is charged here.": "تبقى المجموعة في السجل بأعضائها وأرقامها، معلَّمة كملغاة. لا تُحذف، ولا يُحصَّل أي مبلغ هنا.",
    "The listing disappears from the storefront. The designer keeps it in their portal, and you can publish it again from here.": "تختفي القطعة من المتجر. تبقى عند المصمم في بوابته، ويمكنك نشرها مجددًا من هنا.",
    "The numbers before and after are kept with your name and the time, and the member can read that record. A correction without a reason is refused.": "تُحفظ الأرقام قبل وبعد باسمك والوقت، ويمكن للعضو قراءة ذلك السجل. والتصحيح دون سبب يُرفض.",
    "The numbers over time": "الأرقام عبر الزمن",
    "The production watch could not be read, so nothing is listed here. That is not the same as nothing being wrong.": "تعذّرت قراءة متابعة التنفيذ، لذلك لا شيء معروض هنا. وهذا ليس مثل ألا يكون هناك خلل.",
    "The review is removed from the product page for good.": "يُزال التقييم من صفحة المنتج نهائيًا.",
    "The stage the order had reached is recorded with it. The order stays in the record as cancelled.": "تُسجَّل معه المرحلة التي وصل إليها الطلب. ويبقى الطلب في السجل ملغى.",
    "The whole thread and its messages are removed for everyone in it.": "تُزال المحادثة بكاملها ورسائلها عن كل من فيها.",
    "Their past orders stay in the record. Administrator accounts cannot be deleted here.": "تبقى طلباتهم السابقة في السجل. ولا يمكن حذف حسابات المسؤولين من هنا.",
    "Their statement": "كشفهم",
    "These parts of the picture could not be read": "تعذّرت قراءة هذه الأجزاء من الصورة",
    "This cannot be undone.": "لا يمكن التراجع عن هذا.",
    "This is the operator's record of the work. It does not change what the members see about their own numbers.": "هذا سجل المشغّل للعمل. لا يغيّر ما يراه الأعضاء عن أرقامهم.",
    "This only flips the verified flag. It does not reset the password and does not sign anyone in. Use it when the verification email never arrived.": "هذا يقلب علامة التوثيق فقط. لا يعيد تعيين كلمة المرور ولا يسجّل دخول أحد. استخدمه عندما لا تصل رسالة التحقق.",
    "This records money taken outside a gateway. The order is marked paid, counts as revenue, and stays separate from test payments.": "يسجّل هذا مبلغًا حُصّل خارج بوابة دفع. يُعلَّم الطلب مدفوعًا، ويُحتسب إيرادًا، ويبقى منفصلاً عن المدفوعات التجريبية.",
    "Three tables count here: fit cases, fabric changes and the circular route. A cost is counted only where somebody wrote one.": "ثلاثة جداول تُحتسب هنا: حالات المقاس، وتغييرات القماش، والمسار الدائري. ولا تُحتسب تكلفة إلا حيث كتبها أحد.",
    "Total for the group, in EGP": "إجمالي المجموعة، بالجنيه المصري",
    "Total for the request, in EGP": "إجمالي الطلب، بالجنيه المصري",
    "Transfer reference, receipt number": "مرجع التحويل، رقم الإيصال",
    "Trousers": "بنطال",
    "Turnaround in days": "مدة التنفيذ بالأيام",
    "Unit": "الوحدة",
    "Unit price, in EGP": "سعر الوحدة، بالجنيه المصري",
    "Units in this batch": "القطع في هذه الدفعة",
    "Unusual changes": "تغييرات غير معتادة",
    "Unverified means nobody has called them yet. The note is what the call taught you.": "غير الموثّق يعني أن أحدًا لم يتصل بهم بعد. والملاحظة هي ما علّمته إياك المكالمة.",
    "Up to 120 characters. This is the title customers see on the storefront.": "حتى 120 حرفًا. هذا العنوان الذي يراه العملاء في المتجر.",
    "Verify ": "توثيق ",
    "Verify numbers": "توثيق الأرقام",
    "Waiting for the customer": "بانتظار العميل",
    "Weight in gsm": "الوزن بالجرام للمتر المربع",
    "What did the call tell you? ": "ماذا قالت لك المكالمة؟ ",
    "What had to be fixed": "ما الذي وجب إصلاحه",
    "What happened": "ما الذي حدث",
    "What it covers": "ما الذي يغطيه",
    "What the delivered pieces said": "ما قالته القطع المسلّمة",
    "What the piece is, in the words a customer uses. At least 20 characters, up to 2000.": "ما هي القطعة، بكلمات يستخدمها العميل. 20 حرفًا على الأقل، وحتى 2000.",
    "What this page cannot tell you": "ما لا تستطيع هذه الصفحة إخبارك به",
    "What this screen cannot tell you yet": "ما لا تستطيع هذه الشاشة إخبارك به بعد",
    "What was sent": "ما الذي أُرسل",
    "Where did the number come from? ": "من أين جاء الرقم؟ ",
    "Where from": "من أين",
    "Where it was seen": "أين رُئي",
    "Where the group actually is": "أين وصلت المجموعة فعلاً",
    "Who asked for it? ": "من طلبه؟ ",
    "Why": "السبب",
    "Why is it being cancelled? ": "لماذا يُلغى؟ ",
    "Why orders were cancelled": "لماذا أُلغيت الطلبات",
    "Why the numbers change ": "لماذا تتغير الأرقام ",
    "Workshop or atelier name": "اسم الورشة أو الأتيليه",
    "Workshop · ": "الورشة · ",
    "Workshops": "الورش",
    "Workshops and factories": "الورش والمصانع",
    "Write as LUMINA": "اكتب باسم LUMINA",
    "applies when you verify": "يُطبَّق عند التوثيق",
    "comma separated": "مفصولة بفواصل",
    "courier, day, anything worth keeping": "شركة الشحن، اليوم، أي شيء يستحق الحفظ",
    "customer@email.com": "customer@email.com",
    "how you checked them": "كيف تحققت منهم",
    "is removed from the database, along with its reviews and cart entries.": "يُحذف من قاعدة البيانات، مع تقييماته ومدخلاته في السلة.",
    "leave empty if you are the one asking": "اتركه فارغًا إن كنت أنت السائل",
    "left empty it is the total divided by the units": "إن تُرك فارغًا فهو الإجمالي مقسومًا على القطع",
    "no number published": "لا رقم منشور",
    "no numbers yet": "لا أرقام بعد",
    "no rating": "لا تقييم",
    "none recorded": "لا شيء مسجّل",
    "not issued": "لم يُصدر",
    "not sent": "لم يُرسل",
    "per kg": "للكيلوجرام",
    "per metre": "للمتر",
    "per piece": "للقطعة",
    "required unless you are clearing the state": "مطلوب إلا إذا كنت تُفرغ الحالة",
    "required when you enter one": "مطلوب عند إدخال واحد",
    "required, kept on the record": "مطلوب، ويُحفظ في السجل",
    "the designer reads this; a rejection needs a reason": "المصمم يقرأ هذا، والرفض يحتاج سببًا",
    "the piece, the fabric, anything the company should look at": "القطعة، القماش، أي شيء يجب أن تنظر فيه الشركة",
    "what happened": "ما الذي حدث",
    "what was wrong and how it was settled": "ما كان الخطأ وكيف حُلّ",
    "will be marked ": "سيُعلَّم ",
    "will be marked cancelled, and its pieces go back on sale.": "سيُعلَّم ملغى، وتعود قطعه إلى البيع.",
    "will be removed from the library, so designers can no longer pick it. Any order that already agreed on it keeps the name on its record.": "سيُزال من المكتبة، فلن يستطيع المصممون اختياره بعد ذلك. وأي طلب اتُّفق عليه مسبقًا يبقى اسمه في سجله."
});

    var COOKIE = 'lang';
    var SKIP_TAGS = { SCRIPT: 1, STYLE: 1, NOSCRIPT: 1, TEXTAREA: 1, CODE: 1, PRE: 1, SVG: 1 };
    var ATTRS = ['placeholder', 'title', 'aria-label', 'alt'];

    function readCookie(name) {
        var parts = document.cookie ? document.cookie.split(';') : [];
        for (var i = 0; i < parts.length; i++) {
            var part = parts[i].replace(/^\s+/, '');
            if (part.indexOf(name + '=') === 0) return decodeURIComponent(part.slice(name.length + 1));
        }
        return null;
    }

    function writeCookie(name, value) {
        document.cookie = name + '=' + encodeURIComponent(value) + '; path=/; max-age=' + (60 * 60 * 24 * 365) + '; SameSite=Lax';
    }

    function norm(text) {
        return String(text || '').replace(/\s+/g, ' ').trim();
    }

    // A link can carry the choice: ?lang=ar opens the page in Arabic and remembers
    // it, which is how an Arabic page gets shared without the other person hunting
    // for the switch.
    var fromLink = null;
    try {
        var match = /[?&]lang=(ar|en)(?:&|$)/.exec(window.location.search);
        if (match) fromLink = match[1];
    } catch (err) { fromLink = null; }
    if (fromLink) writeCookie(COOKIE, fromLink);

    var lang = (fromLink || readCookie(COOKIE)) === 'ar' ? 'ar' : 'en';
    var originals = new WeakMap();      // text node -> its English
    var attrOriginals = new WeakMap();  // element -> { attr: English }
    var titleOriginal = null;
    var observer = null;
    var button = null;

    // The Arabic face and the right-to-left rules. Injected here rather than added
    // to each stylesheet because three pages load neither style.css nor Tailwind,
    // and the font is only fetched when Arabic is actually chosen.
    function injectStyles() {
        if (document.getElementById('lumina-rtl-css')) return;
        var font = document.createElement('link');
        font.rel = 'stylesheet';
        font.href = 'https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@300;400;500;600;700&display=swap';
        font.setAttribute('data-lumina-ar-font', '1');
        document.head.appendChild(font);

        var style = document.createElement('style');
        style.id = 'lumina-rtl-css';
        style.textContent = [
            'html[dir="rtl"] body{direction:rtl;}',
            'html[dir="rtl"] body,html[dir="rtl"] body *:not(code):not(pre):not(kbd):not(samp){font-family:"IBM Plex Sans Arabic","Plus Jakarta Sans",sans-serif !important;}',
            // Arabic letters join; any letter-spacing tears them apart.
            'html[dir="rtl"] [class*="tracking-"]{letter-spacing:0 !important;}',
            'html[dir="rtl"] .text-left{text-align:right !important;}',
            'html[dir="rtl"] .text-right{text-align:left !important;}',
            'html[dir="rtl"] ul.list-disc,html[dir="rtl"] ol.list-decimal{padding-left:0 !important;padding-right:1.35rem !important;}',
            'html[dir="rtl"] .luxury-title,html[dir="rtl"] h1,html[dir="rtl"] h2{line-height:1.2 !important;}',
            'html[dir="rtl"] input,html[dir="rtl"] textarea,html[dir="rtl"] select{text-align:right;}',
            // The ticker under the header is set for tiny wide-tracked capitals; Arabic
            // at that size is unreadable and its taller letters are clipped by the strip.
            'html[dir="rtl"] .animate-marquee > div > span{font-size:11px !important;line-height:1.7 !important;}',
            'html[dir="rtl"] .animate-marquee > div > span > span{font-size:inherit !important;}',
            'html[dir="rtl"] input[type="email"],html[dir="rtl"] input[type="url"]{direction:ltr;text-align:right;}',
            // An ellipsis in the middle of an Arabic word reads as a misspelling: the cart
            // cut "فستان" down to "فسان". Arabic wraps instead of clipping.
            'html[dir="rtl"] .truncate{overflow:visible !important;text-overflow:clip !important;white-space:normal !important;}',
            // At 8-10px in the ExtraBold weight, the teeth of ت and ب disappear and a correct
            // word reads as a misspelling: "فستان" looked like "فسان". The name of a piece is
            // the one line in the cart that has to be legible at a glance.
            'html[dir="rtl"] #cart-items-list h4{font-size:14px !important;line-height:1.5 !important;font-weight:700 !important;}'
        ].join('\n');
        document.head.appendChild(style);
    }

    function applyDirection() {
        var root = document.documentElement;
        if (lang === 'ar') injectStyles();
        root.setAttribute('lang', lang);
        root.setAttribute('dir', lang === 'ar' ? 'rtl' : 'ltr');
        if (document.body) {
            document.body.classList.toggle('rtl', lang === 'ar');
            document.body.classList.toggle('ltr', lang === 'en');
        }
    }

    function skippable(node) {
        var el = node.parentNode;
        if (!el || el.nodeType !== 1) return true;
        if (SKIP_TAGS[el.tagName]) return true;
        if (el.closest && el.closest('[data-no-i18n]')) return true;
        if (el.closest && el.closest('[data-i18n-phrase]')) return true;
        return false;
    }

    function translateTextNode(node) {
        if (!node.nodeValue || !node.nodeValue.trim()) return;
        if (skippable(node)) return;
        var key = norm(node.nodeValue);
        var arabic = DICT[key];
        if (!arabic) return;
        if (!originals.has(node)) originals.set(node, node.nodeValue);
        var raw = originals.get(node);
        var lead = (raw.match(/^\s*/) || [''])[0];
        var trail = (raw.match(/\s*$/) || [''])[0];
        var next = lead + arabic + trail;
        if (node.nodeValue !== next) node.nodeValue = next;
    }

    function restoreTextNode(node) {
        if (originals.has(node)) {
            node.nodeValue = originals.get(node);
            originals.delete(node);
        }
    }

    function translateAttributes(el) {
        if (!el || el.nodeType !== 1) return;
        if (el.closest && el.closest('[data-no-i18n]')) return;
        var stored = attrOriginals.get(el) || null;
        var attrs = ATTRS.slice();
        if (el.tagName === 'INPUT' && /^(submit|button)$/i.test(el.type || '')) attrs.push('value');
        for (var i = 0; i < attrs.length; i++) {
            var name = attrs[i];
            var value = el.getAttribute(name);
            if (!value) continue;
            var arabic = DICT[norm(value)];
            if (!arabic) continue;
            if (!stored) { stored = {}; attrOriginals.set(el, stored); }
            if (!(name in stored)) stored[name] = value;
            el.setAttribute(name, arabic);
        }
    }

    function restoreAttributes(el) {
        var stored = attrOriginals.get(el);
        if (!stored) return;
        for (var name in stored) {
            if (Object.prototype.hasOwnProperty.call(stored, name)) el.setAttribute(name, stored[name]);
        }
        attrOriginals.delete(el);
    }

    function walk(root) {
        if (!root) return;
        if (root.nodeType === 3) { translateTextNode(root); return; }
        if (root.nodeType !== 1 && root.nodeType !== 9 && root.nodeType !== 11) return;
        if (root.nodeType === 1) translateAttributes(root);
        var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, null, false);
        var node = walker.nextNode();
        while (node) {
            if (node.nodeType === 3) translateTextNode(node);
            else translateAttributes(node);
            node = walker.nextNode();
        }
    }

    function restoreAll() {
        if (!document.body) return;
        restorePhrases();
        var walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, null, false);
        var node = walker.nextNode();
        while (node) {
            if (node.nodeType === 3) restoreTextNode(node);
            else restoreAttributes(node);
            node = walker.nextNode();
        }
        if (titleOriginal !== null) {
            document.title = titleOriginal;
            titleOriginal = null;
        }
    }

    // The description and the social tags are what a shared link shows, so they are
    // part of reading Arabic rather than an afterthought.
    var PAGE_DESCRIPTIONS = {
        'index.html': 'ملابس على المقاس من LUMINA. اختر قطعة أو ائت بفكرتك، وخذ ستة أرقام، وتصنعها ورشة معتمدة على مقاسك. وLUMINA تحدد السعر وتوصلها.',
        'product-detail.html': 'تفاصيل القطعة، ومقاساتها، ومصممها، وكيف تُصنع، وكيف تطلبها على مقاسك.',
        'gallery.html': 'قطع صُنعت في LUMINA وسُلِّمت، ووافق عملاؤها على عرضها، مع ذكر مصمم كل قطعة.',
        'how-it-works.html': 'كيف تعمل LUMINA: تختار قطعة أو تأتي بفكرة، وتأخذ مقاساتك، ويصنعها مصمم وورشة، ثم تُسلَّم.',
        'measure.html': 'ستة أرقام في نحو خمس دقائق، تُراجع قبل قص أي شيء.',
        'ai-studio.html': 'صمّم قطعة بالذكاء الاصطناعي من وصف تكتبه ثم اطلبها. وLUMINA تعيّن المصمم والورشة، وتحدد السعر، وتوصل القطعة.',
        'login.html': 'سجّل الدخول إلى حسابك في LUMINA.',
        'signup.html': 'أنشئ حسابك في LUMINA.',
        'privacy.html': 'ما تحتفظ به LUMINA عنك، ولماذا، ومن غيرك يراها، ومدة الاحتفاظ بها، وكيف تطلب حذفها.',
        'terms.html': 'شروط استخدام LUMINA: الحساب، والقطع، والطلبات والدفع، والاستوديو، وما يحدث عند الخطأ.',
        'returns.html': 'الإرجاع والمقاسات: ما يمكن إرجاعه، وما لا يمكن، وكيف يبدأ الإرجاع اليوم.',
        'logistics.html': 'التوصيل: ما يعمل اليوم، وما لم يُفعَّل بعد.',
        'contact.html': 'كيف تصل إلى شخص في LUMINA، وأين تنظر أولًا إن كان لديك طلب.',
        'business.html': 'LUMINA للأعمال: طلبات بالجملة، وعرض سعر واحد، وعيّنة، وتسليم على دفعات.',
        'occasion-studio.html': 'استوديو المناسبات: مجموعة واحدة، مناسبة واحدة، ولكل مشارك مقاساته الخاصة.',
        'fit-passport.html': 'جواز مقاسك: كل رقم، ومصدره، ومن أكّده، وما تغيّر بين النسخ.',
        'designer-portal.html': 'بوابة المصمم: انشر تصاميمك واقترحها على العملاء. وLUMINA تبيع كل قطعة وتدير التنفيذ والتوصيل والدعم، ويُدفع للمصمم عن كل قطعة دون حصرية.',
        'designer.html': 'مصممو LUMINA وقطعهم.',
        'customer-dashboard.html': 'طلباتك، ومقاساتك، ومجموعتك في مكان واحد.',
        'admin-portal.html': 'لوحة إدارة LUMINA.',
        'cart.html': 'سلتك في LUMINA.',
        'everything.html': 'صفحة واحدة تقول لك ما هو متاح لك في LUMINA وأين تجد كل شيء.',
        'garment-analysis.html': 'تحليل قطعة من ملف تقني أو صورة تصميم: كل قيمة تُراجع على نص المستند، وما لا يقوله المستند يُرفض.',
        '404.html': 'هذه الصفحة غير موجودة.'
    };

    // A heading that is one phrase with one coloured word cannot be two text nodes: the
    // words would be translated one at a time and Arabic would put them in the wrong
    // order. So the phrase is the unit that gets translated, and the value carries the
    // colour: the accent sits on the word that carries it in each language.
    var PHRASE_HTML = {
        "Order History": '<span>سجل</span> <span class="text-primary-magenta">الطلبات</span>',
        "My Favorites": '<span>مفضلتي</span>',
        "Your measurements": '<span>المقاسات</span> <span class="text-primary-cyan">الخاصة بك</span>',
        "Share a piece": '<span>شارك</span> <span class="text-primary-magenta">قطعة</span>',
        "AI Creations": '<span>تصاميم</span> <span class="text-primary-cyan">الذكاء الاصطناعي</span>',
        "Everything you can use": '<span>كل ما هو</span> <span class="text-primary-magenta">متاح لك</span>',
        "My Collection": '<span>مجموعتي</span>',
        "Sales Orders": '<span>طلبات</span> <span class="text-primary-cyan">البيع</span>',
        "Upgrade to Premium": '<span>الترقية إلى</span> <span class="text-primary-cyan">المميز</span>',
        "Your fit passport": '<span>جواز المقاس</span> <span class="text-primary-magenta">الخاص بك</span>',
        "Select Designer": '<span>اختر</span> <span class="text-primary-cyan">المصمم</span>',
        "Garment analysis": '<span>تحليل</span> <span class="text-primary-magenta">القطعة</span>'
    };
    var phraseOriginals = new Map();

    function applyPhrases() {
        var nodes = document.querySelectorAll('[data-i18n-phrase]');
        for (var i = 0; i < nodes.length; i++) {
            var el = nodes[i];
            var key = norm(el.getAttribute('data-i18n-phrase') || '');
            if (!phraseOriginals.has(el)) phraseOriginals.set(el, el.innerHTML);
            var arabic = PHRASE_HTML[key];
            if (arabic) el.innerHTML = arabic;
        }
    }

    function restorePhrases() {
        phraseOriginals.forEach(function (html, el) { el.innerHTML = html; });
        phraseOriginals.clear();
    }
    var metaOriginals = [];

    function pageFile() {
        var parts = String(window.location.pathname || '/').split('/');
        var last = parts[parts.length - 1] || 'index.html';
        return last.indexOf('.') === -1 ? 'index.html' : last;
    }

    function applyMeta() {
        if (lang !== 'ar') {
            for (var i = 0; i < metaOriginals.length; i++) {
                metaOriginals[i].el.setAttribute('content', metaOriginals[i].value);
            }
            metaOriginals = [];
            return;
        }
        var description = PAGE_DESCRIPTIONS[pageFile()] || PAGE_DESCRIPTIONS['index.html'];
        var titleArabic = DICT[norm(document.title)];
        var targets = [
            ['meta[name="description"]', description],
            ['meta[property="og:description"]', description],
            ['meta[name="twitter:description"]', description]
        ];
        if (titleArabic) {
            targets.push(['meta[property="og:title"]', titleArabic]);
            targets.push(['meta[name="twitter:title"]', titleArabic]);
        }
        for (var j = 0; j < targets.length; j++) {
            var el = document.querySelector(targets[j][0]);
            if (!el) continue;
            metaOriginals.push({ el: el, value: el.getAttribute('content') || '' });
            el.setAttribute('content', targets[j][1]);
        }
    }

    function applyTitle() {
        var arabic = DICT[norm(document.title)];
        if (!arabic) return;
        if (titleOriginal === null) titleOriginal = document.title;
        document.title = arabic;
    }

    function apply() {
        applyDirection();
        if (lang !== 'ar') { restoreAll(); updateSwitch(); return; }
        applyTitle();
        applyMeta();
        applyPhrases();
        walk(document.body);
        updateSwitch();
    }

    // ---- the switch ------------------------------------------------------
    // One control, the same on every page, because twenty of the twenty-two pages
    // had no way to change language at all.
    //
    // The bottom corners were already taken before it arrived: the chat bubble owns the
    // bottom right, the tour's help button the bottom left, the toast strip the middle.
    // The pill used to be pinned into a corner at z-index 9998, so on a phone it sat on
    // top of the chat bubble (a customer photographed exactly that), it sat on the tour
    // button in Arabic, and it floated over dialogs. Now it measures what is already in
    // its corner and takes the lane above it, it stays under dialogs instead of over
    // them, and it publishes the height of that stack so a toast clears it too.
    var CORNER_EDGE = 18;
    var CORNER_GAP = 12;
    // Above the page's own chrome (the nav is 50) and below every dialog (100 and up).
    var SWITCH_Z = 90;

    function shown(el) {
        if (!el) return false;
        var style = window.getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) return false;
        var rect = el.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0;
    }

    // How far up the viewport each piece of furniture in this corner reaches.
    function cornerOccupants(side) {
        var ids = ['lumina-chat-launcher', 'tour-help'];
        var heights = [];
        for (var i = 0; i < ids.length; i++) {
            var el = document.getElementById(ids[i]);
            if (!shown(el)) continue;
            var rect = el.getBoundingClientRect();
            var centre = rect.left + rect.width / 2;
            var sameCorner = side === 'left' ? centre < window.innerWidth / 2 : centre > window.innerWidth / 2;
            if (sameCorner) heights.push(window.innerHeight - rect.top);
        }
        return heights;
    }

    function setStyle(el, prop, value) {
        if (el.style[prop] !== value) el.style[prop] = value;
    }

    // The toast strip reads this so it lands above the corner furniture, not under it.
    function publishStack(pixels) {
        var value = Math.round(pixels) + 'px';
        var root = document.documentElement;
        if (root.style.getPropertyValue('--lumina-corner-stack') !== value) {
            root.style.setProperty('--lumina-corner-stack', value);
        }
    }

    function layoutSwitch() {
        if (!button) return;
        // The chat panel is a dialog and covers a phone screen. Nothing of ours floats
        // over a dialog, so the switch steps aside while it is open.
        if (shown(document.getElementById('lumina-chat-panel'))) {
            setStyle(button, 'display', 'none');
            publishStack(0);
            return;
        }
        setStyle(button, 'display', '');
        // The switch sits in the corner the chat bubble is not in, in either language: side by
        // side they need one bar, stacked they need a bar half the screen tall.
        var side = 'left';
        setStyle(button, 'right', side === 'right' ? CORNER_EDGE + 'px' : 'auto');
        setStyle(button, 'left', side === 'left' ? CORNER_EDGE + 'px' : 'auto');
        var heights = cornerOccupants(side);
        var bottom = CORNER_EDGE;
        for (var i = 0; i < heights.length; i++) bottom = Math.max(bottom, heights[i] + CORNER_GAP);
        setStyle(button, 'bottom', bottom + 'px');
        // The stack the page has to leave room for is the taller of the two corners, not
        // just the one the switch sits in: in Arabic the switch moves to the left and the
        // chat bubble stays on the right, and the page still has to clear the bubble.
        var otherSide = side === 'left' ? 'right' : 'left';
        var otherHeights = cornerOccupants(otherSide);
        var tallest = 0;
        for (var j = 0; j < otherHeights.length; j++) tallest = Math.max(tallest, otherHeights[j]);
        publishStack(Math.max(bottom + (button.offsetHeight || 34) + CORNER_GAP, tallest ? tallest + CORNER_GAP : 0));
    }

    var layoutQueued = false;
    function queueLayout() {
        if (layoutQueued) return;
        layoutQueued = true;
        var run = function () { layoutQueued = false; layoutSwitch(); };
        if (window.requestAnimationFrame) window.requestAnimationFrame(run);
        else setTimeout(run, 16);
    }

    function buildSwitch() {
        if (document.getElementById('lumina-lang-switch')) { button = document.getElementById('lumina-lang-switch'); return; }
        button = document.createElement('button');
        button.id = 'lumina-lang-switch';
        button.type = 'button';
        button.style.cssText = 'position:fixed;z-index:' + SWITCH_Z + ';padding:11px 18px;border-radius:999px;'
            + 'background:rgba(20,17,14,0.92);color:#F5F0E8;border:1px solid rgba(245,240,232,0.22);'
            + 'font:600 12px/1 "Plus Jakarta Sans","IBM Plex Sans Arabic",sans-serif;letter-spacing:0.06em;'
            + 'cursor:pointer;backdrop-filter:blur(10px);box-shadow:0 8px 28px rgba(0,0,0,0.4);';
        button.addEventListener('click', function () {
            setLang(lang === 'ar' ? 'en' : 'ar');
        });
        document.body.appendChild(button);
    }

    // A toast is transient and centred, so on a narrow screen it reaches into both
    // corners. The stack the switch publishes is where it has to sit above.
    function ensureCornerCss() {
        if (document.getElementById('lumina-corner-css')) return;
        var style = document.createElement('style');
        style.id = 'lumina-corner-css';
        // The floating controls are drawn over the page, so the page has to leave room for
        // them at the bottom or the last line of content sits under a button. The stack is
        // measured and published by the switch, so this is the same number the toast uses.
        // It applies to every width: a desktop window has the same two controls in the same
        // corner, and a long page scrolls its last row under them just the same.
        // A floating button always has page under it somewhere, and the page is what loses:
        // a title, a price, the last row of a table. So the two controls sit in a bar of
        // their own that is painted over the page. Content scrolls behind the bar's edge
        // instead of under a circle, and the bar is opaque so nothing shows through it.
        style.textContent = [
            'body{padding-bottom:calc(var(--lumina-corner-stack, 0px) + 12px);}',
            '#lumina-corner-band{position:fixed;left:0;right:0;bottom:0;'
                + 'height:calc(var(--lumina-corner-stack, 0px) + 12px);z-index:86;pointer-events:none;'
                + 'background:var(--dark-bg,#0d0b09);border-top:1px solid rgba(245,240,232,0.07);}',
            // A toast lands above the bar at every width, not only on a phone: the bar is
            // there at every width, so a toast inside it is a toast nobody can read.
            '#toast-container{bottom:calc(1rem + var(--lumina-corner-stack,0px)) !important;}'
        ].join('\n');
        document.head.appendChild(style);
        if (!document.getElementById('lumina-corner-band')) {
            var band = document.createElement('div');
            band.id = 'lumina-corner-band';
            band.setAttribute('aria-hidden', 'true');
            document.body.appendChild(band);
        }
    }

    function updateSwitch() {
        if (!button) return;
        button.textContent = lang === 'ar' ? 'English' : 'العربية';
        button.setAttribute('aria-label', lang === 'ar' ? 'تحويل الموقع إلى الإنجليزية' : 'تحويل الموقع إلى العربية');
        button.style.fontFamily = lang === 'ar'
            ? '"IBM Plex Sans Arabic","Plus Jakarta Sans",sans-serif'
            : '"Plus Jakarta Sans","IBM Plex Sans Arabic",sans-serif';
        layoutSwitch();
    }

    function setLang(next) {
        var target = next === 'ar' ? 'ar' : 'en';
        if (target === lang) { apply(); return; }
        writeCookie(COOKIE, target);
        // script.js keeps its own 28-string dictionary and its own toggle. When it
        // is on the page, let it flip too, so its elements and this layer agree.
        var scriptOwns = (typeof currentLang === 'string');
        lang = target;
        if (scriptOwns && currentLang !== target && typeof toggleLang === 'function') {
            try { toggleLang(); } catch (err) { /* its own state is not ours to fix */ }
        }
        apply();
        // A page that builds content in code draws it once, in the language of that
        // moment. The dictionary can turn English into Arabic but not back, so those
        // pages have to redraw themselves. They listen for this and nothing else
        // changes: a page that does not listen behaves exactly as it did before.
        try {
            document.dispatchEvent(new CustomEvent('lumina:lang', { detail: { lang: lang } }));
        } catch (err) {
            var legacy = document.createEvent('Event');
            legacy.initEvent('lumina:lang', true, true);
            document.dispatchEvent(legacy);
        }
    }

    function start() {
        applyDirection();
        buildSwitch();
        ensureCornerCss();
        if (lang === 'ar') apply();
        updateSwitch();
        // The chat bubble is added after the sign-in check answers and the tour button
        // once a role is known, both later than this script, and the viewport changes
        // when a phone is turned. Every one of those moves the lane the switch sits in.
        window.addEventListener('resize', queueLayout);
        window.addEventListener('orientationchange', queueLayout);
        window.addEventListener('load', queueLayout);
        setTimeout(queueLayout, 600);
        setTimeout(queueLayout, 2000);
        if (observer) observer.disconnect();
        observer = new MutationObserver(function (records) {
            queueLayout();
            if (lang !== 'ar') return;
            for (var i = 0; i < records.length; i++) {
                var record = records[i];
                if (record.type === 'characterData') { translateTextNode(record.target); continue; }
                for (var j = 0; j < record.addedNodes.length; j++) {
                    var node = record.addedNodes[j];
                    if (node.nodeType === 1 || node.nodeType === 3) walk(node);
                }
            }
        });
        observer.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['style', 'class'] });
    }

// Every refusal the server sends now carries a stable code, and the sentence that goes
// with it lives here, in both languages, so a customer reading Arabic is never handed
// the English the server wrote. The English text is the sentence the server sends, kept
// as the fallback for a code this build does not know yet.
const SERVER_MESSAGES = {
    'auth_designers_only': { en: 'The premium subscription is for designer accounts.', ar: 'الترقية إلى الاشتراك المميز متاحة للمصممين وحدهم.' },
    'auth_email_required': { en: 'Enter your email address first.', ar: 'أدخل بريدك الإلكتروني أولاً.' },
    'auth_email_taken': { en: 'This email is already registered.', ar: 'هذا البريد مسجَّل عندنا بالفعل. سجّل الدخول به، أو استخدم بريداً آخر.' },
    'auth_email_unverified': { en: 'Your account is not verified yet. Open the verification email, then sign in.', ar: 'حسابك لم يُفعَّل بعد. افتح رسالة التحقق في بريدك ثم سجّل الدخول.' },
    'auth_invalid_credentials': { en: 'That email and password do not match.', ar: 'البريد الإلكتروني أو كلمة المرور غير صحيحة.' },
    'auth_mail_failed': { en: 'The verification email could not be sent right now. Try again in a moment.', ar: 'تعذّر إرسال رسالة التحقق الآن. جرّب بعد قليل.' },
    'auth_password_too_short': { en: 'A password needs at least six characters.', ar: 'كلمة المرور يجب ألا تقل عن ستة أحرف.' },
    'auth_profile_no_change': { en: 'We could not find the account, or nothing in it changed.', ar: 'لم نجد الحساب، أو لم يتغيّر شيء في البيانات.' },
    'auth_profile_own_only': { en: 'You can only read your own profile.', ar: 'لا يمكنك قراءة ملف حساب آخر.' },
    'auth_reset_link_invalid': { en: 'This reset link is invalid or has expired. Ask for a new one.', ar: 'رابط استعادة كلمة المرور غير صالح أو انتهت صلاحيته. اطلب رابطاً جديداً من صفحة نسيت كلمة المرور.' },
    'auth_reset_token_required': { en: 'This password reset link is incomplete. Ask for a new one.', ar: 'رابط استعادة كلمة المرور غير مكتمل. اطلب رابطاً جديداً.' },
    'auth_tier_unknown': { en: 'That plan is not one we offer.', ar: 'هذه الخطة غير معروفة. اختر خطة من القائمة.' },
    'auth_unavailable': { en: 'Sign-in is paused on our side for a moment.', ar: 'تسجيل الدخول متوقف مؤقتاً عندنا. جرّب بعد قليل، وإن تكرر الأمر كلّمنا.' },
    'auth_user_not_found': { en: 'We could not find that account.', ar: 'لم نجد هذا الحساب.' },
    'cart_product_not_found': { en: 'That piece is no longer listed, so it was not added.', ar: 'هذا المنتج لم يعد موجوداً، فلم يُضَف إلى السلة.' },
    'chat_admin_only': { en: 'That is for administrators only.', ar: 'هذا الإجراء للمشرفين وحدهم.' },
    'chat_admin_thread': { en: 'A direct thread with a designer is opened by an administrator.', ar: 'المحادثة المباشرة مع المصمم يفتحها المشرف.' },
    'chat_conversation_not_found': { en: 'We could not find that conversation.', ar: 'لم نجد هذه المحادثة.' },
    'chat_designer_cannot_open': { en: 'A designer does not open a customer conversation from here.', ar: 'المصمم لا يبدأ محادثة مع عميل من هنا.' },
    'chat_designer_not_found': { en: 'We could not find that designer.', ar: 'لم نجد هذا المصمم.' },
    'chat_designer_required': { en: 'Choose the designer you want to talk to.', ar: 'اختر المصمم الذي تريد محادثته.' },
    'chat_message_empty': { en: 'An empty message cannot be sent.', ar: 'لا يمكن إرسال رسالة فارغة.' },
    'chat_not_yours': { en: 'That conversation is not yours.', ar: 'هذه المحادثة ليست لك.' },
    'checkout_item_invalid': { en: 'One piece in the order is not valid.', ar: 'إحدى القطع في الطلب غير صالحة. احذفها من السلة ثم أعد المحاولة.' },
    'checkout_missing_details': { en: 'The order details are incomplete.', ar: 'بيانات الطلب ناقصة. راجع السلة ثم أعد المحاولة.' },
    'checkout_product_unavailable': { en: 'A piece in your order is no longer available.', ar: 'إحدى القطع في طلبك لم تعد متاحة، فاحذفها من السلة ثم أعد المحاولة.' },
    'checkout_simulated_off': { en: 'Test payment is not switched on here.', ar: 'الدفع التجريبي غير مفعّل هنا، فلا يمكن إتمام الطلب بهذه الطريقة.' },
    'contact_requires_order': { en: 'Direct contact with this designer opens once you have an order for their work.', ar: 'المحادثة المباشرة مع هذا المصمم تُفتح بعد أن يصبح لك طلب من عمله.' },
    'signup_created': { en: 'Your account is created. Check your email to verify it, then sign in.', ar: 'تم إنشاء حسابك. افتح رسالة التحقق في بريدك ثم سجّل الدخول.' },
    'signup_created_no_mail': { en: 'Your account is created, but the verification email could not be sent. Use "Send the verification email again" on the login page.', ar: 'تم إنشاء حسابك، لكن رسالة التحقق لم تُرسل. استخدم زر إعادة إرسال رسالة التحقق في صفحة الدخول.' },
    'verification_resent': { en: 'If that address is waiting for verification, a new link is on its way.', ar: 'إن كان هذا البريد في انتظار التحقق، فرابط جديد في طريقه إليه.' },
    'reset_link_sent': { en: 'If that address has an account, a reset link is on its way.', ar: 'إن كان لهذا البريد حساب، فرابط استعادة كلمة المرور في طريقه إليه.' },
    'password_updated': { en: 'Your password is updated. Sign in with it now.', ar: 'تم تحديث كلمة المرور. سجّل الدخول بها الآن.' },
    'feedback_recorded': { en: 'Your review is posted. Thank you.', ar: 'نُشر تقييمك. شكراً لك.' },
    'sheet_submitted': { en: 'Sheet #{id} is submitted.', ar: 'أُرسلت ورقة القياس رقم {id}.' },
    'request_malformed': { en: 'That request did not arrive in a shape we accept, and nothing was saved.', ar: 'لم يصل الطلب بالشكل المتوقع، ولم يُحفظ شيء. أعد المحاولة.' },
    'checkout_unavailable': { en: 'Card payment is not available yet.', ar: 'الدفع بالبطاقة غير متاح بعد. اختر طريقة أخرى لإتمام الطلب.' },
    'contact_no_number': { en: 'This designer has no contact number on file yet.', ar: 'هذا المصمم لم يضع رقم تواصل بعد، فلا يمكن فتح المحادثة الآن.' },
    'feedback_missing': { en: 'A review needs a rating and a comment.', ar: 'رأيك ناقص: نحتاج التقييم والتعليق معاً.' },
    'feedback_purchase_only': { en: 'Only someone who bought this piece can review it.', ar: 'لا يمكن تقييم قطعة لم تشترها.' },
    'measure_answer_unknown': { en: 'That measurement is not part of this sheet.', ar: 'هذا القياس غير معروف في هذه الورقة.' },
    'measure_feedback_already': { en: 'Feedback for this piece is already recorded.', ar: 'تقييم هذه القطعة مسجَّل بالفعل.' },
    'measure_feedback_needs_delivery': { en: 'Feedback opens when the piece is marked delivered.', ar: 'التقييم يُفتح بعد أن تُعلَّم القطعة كمُسلَّمة.' },
    'measure_feedback_not_cut': { en: 'This piece was not cut from a measurement sheet.', ar: 'هذه القطعة لم تُقصّ من ورقة قياس.' },
    'measure_feedback_sheet_gone': { en: 'The measurement sheet behind this piece is gone.', ar: 'ورقة القياس التي بُنيت عليها هذه القطعة لم تعد موجودة.' },
    'measure_fit_unknown': { en: 'That fit preference is not one we offer.', ar: 'تفضيل القَصّة غير معروف. اختر من القائمة.' },
    'measure_garment_unknown': { en: 'That garment type is not one we cut for.', ar: 'نوع الثياب غير معروف. اختر نوعاً من القائمة.' },
    'measure_height_range': { en: 'Height has to be between 120 and 220 cm.', ar: 'الطول يجب أن يكون بين 120 و220 سم.' },
    'measure_method_unknown': { en: 'That measuring method is not one we use.', ar: 'طريقة القياس غير معروفة. اختر طريقة من القائمة.' },
    'measure_missing_or_out_of_range': { en: 'Some measurements are missing or out of range.', ar: 'بعض القياسات ناقصة أو خارج المدى، فأكملها ثم أرسل الورقة.' },
    'measure_not_waiting_recheck': { en: 'This sheet is not waiting for a re-measure.', ar: 'هذه الورقة ليست في انتظار إعادة قياس.' },
    'measure_order_item_not_found': { en: 'We could not find that piece in the order.', ar: 'لم نجد هذه القطعة في الطلب.' },
    'measure_order_item_required': { en: 'An order item is required.', ar: 'رقم القطعة مطلوب.' },
    'measure_recheck_no_new': { en: 'No new number arrived for what was asked.', ar: 'لم يصل رقم جديد لما طُلب قياسه.' },
    'measure_sheet_not_found': { en: 'We could not find that measurement sheet.', ar: 'لم نجد ورقة القياس هذه.' },
    'measure_sheet_other_account': { en: 'That measurement sheet belongs to another account.', ar: 'ورقة القياس هذه تخص حساباً آخر.' },
    'measure_sheet_other_garment': { en: 'That sheet is for a different garment.', ar: 'ورقة القياس هذه لنوع ثياب آخر، فاختر الورقة المناسبة لهذه القطعة.' },
    'measure_sheet_required': { en: 'This piece is cut to your measurements, so it needs a measurement sheet first.', ar: 'هذه القطعة تُخاط على مقاسك، فتحتاج ورقة قياس أولاً.' },
    'measure_sheet_submitted': { en: 'That sheet has already been submitted.', ar: 'ورقة القياس هذه أُرسلت بالفعل.' },
    'measure_sheet_unfinished': { en: 'Finish the measurement sheet and submit it first.', ar: 'أكمل ورقة القياس وأرسلها أولاً.' },
    'order_spec_unapproved': { en: 'Review and approve the current version of the production specification for this piece, then place the order again. The approve button is on the piece page.', ar: 'القطعة دي محتاجة موافقتك على مواصفات التنفيذ قبل الطلب. افتح صفحة القطعة، واضغط «وافق على النسخة»، وبعدها أعد الطلب.' },
    'order_designer_capacity': { en: 'This designer has reached the number of pieces they can make at once. Try again later, or choose a piece from another designer.', ar: 'المصمم وصل للحد الأقصى من القطع اللي بيشتغل عليها دلوقتي. جرّب تاني بعد شوية، أو اختار قطعة من مصمم تاني.' },
    'passport_order_id_required': { en: "An order id is required", ar: "رقم الطلب مطلوب." },
    'passport_cancel_reason_required': { en: "Say why you would like to cancel, in a few words.", ar: "اكتب سبب الإلغاء في كلمات قليلة." },
    'passport_cancel_reason_too_long': { en: "Keep the reason under 500 characters.", ar: "اجعل السبب أقل من 500 حرف." },
    'passport_order_not_found': { en: "Order not found", ar: "لم نجد هذا الطلب." },
    'passport_order_not_yours': { en: "That order belongs to somebody else.", ar: "هذا الطلب يخص حساباً آخر." },
    'passport_already_cancelled': { en: "This order is already cancelled.", ar: "هذا الطلب ملغى بالفعل." },
    'passport_delivered_cannot_cancel': { en: "A delivered order cannot be cancelled here. Message us and we will sort it out.", ar: "الطلب المُسلَّم لا يمكن إلغاؤه من هنا. راسلنا ونحل الأمر." },
    'passport_cancel_already_requested': { en: "You have already asked to cancel this order. We are looking at it.", ar: "طلبت إلغاء هذا الطلب بالفعل، ونحن نراجعه." },
    'passport_cancel_request_failed': { en: "Could not send the request", ar: "تعذّر إرسال طلب الإلغاء، ولم يُسجَّل شيء. جرّب مرة أخرى." },
    'passport_admin_required': { en: "Admin access required", ar: "هذا الإجراء للإدارة فقط." },
    'passport_requests_read_failed': { en: "Could not read the requests", ar: "تعذّر قراءة طلبات الإلغاء." },
    'passport_request_id_required': { en: "A request id is required", ar: "رقم طلب الإلغاء مطلوب." },
    'passport_decision_invalid': { en: "Decision must be approve or decline", ar: "القرار يجب أن يكون موافقة أو رفضاً." },
    'passport_request_not_found': { en: "Request not found", ar: "لم نجد طلب الإلغاء هذا." },
    'passport_request_already_decided': { en: "That request was already decided.", ar: "تم البتّ في هذا الطلب بالفعل." },
    'passport_decision_failed': { en: "Could not decide the request", ar: "تعذّر تسجيل القرار، ولم يتغير شيء." },
    'passport_read_failed': { en: "Could not read the order passport", ar: "تعذّر قراءة سجل الطلب." },
    'quote_order_item_required': { en: "An order item id is required", ar: "رقم القطعة مطلوب." },
    'quote_order_item_not_found': { en: "Order item not found", ar: "لم نجد هذه القطعة في الطلب." },
    'quote_order_item_not_yours': { en: "That piece belongs to somebody else.", ar: "هذه القطعة تخص حساباً آخر." },
    'quote_read_failed': { en: "Could not read the quotation", ar: "تعذّر قراءة عرض السعر." },
    'quote_designer_only': { en: "Only the designer of this piece can quote it", ar: "عرض السعر من مصمم هذه القطعة فقط." },
    'quote_order_cancelled': { en: "This order is cancelled; there is nothing to quote", ar: "هذا الطلب ملغى، فلا يوجد ما يُسعَّر." },
    'quote_already_accepted': { en: "This quotation is already accepted as it stands. Change the price, the lead time or what it includes to open a new revision.", ar: "هذا العرض مقبول كما هو. غيّر السعر أو مدة التنفيذ أو ما يشمله لفتح نسخة جديدة." },
    'quote_send_failed': { en: "Could not send the quotation", ar: "تعذّر إرسال عرض السعر، ولم يُحفظ شيء." },
    'quote_revision_required': { en: "A revision id is required", ar: "رقم النسخة مطلوب." },
    'quote_revision_not_found': { en: "Quotation revision not found", ar: "لم نجد نسخة العرض هذه." },
    'quote_customer_only': { en: "Only the customer on this order can accept a quotation", ar: "قبول العرض أو السؤال عنه من صاحب الطلب فقط." },
    'quote_order_cancelled_short': { en: "This order is cancelled", ar: "هذا الطلب ملغى." },
    'quote_revision_accepted': { en: "That revision is already accepted", ar: "هذه النسخة مقبولة بالفعل." },
    'quote_expired': { en: "That quotation has expired. Ask the designer for a new one.", ar: "انتهت صلاحية هذا العرض. اطلب عرضاً جديداً من المصمم." },
    'quote_revision_closed': { en: "That revision is no longer open. The newest one is the one to accept.", ar: "هذه النسخة لم تعد مفتوحة. النسخة الأحدث هي التي تُقبل." },
    'quote_accept_failed': { en: "Could not accept the quotation", ar: "تعذّر قبول العرض، ولم يتغير شيء." },
    'quote_question_required': { en: "Write the question you want answered.", ar: "اكتب سؤالك." },
    'quote_question_send_failed': { en: "Could not send the question", ar: "تعذّر إرسال السؤال." },
    'measure_value_range': { en: 'That number is outside the range for {field_en} ({min} to {max} cm).', ar: 'الرقم الذي أدخلته لـ«{field}» خارج المدى المسموح ({min} إلى {max} سم).' },
    'server_error': { en: 'That did not go through on our side, and nothing was saved.', ar: 'تعذّر إتمام الطلب عندنا، ولم يُحفظ شيء. جرّب مرة أخرى، وإن تكرر الأمر كلّمنا.' },
    'substitution_fabric_choice_required': { en: "Choose the fabric you want to use instead.", ar: "اختر القماش الذي تريده بدلًا منه." },
    'substitution_reason_required': { en: "Say what changed and why: the customer reads this.", ar: "اكتب ما تغيّر ولماذا: العميل يقرأ هذا." },
    'circular_service_required': { en: "Choose what this is: an alteration, a repair or a redesign.", ar: "اختر نوع الطلب: تعديل، أو إصلاح، أو إعادة تصميم." },
    'circular_reason_required': { en: "Say what is wrong or what you want changed, in a sentence.", ar: "اكتب في جملة ما الخطأ أو ما تريد تغييره." },
    'circular_quote_amount': { en: "A quote needs an amount above zero.", ar: "عرض السعر يحتاج مبلغًا أكبر من صفر." },
    'circular_quote_note': { en: "Say what the price covers: a number with no note is a guess.", ar: "اكتب ما يغطيه السعر: رقم بلا بيان تخمين." },
    'business_sizes_not_people': { en: "A bulk request records sizes, not people: {field} is not stored here", ar: "طلب الجملة يسجّل المقاسات لا الأشخاص: {field} لا يُحفظ هنا." },
    'business_size_total_mismatch': { en: "The size distribution adds up to {total} but the request is for {quantity}", ar: "مجموع المقاسات {total} والطلب {quantity}." },
    'business_sample_not_approved': { en: "Nothing goes into production before the sample is approved: {state}", ar: "لا شيء يدخل التنفيذ قبل اعتماد العيّنة." },
    'business_batch_too_large': { en: "That batch is larger than what is left: {remaining} unit(s) remaining", ar: "هذه الدفعة أكبر من المتبقي: {remaining} وحدة." },
    'business_company_has_requests': { en: "That company still has {count} request(s). Remove the requests first.", ar: "هذه الشركة ما زال لديها {count} طلبًا. احذف الطلبات أولًا." },
    'circular_state_cannot_move': { en: "This request is not in a state the studio can move: {state}", ar: "هذا الطلب ليس في حالة تتيح للاستوديو تحريكه." },
    'business_company_name_required': { en: "A company name is required", ar: "اسم الشركة مطلوب." },
    'business_image_required': { en: "No image arrived", ar: "لم تصل أي صورة." },
    'business_profile_first': { en: "Create the company profile first", ar: "أنشئ ملف الشركة أولًا." },
    'business_garment_required': { en: "What are we making? A garment type is required", ar: "ما الذي نصنعه؟ نوع القطعة مطلوب." },
    'business_quantity_whole': { en: "The quantity must be a whole number of units", ar: "الكمية لا بد أن تكون عددًا صحيحًا من الوحدات." },
    'business_deadline_format': { en: "The deadline must be a date, as YYYY-MM-DD", ar: "الموعد النهائي تاريخ بصيغة YYYY-MM-DD." },
    'business_request_not_found': { en: "Request not found", ar: "لم نجد هذا الطلب." },
    'business_no_quotation': { en: "No quotation has been sent yet", ar: "لم يُرسل عرض سعر بعد." },
    'business_quotation_accepted': { en: "That quotation is already accepted", ar: "عرض السعر هذا مقبول بالفعل." },
    'business_decision_invalid': { en: "The decision is either approved or changes_requested", ar: "القرار إما موافقة أو طلب تعديلات." },
    'business_changes_required': { en: "Say what needs to change", ar: "اكتب ما يحتاج تعديلًا." },
    'business_quote_total_positive': { en: "A quotation needs a total above zero", ar: "عرض السعر يحتاج إجمالًا أكبر من صفر." },
    'business_batch_whole': { en: "A batch needs a whole number of units", ar: "الدفعة تحتاج عددًا صحيحًا من الوحدات." },
    'business_unit_code_unknown': { en: "No unit carries that code", ar: "لا وحدة تحمل هذا الكود." },
    'business_company_not_found': { en: "Company not found", ar: "لم نجد هذه الشركة." },
    'occasion_group_title_required': { en: "A group needs a title", ar: "المجموعة تحتاج اسمًا." },
    'occasion_deadline_format': { en: "The deadline must be a date, as YYYY-MM-DD", ar: "الموعد النهائي تاريخ بصيغة YYYY-MM-DD." },
    'occasion_invite_required': { en: "An invite code is required", ar: "كود الدعوة مطلوب." },
    'occasion_invite_unknown': { en: "That invite code does not match an invitation", ar: "كود الدعوة لا يطابق أي دعوة." },
    'occasion_invite_other_address': { en: "That invitation is for a different address", ar: "هذه الدعوة لبريد آخر." },
    'occasion_group_unknown': { en: "Unknown group", ar: "مجموعة غير معروفة." },
    'occasion_group_not_found': { en: "Group not found", ar: "لم نجد هذه المجموعة." },
    'occasion_no_measurements': { en: "No measurements to record", ar: "لا مقاسات لتسجيلها." },
    'occasion_direction_organiser_only': { en: "Only the organiser sets the design direction", ar: "المنظّم وحده من يحدد اتجاه التصميم." },
    'occasion_direction_required': { en: "A design direction is required", ar: "اتجاه التصميم مطلوب." },
    'occasion_proposal_title_required': { en: "A proposal needs a title", ar: "الاقتراح يحتاج عنوانًا." },
    'occasion_amount_number': { en: "The amount must be a number", ar: "المبلغ لا بد أن يكون رقمًا." },
    'occasion_quote_organiser_only': { en: "Only the organiser issues the group quotation", ar: "المنظّم وحده من يصدر عرض سعر المجموعة." },
    'occasion_quote_total_positive': { en: "A quotation needs a total above zero", ar: "عرض السعر يحتاج إجمالًا أكبر من صفر." },
    'occasion_order_required': { en: "An order id is required", ar: "رقم الطلب مطلوب." },
    'occasion_order_not_found': { en: "Order not found", ar: "لم نجد هذا الطلب." },
    'occasion_order_not_yours': { en: "That order belongs to a different account", ar: "هذا الطلب يخص حسابًا آخر." },
    'circular_piece_required': { en: "Which piece is this about?", ar: "أي قطعة هذا الطلب عنها؟" },
    'circular_piece_not_found': { en: "Piece not found", ar: "لم نجد هذه القطعة." },
    'circular_not_delivered': { en: "A request is for a piece you have received: this order is not delivered yet", ar: "الطلب يكون عن قطعة استلمتها. هذا الطلب لم يُسلَّم بعد." },
    'circular_save_failed': { en: "Could not record the request", ar: "تعذّر تسجيل الطلب." },
    'circular_read_failed': { en: "Could not read your requests", ar: "تعذّر قراءة طلباتك." },
    'circular_not_found': { en: "Request not found", ar: "لم نجد هذا الطلب." },
    'circular_one_read_failed': { en: "Could not read the request", ar: "تعذّر قراءة الطلب." },
    'circular_not_awaiting_quote': { en: "This request is not waiting for a quote", ar: "هذا الطلب ليس في انتظار عرض سعر." },
    'circular_quote_save_failed': { en: "Could not record the quote", ar: "تعذّر تسجيل عرض السعر." },
    'circular_accept_customer_only': { en: "Only the customer who asked can accept the quote", ar: "صاحب الطلب وحده من يقبل عرض السعر." },
    'circular_accept_failed': { en: "Could not accept the quote", ar: "تعذّر قبول عرض السعر." },
    'circular_note_required': { en: "Say what was done: the note is the record", ar: "اكتب ما تم: الملاحظة هي السجل." },
    'circular_work_save_failed': { en: "Could not record the work", ar: "تعذّر تسجيل العمل." },
    'circular_refusal_reason_required': { en: "Say why: a refusal with no reason is not an answer", ar: "اكتب السبب: رفض بلا سبب ليس جوابًا." },
    'circular_refusal_save_failed': { en: "Could not record the refusal", ar: "تعذّر تسجيل الرفض." },
    'circular_remove_failed': { en: "Could not remove the request", ar: "تعذّر حذف الطلب." },
    'substitution_item_required': { en: "An order item id is required", ar: "رقم القطعة مطلوب." },
    'substitution_item_not_found': { en: "Order item not found", ar: "لم نجد هذه القطعة في الطلب." },
    'substitution_item_not_yours': { en: "That piece belongs to somebody else.", ar: "هذه القطعة تخص حسابًا آخر." },
    'substitution_read_failed': { en: "Could not read the substitutions", ar: "تعذّر قراءة طلبات تغيير القماش." },
    'substitution_designer_only': { en: "Only the designer of this piece can propose a substitute", ar: "المصمم الذي يعمل على هذه القطعة وحده من يقترح قماشًا بديلًا." },
    'substitution_fabric_unknown': { en: "That fabric is not in the library", ar: "هذا القماش ليس في مكتبة الأقمشة." },
    'substitution_save_failed': { en: "Could not record the substitution", ar: "تعذّر تسجيل تغيير القماش." },
    'substitution_id_required': { en: "A substitution id is required", ar: "رقم طلب التغيير مطلوب." },
    'substitution_decision_invalid': { en: "Say approve or decline", ar: "اختر الموافقة أو الرفض." },
    'substitution_not_found': { en: "Substitution not found", ar: "لم نجد طلب تغيير القماش هذا." },
    'substitution_customer_only': { en: "Only the customer on this order can decide this", ar: "صاحب هذا الطلب وحده من يقرر." },
    'substitution_order_cancelled': { en: "This order is cancelled; there is nothing to make.", ar: "هذا الطلب ملغى، فلا شيء ليُصنع." },
    'substitution_in_production': { en: "This piece is already in production; the fabric is cut.", ar: "هذه القطعة دخلت التنفيذ والقماش مقصوص، فلا يمكن تغييره." },
    'substitution_decision_failed': { en: "Could not save the decision", ar: "تعذّر حفظ قرارك." },
    'substitution_withdraw_not_owner': { en: "That proposal is not yours to withdraw", ar: "هذا الاقتراح ليس لك كي تسحبه." },
    'substitution_withdraw_decided': { en: "That proposal is already decided", ar: "هذا الاقتراح حُسم، فلا يُسحب." },
    'substitution_withdraw_failed': { en: "Could not withdraw the proposal", ar: "تعذّر سحب الاقتراح." },
};

// Fills the values a refusal carries: a stock count, a field name, its limits.
function fillMessage(text, params) {
    return String(text).replace(/\{(\w+)\}/g, function (whole, key) {
        const value = params ? params[key] : undefined;
        return value === undefined || value === null ? '' : String(value);
    });
}

// The sentence for a failed response, in the language the page is being read in. It
// answers with an empty string when the payload carries neither a code this build knows
// nor a sentence, so a caller's own fallback still shows through `||`.
function serverMessage(payload) {
    const data = payload || {};
    const entry = data.code ? SERVER_MESSAGES[data.code] : null;
    if (entry) return fillMessage(lang === 'ar' ? entry.ar : entry.en, data.params);
    return data.error || data.message || '';
}

    // The sentence for a failed or successful response, in the language the page is
    // read in. On window because every page calls it, and this layer loads first.
    window.serverMessage = serverMessage;

    window.LuminaI18n = {
        apply: apply,
        setLang: setLang,
        getLang: function () { return lang; },
        dictionary: DICT,
        translate: function (text) { return DICT[norm(text)] || text; },
        // Ten call sites across the site already ask for this and it was never here, so
        // each of them threw and left its label in English. A sentence built in code
        // (a tier name, a count, a label with a value inside it) cannot be a dictionary
        // row: it is not a fixed string, so the code that builds it passes both halves.
        text: function (english, arabic) { return lang === 'ar' ? arabic : english; }
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', start);
    } else {
        start();
    }
})();
