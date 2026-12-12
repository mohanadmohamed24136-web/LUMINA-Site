// Fit Passport rules: garment field sets, fit options, and the per-measurement
// confidence vocabulary.
//
// Kept out of routes/measurements.js so the rules can be unit tested without a
// database, and so a new garment is a data change in one place.
//
// Nothing here invents an accuracy percentage. A measurement carries a status
// and a plain-language reason, which is what the customer is asked to trust.

const UNIT = 'cm';
const STEP = 0.5;
const TOLERANCE_CM = 1;
const MAX_CM = 300;

// tape: a tape measure on the body. garment: measured flat on a piece they own.
const METHODS = ['tape', 'garment'];

// Oversized is a real request for this customer base and it is a different cut,
// not a looser regular.
const FIT_OPTIONS = ['slim', 'regular', 'relaxed', 'oversized'];

const FIT_LABELS = {
    slim: { en: 'Slim', ar: 'ضيق' },
    regular: { en: 'Regular', ar: 'عادي' },
    relaxed: { en: 'Relaxed', ar: 'واسع قليلاً' },
    oversized: { en: 'Oversized', ar: 'أوفر سايز' }
};

function field(key, kind, label_en, label_ar, hint_en, hint_ar, min, max, required) {
    return {
        key: key,
        kind: kind,
        required: required !== false,
        label_en: label_en,
        label_ar: label_ar,
        hint_en: hint_en,
        hint_ar: hint_ar,
        min: min,
        max: max
    };
}

const GARMENTS = {
    tshirt: {
        key: 'tshirt',
        label_en: 'T-shirt',
        label_ar: 'تي شيرت',
        fields: [
            field('chest', 'circumference', 'Chest', 'الصدر', 'Around the fullest part of the chest, tape level under the arms.', 'حول أوسع جزء من الصدر، والشريط مستوي تحت الإبطين.', 60, 180),
            field('shoulder', 'length', 'Shoulder', 'الكتف', 'Seam to seam across the back, shoulder point to shoulder point.', 'من خط الكتف لخط الكتف من ناحية الظهر.', 30, 65),
            field('length', 'length', 'Length', 'الطول', 'From the high point of the shoulder straight down to the hem.', 'من أعلى نقطة في الكتف لأسفل حتى طرف التي شيرت.', 45, 95),
            field('sleeve', 'length', 'Sleeve', 'الكم', 'From the shoulder point to the sleeve hem, short sleeve.', 'من نقطة الكتف حتى طرف الكم القصير.', 12, 40),
            field('bicep', 'circumference', 'Upper arm', 'محيط الذراع', 'Around the upper arm at its widest point, arm relaxed.', 'حول أعلى الذراع عند أوسع نقطة والذراع مرتاح.', 20, 60),
            field('neck', 'circumference', 'Neck', 'الرقبة', 'Around the base of the neck, one finger of room.', 'حول قاعدة الرقبة مع ترك مسافة إصبع.', 30, 55)
        ]
    },
    shirt: {
        key: 'shirt',
        label_en: 'Shirt',
        label_ar: 'قميص',
        fields: [
            field('neck', 'circumference', 'Neck', 'الرقبة', 'Around the base of the neck where the collar sits, one finger of room.', 'حول قاعدة الرقبة عند مكان الياقة مع ترك مسافة إصبع.', 30, 55),
            field('chest', 'circumference', 'Chest', 'الصدر', 'Around the fullest part of the chest, tape level under the arms.', 'حول أوسع جزء من الصدر، والشريط مستوي تحت الإبطين.', 70, 180),
            field('shoulder', 'length', 'Shoulder', 'الكتف', 'Seam to seam across the back, shoulder point to shoulder point.', 'من خط الكتف لخط الكتف من ناحية الظهر.', 30, 65),
            field('sleeve', 'length', 'Sleeve', 'الكم', 'From the shoulder point to the wrist bone, arm slightly bent.', 'من نقطة الكتف حتى عظمة الرسغ والذراع مثنية قليلاً.', 50, 75),
            field('length', 'length', 'Length', 'الطول', 'From the high point of the shoulder to where you want the hem.', 'من أعلى نقطة في الكتف حتى المكان الذي تريد أن ينتهي عنده القميص.', 55, 100)
        ]
    },
    trousers: {
        key: 'trousers',
        label_en: 'Trousers',
        label_ar: 'بنطلون',
        fields: [
            field('waist', 'circumference', 'Waist', 'الوسط', 'Around the waist where the trousers sit, not over the hips.', 'حول الوسط في المكان الذي يجلس عليه البنطلون، وليس على الأرداف.', 55, 160),
            field('hips', 'circumference', 'Hips', 'الأرداف', 'Around the widest part of the seat, feet together.', 'حول أوسع جزء من الأرداف والقدمان مضمومتان.', 70, 180),
            field('inseam', 'length', 'Inside leg', 'الطول الداخلي', 'From the crotch seam straight down to the ankle bone.', 'من خط الحوض لأسفل حتى عظمة الكاحل.', 55, 100),
            field('outseam', 'length', 'Outside leg', 'الطول الخارجي', 'From the waistband down the outside of the leg to the ankle bone.', 'من حزام الوسط على الجانب الخارجي للساق حتى عظمة الكاحل.', 85, 130)
        ]
    },
    dress: {
        key: 'dress',
        label_en: 'Dress',
        label_ar: 'فستان',
        fields: [
            field('bust', 'circumference', 'Bust', 'الصدر', 'Around the fullest part of the bust, tape level under the arms.', 'حول أوسع جزء من الصدر، والشريط مستوي تحت الإبطين.', 70, 180),
            field('waist', 'circumference', 'Waist', 'الوسط', 'Around the natural waist, the narrowest point.', 'حول الوسط الطبيعي عند أضيق نقطة.', 50, 160),
            field('hips', 'circumference', 'Hips', 'الأرداف', 'Around the widest part of the seat, feet together.', 'حول أوسع جزء من الأرداف والقدمان مضمومتان.', 70, 180),
            field('length', 'length', 'Length', 'الطول', 'From the high point of the shoulder to where you want the hem.', 'من أعلى نقطة في الكتف حتى المكان الذي تريد أن ينتهي عنده الفستان.', 70, 160)
        ]
    }
};

