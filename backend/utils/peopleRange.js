// Reads the optional "people needed" range (e.g. 10-15) from a request body.
// Returns { min, max } (each a whole number or null), or { error } when it isn't valid.
function readPeopleRange(body) {
  const toNum = (v) => (v === undefined || v === null || v === '' ? null : Number(v));
  const min = toNum(body.peopleNeededMin);
  const max = toNum(body.peopleNeededMax);
  for (const n of [min, max]) {
    if (n !== null && (!Number.isInteger(n) || n < 1 || n > 1000)) {
      return { error: 'People needed must be a whole number from 1 to 1000' };
    }
  }
  if (min !== null && max !== null && min > max) {
    return { error: "The smallest number of people can't be more than the largest" };
  }
  return { min, max };
}

module.exports = { readPeopleRange };