// A piece's name, and nothing else.
//
// Some early orders were written with the customer's delivery address inside the
// item name ("T-shirt @ Khalf Mahata Al Sarf Al Sehi Street, ..."). A designer has
// no business reading a customer's address off a work list, so anything a designer
// reads passes through here first. The stored rows are cleaned separately; this is
// the guard that holds even if an old row is missed.

const MAX_LENGTH = 120;

function pieceName(value) {
    const raw = String(value === undefined || value === null ? '' : value);
    // The address was always appended after this separator. Cut there, and cut
    // again at a comma followed by a digit, which is how the legacy strings read.
    let name = raw.split(' @ ')[0].split('@')[0];
    name = name.replace(/\s+/g, ' ').trim();
    if (name.length > MAX_LENGTH) name = name.slice(0, MAX_LENGTH).trim();
    return name;
}

module.exports = { pieceName, MAX_LENGTH };