const GARMENT_ORDER = ['tshirt', 'shirt', 'trousers', 'dress'];

function garmentOrNull(key) {
    const wanted = String(key === undefined || key === null || key === '' ? 'tshirt' : key).toLowerCase();
    return Object.prototype.hasOwnProperty.call(GARMENTS, wanted) ? GARMENTS[wanted] : null;
}

function garmentList() {
    return GARMENT_ORDER.map((key) => ({
        key: GARMENTS[key].key,
        label_en: GARMENTS[key].label_en,
        label_ar: GARMENTS[key].label_ar,
        fields: GARMENTS[key].fields.length
    }));
}

// --- confidence ---------------------------------------------------------
// Five statuses, no percentages. The reason is the sentence the customer reads
// next to the number, so it has to say what happened, not how sure we are.

const CONFIDENCE = {
    CUSTOMER_ENTERED: 'customer_entered',
    NEEDS_CONFIRMATION: 'needs_confirmation',
    CAMERA_ASSISTED: 'camera_assisted',
    PROFESSIONALLY_VERIFIED: 'professionally_verified',
    RECHECK_RECOMMENDED: 'recheck_recommended'
};

const CONFIDENCE_LABELS = {
    customer_entered: { en: 'Customer entered', ar: 'أدخلتها بنفسك' },
    needs_confirmation: { en: 'Needs confirmation', ar: 'تحتاج تأكيد' },
    camera_assisted: { en: 'Camera assisted', ar: 'بمساعدة الكاميرا' },
    professionally_verified: { en: 'Professionally verified', ar: 'تم التحقق منها' },
    recheck_recommended: { en: 'Recheck recommended', ar: 'يفضل إعادة القياس' }
};

// One field, decided from what is actually stored about it. No guessing: every
// branch below is a fact from the sheet (an estimate, a gap, a reviewer decision).
function confidenceForField(field, context) {
    const sheetStatus = context.sheetStatus || 'draft';
    const estimate = context.estimate;
    const gap = context.gap;
    const contested = Boolean(context.contested);
    const tolerance = Number.isFinite(context.toleranceCm) ? context.toleranceCm : TOLERANCE_CM;

    if (sheetStatus === 're_measure') {
        return {
            status: CONFIDENCE.RECHECK_RECOMMENDED,
            reason_en: context.reviewNote || 'The reviewer asked for this number again.',
            reason_ar: context.reviewNote ? '' : 'المراجع طلب إعادة هذا القياس.'
        };
    }

    if (sheetStatus === 'cleared') {
        return {
            status: CONFIDENCE.PROFESSIONALLY_VERIFIED,
            reason_en: 'Checked by a reviewer before production.',
            reason_ar: 'تمت مراجعتها قبل الإنتاج.'
        };
    }

    if (sheetStatus === 'flagged') {
        return {
            status: CONFIDENCE.NEEDS_CONFIRMATION,
            reason_en: context.reviewNote || 'The reviewer flagged this sheet. Check the numbers before it goes to production.',
            reason_ar: context.reviewNote ? '' : 'المراجع أشار إلى مشكلة في هذا المقاس. راجع الأرقام قبل الإنتاج.'
        };
    }

    if (Number.isFinite(estimate) && Number.isFinite(gap) && Math.abs(gap) > tolerance && !contested) {
        return {
            status: CONFIDENCE.NEEDS_CONFIRMATION,
            reason_en: 'The camera estimated ' + estimate + ' cm, ' + Math.abs(gap) + ' cm away from what you typed. Check it with the tape.',
            reason_ar: 'قدّرت الكاميرا ' + estimate + ' سم، بفارق ' + Math.abs(gap) + ' سم عن الرقم الذي كتبته. راجعه بالشريط.'
        };
    }

    if (Number.isFinite(estimate) && Number.isFinite(gap) && Math.abs(gap) > tolerance && contested) {
        return {
            status: CONFIDENCE.NEEDS_CONFIRMATION,
            reason_en: 'The camera estimate disagreed by ' + Math.abs(gap) + ' cm and you confirmed your own number. A reviewer will look at it.',
            reason_ar: 'قدّرت الكاميرا فارق ' + Math.abs(gap) + ' سم وأنت أكدت رقمك. سيراجعه أحد المختصين.'
        };
    }

    if (Number.isFinite(estimate)) {
        return {
            status: CONFIDENCE.CAMERA_ASSISTED,
            reason_en: 'The camera estimated ' + estimate + ' cm, within ' + tolerance + ' cm of what you typed.',
            reason_ar: 'قدّرت الكاميرا ' + estimate + ' سم، بفارق أقل من ' + tolerance + ' سم عن الرقم الذي كتبته.'
        };
    }

    return {
        status: CONFIDENCE.CUSTOMER_ENTERED,
        reason_en: 'Typed in by you. Nothing has cross-checked it yet.',
        reason_ar: 'أدخلتها بنفسك، ولم يتم التحقق منها بعد.'
    };
}

