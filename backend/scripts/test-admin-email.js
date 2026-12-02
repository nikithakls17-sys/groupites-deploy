// Admin by email keeps working after verification switches the login email:
// either the current email or the one from before verifying (emailBeforeVerify) can be in ADMIN_EMAILS.
process.env.ADMIN_EMAILS = ' Team@Gmail.com , lead@ucmo.edu ';
const { isAdmin } = require('../utils/admin');

let failed = 0;
const check = (ok, label) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}`);
  if (!ok) failed += 1;
};

check(isAdmin({ email: 'team@gmail.com', role: 'member' }), 'listed email is admin (any case, spaces ignored)');
check(isAdmin({ email: 'someone@ucmo.edu', emailBeforeVerify: 'team@gmail.com', role: 'member' }), 'still admin after verifying a university email that is not listed');
check(isAdmin({ email: 'lead@ucmo.edu', emailBeforeVerify: 'other@gmail.com', role: 'member' }), 'the verified university email being listed also counts');
check(isAdmin({ email: 'x@gmail.com', role: 'admin' }), 'role admin is always admin');
check(!isAdmin({ email: 'x@ucmo.edu', emailBeforeVerify: 'y@gmail.com', role: 'member' }), 'nobody else is');
check(!isAdmin(null), 'no user, no admin');

const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'utils', 'admin.js'), 'utf8');
check(/select\('email emailBeforeVerify role'\)/.test(src), 'the admin-only routes read both emails');

console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
process.exit(failed ? 1 : 0);
