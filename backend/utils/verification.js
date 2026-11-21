// University email verification: 6-digit codes, stored only as a keyed hash.
const crypto = require('node:crypto');
const User = require('../models/User');
const { universityForEmail, suggestUniversityEmails } = require('./universities');
const { sendVerificationCode } = require('./email');

const CODE_TTL_MS = 15 * 60 * 1000; // a code works for 15 minutes
const RESEND_AFTER_MS = 60 * 1000; // a new code at most once a minute
const MAX_ATTEMPTS = 5; // wrong guesses before the code stops working

const NOT_VERIFIED = {
  code: 'NOT_VERIFIED',
  message: 'Only verified students can create posts. Verify your university email in Settings.',
};

// Tied to the user and the server secret, so a leaked database doesn't reveal working codes
const hashCode = (userId, code) =>
  crypto.createHmac('sha256', process.env.JWT_SECRET || 'dev').update(`${userId}:${code}`).digest('hex');

const newCode = () => String(crypto.randomInt(0, 1000000)).padStart(6, '0');

// Makes a new code, saves its hash and emails it.
// otherEmail: verify a different university email than the one they signed up with. The code goes
// there, and their login email only changes to it once they enter the code (checkCode).
// -> { sent: 'email' | 'console', university, email } or { error, status }
async function sendCode(user, { otherEmail } = {}) {
  const target = otherEmail ? String(otherEmail).trim().toLowerCase() : user.email;
  const uni = universityForEmail(target);
  if (!uni) {
    const suggestions = suggestUniversityEmails(target);
    const message = otherEmail
      ? `${target} isn't from a university we know.${suggestions.length ? ` Did you mean ${suggestions[0]}?` : ''}`
      : "Your email isn't from a university we know, so it can't be verified.";
    return { status: 400, error: { code: 'NOT_UNIVERSITY_EMAIL', message, suggestions } };
  }
  if (user.verified) return { status: 409, error: { message: 'You are already verified.' } };
  if (target !== user.email && (await User.exists({ email: target }))) {
    return { status: 409, error: { code: 'EMAIL_TAKEN', message: 'Another account already uses that email.' } };
  }

  const last = user.verifyCode?.sentAt;
  if (last && Date.now() - new Date(last).getTime() < RESEND_AFTER_MS) {
    const wait = Math.ceil((RESEND_AFTER_MS - (Date.now() - new Date(last).getTime())) / 1000);
    return { status: 429, error: { message: `Please wait ${wait} seconds before asking for a new code.` } };
  }

  const code = newCode();
  await User.updateOne(
    { _id: user._id },
    {
      verifyCode: {
        hash: hashCode(user._id, code),
        expiresAt: new Date(Date.now() + CODE_TTL_MS),
        attempts: 0,
        sentAt: new Date(),
        ...(target !== user.email && { email: target }), // the new email, applied when the code is entered
      },
    }
  );
  try {
    return { sent: await sendVerificationCode(target, code, uni.name), university: uni.name, email: target };
  } catch (err) {
    console.error('Verification email failed:', err.message);
    // Let them ask again straight away
    await User.updateOne({ _id: user._id }, { $unset: { 'verifyCode.sentAt': 1 } });
    return { status: 502, error: { message: "We couldn't send the email right now. Please try again in a minute." } };
  }
}

// Checks a typed code. -> { university } on success, or { error, status }
async function checkCode(userId, code) {
  const user = await User.findById(userId).select('+verifyCode email verified');
  if (!user) return { status: 401, error: { message: 'User not found' } };
  if (user.verified) return { status: 409, error: { message: 'You are already verified.' } };
  const saved = user.verifyCode;
  if (!saved?.hash) return { status: 400, error: { message: 'Ask for a code first.' } };
  if (new Date(saved.expiresAt) < new Date()) return { status: 400, error: { code: 'CODE_EXPIRED', message: 'That code has expired. Ask for a new one.' } };
  if (saved.attempts >= MAX_ATTEMPTS) return { status: 429, error: { code: 'TOO_MANY_TRIES', message: 'Too many wrong tries. Ask for a new code.' } };

  const ok = crypto.timingSafeEqual(Buffer.from(hashCode(user._id, code)), Buffer.from(saved.hash));
  if (!ok) {
    await User.updateOne({ _id: user._id }, { $inc: { 'verifyCode.attempts': 1 } });
    const left = MAX_ATTEMPTS - saved.attempts - 1;
    return { status: 400, error: { code: 'WRONG_CODE', message: left > 0 ? `That code isn't right. ${left} tr${left === 1 ? 'y' : 'ies'} left.` : 'Too many wrong tries. Ask for a new code.' } };
  }

  // A different university email: it becomes their login email now, if nobody took it meanwhile
  const target = saved.email || user.email;
  if (saved.email && (await User.exists({ email: target, _id: { $ne: user._id } }))) {
    return { status: 409, error: { code: 'EMAIL_TAKEN', message: 'Another account already uses that email.' } };
  }

  // The university comes from the email, not from what they typed on their profile
  const uni = universityForEmail(target);
  try {
    await User.updateOne(
      { _id: user._id },
      { email: target, verified: true, verifiedAt: new Date(), university: uni.name, universityDomain: uni.domain, $unset: { verifyCode: 1 } }
    );
  } catch (err) {
    if (err.code === 11000) return { status: 409, error: { code: 'EMAIL_TAKEN', message: 'Another account already uses that email.' } };
    throw err;
  }
  return { university: uni.name, email: target };
}

// Route guard: only verified students get through (used for creating posts)
async function requireVerified(req, res, next) {
  try {
    const user = await User.findById(req.user.id).select('verified').lean();
    if (!user) return res.status(401).json({ message: 'User not found' });
    if (!user.verified) return res.status(403).json(NOT_VERIFIED);
    return next();
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: 'Could not check your account' });
  }
}

module.exports = { sendCode, checkCode, requireVerified, hashCode, NOT_VERIFIED, CODE_TTL_MS, MAX_ATTEMPTS };