// The whole sheet, field by field, in the garment's own order.
function confidenceForSheet(garment, sheet) {
    const values = sheet.values || {};
    const ai = sheet.estimates && sheet.estimates.dimensions ? sheet.estimates.dimensions : {};
    const flags = sheet.flags || {};
    const contested = Array.isArray(flags.contested) ? flags.contested : [];
    const fields = (garment ? garment.fields : []).map((f) => {
        const dimension = ai[f.key] || {};
        const decided = confidenceForField(f, {
            sheetStatus: sheet.status,
            estimate: dimension.estimate,
            gap: dimension.gap,
            contested: contested.includes(f.key),
            toleranceCm: TOLERANCE_CM,
            reviewNote: sheet.review_note || ''
        });
        return {
            key: f.key,
            label_en: f.label_en,
            label_ar: f.label_ar,
            value: values[f.key] === undefined ? null : values[f.key],
            status: decided.status,
            status_en: CONFIDENCE_LABELS[decided.status].en,
            status_ar: CONFIDENCE_LABELS[decided.status].ar,
            reason_en: decided.reason_en,
            reason_ar: decided.reason_ar
        };
    });
    const counts = {};
    fields.forEach((f) => { counts[f.status] = (counts[f.status] || 0) + 1; });
    return { fields: fields, counts: counts };
}

// --- fit feedback -------------------------------------------------------
// The blueprint's four questions, kept as answers rather than a score.

const FEEDBACK_RESULTS = ['too_tight', 'too_loose', 'suitable'];

const FEEDBACK_LABELS = {
    too_tight: { en: 'Too tight', ar: 'ضيق' },
    too_loose: { en: 'Too loose', ar: 'واسع' },
    suitable: { en: 'Just right', ar: 'مناسب' }
};

function validateFeedback(garment, body) {
    const errors = [];
    const fit = String(body.fit_result || '');
    if (!FEEDBACK_RESULTS.includes(fit)) errors.push('fit_result must be too_tight, too_loose or suitable');

    const allowedAreas = garment ? garment.fields.map((f) => f.key) : [];
    const areas = Array.isArray(body.areas) ? body.areas.map((a) => String(a)) : [];
    const unknown = areas.filter((a) => !allowedAreas.includes(a));
    if (unknown.length > 0) errors.push('Unknown area: ' + unknown.join(', '));

    const bool = (value) => value === true || value === 1 || value === '1' || value === 'true';

    return {
        errors: errors,
        value: {
            fit_result: fit,
            areas: areas.slice(0, 12),
            length_ok: body.length_ok === undefined || body.length_ok === null ? null : (bool(body.length_ok) ? 1 : 0),
            would_repeat: body.would_repeat === undefined || body.would_repeat === null ? null : (bool(body.would_repeat) ? 1 : 0),
            note: body.note ? String(body.note).slice(0, 500) : null
        }
    };
}

// What produced this version of the numbers. Camera-assisted wins over the
// method because it means an estimate was compared with the typed numbers.
function versionSource(sheet) {
    const ai = sheet.estimates && sheet.estimates.dimensions ? sheet.estimates.dimensions : null;
    if (ai && Object.keys(ai).length > 0) return 'camera_assisted';
    return sheet.method === 'garment' ? 'garment' : 'tape';
}

module.exports = {
    UNIT,
    STEP,
    TOLERANCE_CM,
    MAX_CM,
    METHODS,
    FIT_OPTIONS,
    FIT_LABELS,
    GARMENTS,
    GARMENT_ORDER,
    garmentOrNull,
    garmentList,
    CONFIDENCE,
    CONFIDENCE_LABELS,
    confidenceForField,
    confidenceForSheet,
    FEEDBACK_RESULTS,
    FEEDBACK_LABELS,
    validateFeedback,
    versionSource
};
