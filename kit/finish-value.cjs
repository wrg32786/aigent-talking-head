// Compare and describe authored finishes without changing their render parameters.
// In: a finish name, list, or object with parameters
// Out: value equality or a readable finish description
const {isDeepStrictEqual} = require('node:util');
const same = (a,b) => isDeepStrictEqual(a || 'none', b || 'none');
function describe(value) {
  if (Array.isArray(value)) return value.map(describe).join(', ');
  if (!value || typeof value !== 'object') return String(value ?? 'none');
  return Object.entries(value).map(([name,params]) => {
    const details = params && typeof params === 'object' ? Object.entries(params).map(([k,v]) => k+' '+describe(v)).join(', ') : '';
    return details ? name+' ('+details+')' : name;
  }).join(', ');
}
module.exports = {same,describe};
