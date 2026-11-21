import axios from 'axios';

// Asks the server for likely university emails when the domain looks like a typo
export async function fetchEmailSuggestions(email) {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email || '')) return [];
  try {
    const res = await axios.get('/api/auth/email-suggestions', { params: { email } });
    return res.data.suggestions || [];
  } catch {
    return [];
  }
}
