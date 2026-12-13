// The researched shortlist, kept apart from the route so the tests can read it
// without a database.
//
// Read on 12 December 2026 from each business's own posts mirrored on a directory, or
// from 140online, dalileg, fashyas, findglocal, gemlis or madeinegyptgate. No workshop
// was called, so no price, minimum or date here is a quote, and every one of them
// arrives unverified.

const SEED = [
    {
        business_name: 'Foru print home', area: 'Tanta',
        contact_phones: '01551189799, 01021783754',
        specialties: 'Robes, caps, scarves and uniforms. Advertises garment job-work for other businesses and printing for factories.',
        garment_categories: 'uniforms, robes, caps, scarves',
        min_order: 'Not published', turnaround: 'Not published', pricing_note: 'Not published',
        source_url: 'https://www.findglocal.com/EG/Tanta/107821738271030/',
        source_note: 'findglocal listing quoting its own posts',
        research_note: 'The closest thing to a one-off job shop in Tanta: it sells its sewing and printing to other businesses rather than only its own stock. Ask about the minimum first.'
    },
    {
        business_name: 'VicenDa-EGY', area: 'Tanta',
        contact_phones: '01120323917',
        specialties: 'T-shirts, printing, banners and brochures.',
        garment_categories: 't-shirts, printing',
        min_order: 'Not published', turnaround: 'Not published', pricing_note: 'Not published',
        source_url: 'https://www.gemlis.com/EG/Tanta/1751063698452849/VicenDa-EGY',
        source_note: 'gemlis listing mirroring its Facebook page',
        research_note: 'The only Tanta listing that names t-shirt making and printing together at small-shop scale, so one supplier for the blank and the print.'
    },
    {
        business_name: 'FIFA factory', area: 'Tanta',
        contact_phones: '01022623839',
        specialties: 'Sportswear: winter tees, shorts, team kits, sizes S to XL. Wholesale only, no retail.',
        garment_categories: 'sportswear, t-shirts',
        min_order: '12 pieces (one dozen)', turnaround: 'Not published', pricing_note: 'Not published',
        source_url: 'https://www.fashyas.com/EG/Tanta/214444001762802/',
        source_note: 'fashyas listing quoting its own post',
        research_note: 'States its minimum openly, the lowest stated minimum found in Gharbia. Sells to shops, so a single piece is unlikely and a dozen is the entry price.'
    },
    {
        business_name: 'Rock factory', area: 'Tanta, Sarbay',
        contact_phones: '01094058216, 01277337604, 01099727178',
        specialties: 'Tracksuits, trousers and t-shirts. Wholesale from one dozen at factory price. Ships inside and outside Egypt.',
        garment_categories: 't-shirts, tracksuits, trousers',
        min_order: '12 pieces (one dozen)', turnaround: 'Not published', pricing_note: 'Not published; sells wholesale at factory price',
        source_url: 'https://www.findglocal.com/EG/Tanta/101081812337067/',
        source_note: 'findglocal listing, numbers in its own posts',
        research_note: 'Same 12-piece entry as FIFA with a wider product range, and it already ships outside Tanta. Written for shopkeepers, so expect wholesale terms.'
    },
    {
        business_name: 'El-Hadaba', area: 'Tanta, end of El-Maahad St and Akhnaway',
        contact_phones: '01222233086, 01065645815',
        specialties: 'Garment manufacturing under its own brand (company Abnaa El-Shaer). Ships anywhere in Egypt.',
        garment_categories: 'ready-made garments',
        min_order: 'Not published', turnaround: 'Not published', pricing_note: 'Not published',
        source_url: 'https://www.fashyas.com/EG/Tanta/103022665510306/',
        source_note: 'fashyas listing',
        research_note: 'A manufacturer that runs its own brand, so patterns, sizing and finishing already exist in-house. Ask whether it takes outside orders at all.'
    },
    {
        business_name: 'Zahret El-Mahalla', area: 'Mahalla El-Kubra, 1 Sh. Madrasa El-Thanawiya Banin',
        contact_phones: '040-2223133, 01222241012, 040-2226728',
        specialties: 'Circular knitting and sewing: men\'s cotton knit, women\'s summer nightgowns, women\'s pyjamas.',
        garment_categories: 'knitwear, nightwear',
        min_order: 'Not published', turnaround: 'Not published', pricing_note: 'Not published',
        source_url: 'https://www.madeinegyptgate.com/factories/',
        source_note: 'madeinegyptgate factory entry',
        research_note: 'Knits and sews in one building, which is what a jersey t-shirt needs. Its range is nightwear, so the question is whether it will cut a tee pattern from someone else\'s spec.'
    },
    {
        business_name: 'El-Seginy', area: 'Mahalla El-Kubra, Sh. El-Maared',
        contact_phones: '01002721354, 01223988463, 040-2230299, 040-2245634',
        specialties: 'Men\'s and boys\' shirts.',
        garment_categories: 'shirts',
        min_order: 'Not published', turnaround: 'Not published', pricing_note: 'Not published',
        source_url: 'https://www.140online.com/Company.aspx?CompanyId=C352486',
        source_note: '140online directory',
        research_note: 'A shirt maker. A tee is a simpler cut than a shirt; ask whether it sews knit jersey, which behaves differently from woven cotton.'
    },
    {
        business_name: 'Heba', area: 'Mahalla El-Kubra, Sh. El-Amaawy, Abu Draa',
        contact_phones: '01006407202',
        specialties: 'Women\'s abayas and sportswear.',
        garment_categories: 'abayas, sportswear',
        min_order: 'Not published', turnaround: 'Not published', pricing_note: 'Not published',
        source_url: 'https://www.140online.com/Company.aspx?CompanyId=C29588',
        source_note: '140online directory',
        research_note: 'Sportswear is the nearest thing on this list to a jersey tee. One mobile number, so a single call settles it.'
    },
    {
        business_name: 'Saad Sport', area: 'Mahalla El-Kubra, Mahalla Abu Ali village',
        contact_phones: null,
        specialties: 'Sportswear, school uniforms, training suits and t-shirts. All sizes, printed to order.',
        garment_categories: 'sportswear, uniforms, t-shirts',
        min_order: 'Not published', turnaround: 'Advertises fast turnaround, no number given', pricing_note: 'Not published',
        source_url: 'https://infoeg.com/gharbia/page/298269',
        source_note: 'directory entry with an address and no phone',
        research_note: 'The only listing that names t-shirts, printing and all sizes in one line. No phone: needs a visit or a message through the directory.'
    },
    {
        business_name: 'Assal Textiles', area: 'Samannoud, Mahalla-Mansoura highway',
        contact_phones: '01003435378',
        specialties: 'Textiles, garments and circular knitting.',
        garment_categories: 'knitwear, garments',
        min_order: 'Not published', turnaround: 'Not published', pricing_note: 'Not published',
        source_url: 'https://140online.com/Company.aspx?CompanyId=C363639',
        source_note: '140online directory',
        research_note: 'Fabric and sewing under one roof, and by the look of the site the largest operation here. Size cuts both ways.'
    },
    {
        business_name: 'Mas Readymade Garments', area: 'Mansoura, 42 Sh. Omar Ibn El-Khattab, Tartir',
        contact_phones: '01001772285, 01225622376',
        specialties: 'Men\'s t-shirts, tracksuits and children\'s wear.',
        garment_categories: 't-shirts, tracksuits, childrenswear',
        min_order: 'Not published', turnaround: 'Not published', pricing_note: 'Not published',
        source_url: 'https://dalileg.com/factories/33238',
        source_note: 'dalileg directory',
        research_note: 'Names t-shirts as its own product, which none of the Tanta listings do. About an hour and a half from Tanta.'
    },
    {
        business_name: 'Karizma Fashion', area: 'Mansoura',
        contact_phones: null,
        specialties: 'Uniforms: polo and round-neck t-shirts, trousers, nursing and worker suits, lab coats.',
        garment_categories: 'uniforms, t-shirts',
        min_order: 'Not published', turnaround: 'Not published', pricing_note: 'Not published',
        source_url: 'https://www.fashyas.com/EG/Mansoura/101682096254569/',
        source_note: 'fashyas listing: city and a Facebook page, no phone',
        research_note: 'Uniform work means repeatable specs and a known size range, close to what a made-to-order tee needs.'
    },
    {
        business_name: 'Scandal factory', area: 'Tanta, 6 Sh. El-Sayed El-Gilany, off Hassan Afifi St',
        contact_phones: '01224072116, 040-3544041',
        specialties: 'Listed as a ready-made clothing factory. Product line not stated.',
        garment_categories: null,
        min_order: 'Not published', turnaround: 'Not published', pricing_note: 'Not published',
        source_url: 'https://140online.com/Company.aspx?CompanyId=NW5814',
        source_note: '140online directory',
        research_note: 'A full address and both a mobile and a landline. Nothing in the listing says what it sews, so treat the first call as a qualifying call.'
    },
    {
        business_name: 'Totex', area: 'Tanta, Sour Nadi Tanta',
        contact_phones: '040-9115521',
        specialties: 'Listed as ready-made clothing. Product line not stated.',
        garment_categories: null,
        min_order: 'Not published', turnaround: 'Not published', pricing_note: 'Not published',
        source_url: 'https://www.140online.com/Company.aspx?CompanyId=C22056',
        source_note: '140online directory',
        research_note: 'Landline only and a central Tanta address, which usually means a shop-front factory.'
    },
    {
        business_name: 'Steer', area: 'Tanta, Sh. El-Shahid Yousry, off Sh. El-Shahid Sami El-Galaa',
        contact_phones: '+201091041861',
        specialties: 'Clothing manufacturing and trading. Product line not stated.',
        garment_categories: null,
        min_order: 'Not published', turnaround: 'Not published', pricing_note: 'Not published',
        source_url: 'https://www.findglocal.com/EG/Tanta/105215221267310/',
        source_note: 'findglocal listing',
        research_note: 'Manufacturing and trading can mean either a workshop or a shop that buys in stock; the call tells you which.'
    },
    {
        business_name: 'Wholesale clothing factory', area: 'Tanta, Kobri Farouk',
        contact_phones: '01033928129',
        specialties: 'Wholesale clothing for shops and wholesale offices. Advertises job-work manufacturing. Ships inside and outside Egypt.',
        garment_categories: null,
        min_order: 'Wholesale only, quantity not published', turnaround: 'Not published', pricing_note: 'Not published',
        source_url: 'https://www.fashyas.com/EG/Tanta/439023985966972/',
        source_note: 'fashyas listing',
        research_note: 'Advertises job-work for other businesses, but states it sells wholesale only to shops. Ask whether an order placed through LUMINA counts as a shop.'
    }
];

module.exports = { SEED };
