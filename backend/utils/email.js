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
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(`Brevo refused the email (${res.status}): ${data.message || 'no details'}`);
  }
  return 'email';
}

function sendVerificationCode(to, code, university) {
  const minutes = 15;
  return sendEmail({
    to,
    subject: `${code} is your Groupites verification code`,
    text:
      `Your Groupites verification code is ${code}.\n\n` +
      `Enter it in Groupites within ${minutes} minutes to confirm you're a student at ${university}.\n` +
      "If you didn't sign up for Groupites, you can ignore this email.",
    html:
      `<p>Your Groupites verification code is:</p>` +
      `<p style="font-size:28px;font-weight:bold;letter-spacing:6px">${code}</p>` +
      `<p>Enter it in Groupites within ${minutes} minutes to confirm you're a student at ` +
      `${university.replace(/[<>&"]/g, '')}.</p>` +
      `<p style="color:#666">If you didn't sign up for Groupites, you can ignore this email.</p>`,
  });
}

module.exports = { sendEmail, sendVerificationCode, isConfigured };
