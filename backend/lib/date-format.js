// The same formatter the pages use, so a date cannot read one way in an email and
// another way on the page that sent it. Vercel bundles LUMINA/ with the function
// (see includeFiles in vercel.json), so this is the real file, not a copy.
module.exports = require('../../LUMINA/assets/js/date-format.js');
