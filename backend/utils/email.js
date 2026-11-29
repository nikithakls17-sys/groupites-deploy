// Sends emails through Brevo's API (free plan: 300 a day). Needs BREVO_API_KEY and EMAIL_FROM
// (a sender address verified in Brevo). Without a key, on a laptop the email is printed in the
// backend console instead so verification still works in development; on Render it's an error.
const TIMEOUT_MS = 10000;

const isConfigured = () => Boolean(process.env.BREVO_API_KEY && process.env.EMAIL_FROM);

// -> 'email' when sent, 'console' when printed (development only). Throws if it couldn't send.
async function sendEmail({ to, subject, text, html }) {
  if (!isConfigured()) {
    if (process.env.RENDER || process.env.NODE_ENV === 'production') {
      throw new Error('Email is not set up (BREVO_API_KEY / EMAIL_FROM missing)');
    }
    console.log(`\n[email not set up - development copy]\nTo: ${to}\nSubject: ${subject}\n${text}\n`);
    return 'console';
  }

  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': process.env.BREVO_API_KEY, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      sender: { email: process.env.EMAIL_FROM, name: 'Groupites' },
      to: [{ email: to }],
      subject,
      textContent: text,
      htmlContent: html,
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const data = await res.json().catch(() => ({}));
  // Only the recipient's domain goes in the log, never the whole address
  const where = `…@${String(to).split('@')[1] || '?'}`;
  if (!res.ok) {
    console.error(`Brevo refused the email to ${where} (${res.status} ${data.code || ''}): ${data.message || 'no details'}`);
    throw new Error(`Brevo refused the email (${res.status}): ${data.message || 'no details'}`);
  }
  console.log(`Brevo accepted the email to ${where} (${res.status}, messageId ${data.messageId || 'none'})`);
  return 'email';
}

// The logo at the top of every email: the stick-figure lineup (a PNG served by the frontend,
// since Gmail doesn't show SVG) and the name. Without a frontend address only the name shows.
function emailHeader() {
  const site = (process.env.CLIENT_ORIGINS || '').split(',')[0].trim().replace(/\/+$/, '');
  const img = site
    ? `<td style="padding-right:10px"><img src="${site}/logo-email.png" width="72" height="48" alt="" style="display:block;border:0" /></td>`
    : '';
  return (
    `<table role="presentation" cellpadding="0" cellspacing="0" style="margin-bottom:20px"><tr>${img}` +
    `<td style="font-family:Montserrat,Arial,sans-serif;font-size:26px;font-weight:700;letter-spacing:-0.5px;color:#6b2717">Groupites</td>` +
    `</tr></table>`
  );
}

// Wraps an email's content in the brand frame (cream card, logo on top)
function brandHtml(body) {
  return (
    `<div style="background:#f3ebdd;padding:24px 12px;font-family:Arial,sans-serif;color:#442c1b">` +
    `<div style="max-width:520px;margin:0 auto;background:#faf6ef;border:1px solid #e0d0b6;border-radius:16px;padding:24px">` +
    `${emailHeader()}${body}</div></div>`
  );
}

function sendVerificationCode(to, code, university, minutes = 10) {
  return sendEmail({
    to,
    subject: `${code} is your Groupites verification code`,
    text:
      `Your Groupites verification code is ${code}.\n\n` +
      `Enter it in Groupites within ${minutes} minutes to confirm you're a student at ${university}.\n` +
      "If you didn't sign up for Groupites, you can ignore this email.",
    html: brandHtml(
      `<p>Your Groupites verification code is:</p>` +
      `<p style="font-size:28px;font-weight:bold;letter-spacing:6px">${code}</p>` +
      `<p>Enter it in Groupites within ${minutes} minutes to confirm you're a student at ` +
      `${university.replace(/[<>&"]/g, '')}.</p>` +
      `<p style="color:#666">If you didn't sign up for Groupites, you can ignore this email.</p>`
    ),
  });
}

module.exports = { sendEmail, sendVerificationCode, isConfigured, brandHtml };
