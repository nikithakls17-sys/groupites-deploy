import { useEffect, useState } from 'react';
import axios from 'axios';
import { Bell, CalendarCheck, ChevronRight, FileText, GraduationCap, Info, LogOut, MessageSquareHeart, Settings, ShieldCheck, Smile, Sparkles, Star, User, Users } from 'lucide-react';
import { openFeedback } from '../components/FeedbackButton';
import Avatar from '../components/Avatar';
import VerifiedBadge from '../components/VerifiedBadge';
import { ICON } from '../components/icons';
import { authHeaders } from '../utils/auth';

// Me tab: everything about me in one place. Each row opens the page it names.
// `links` comes from App.jsx so every page in this tab stays reachable from here.
// In this order: Profile, Skills, University, Notifications, then the rest
const ME_LINKS = [
  { page: 'profile', label: 'Profile', hint: 'Name, photo, bio and where you are', icon: User },
  { page: 'interests', label: 'Skills & Interests', hint: 'What you can do and what you like', icon: Sparkles },
  { page: 'myuniversity', label: 'University', hint: 'Verify your student email and link your campus events', icon: GraduationCap },
  { page: 'notifications', label: 'Notifications', hint: 'New messages, interest and more', icon: Bell, badge: 'notifications' },
  { page: 'myplans', label: 'My plans', hint: 'Everything you’re going to, with reminders', icon: CalendarCheck },
  { page: 'character', label: 'My character', hint: 'Your stick figure on the map, posts and chats', icon: Smile },
  { page: 'myposts', label: 'My posts', hint: 'Open posts and your archive', icon: FileText },
  { page: 'wishes', label: 'My wishes', hint: 'Things you want to do, saved for 30 days', icon: Star },
  { page: 'connections', label: 'Connections', hint: 'People you do things with, requests and suggestions', icon: Users, badge: 'connections' },
  { page: 'settings', label: 'Settings', hint: 'Verification, password, location and themes', icon: Settings },
];

export default function Me({ onOpen, badges = {}, isAdmin = false, onLogout, onUnauthorized, hidden = [] }) {
  const [me, setMe] = useState(null);

  useEffect(() => {
    let cancelled = false;
    axios
      .get('/api/users/me', { headers: authHeaders() })
      .then((res) => !cancelled && setMe(res.data))
      .catch((err) => {
        if (!cancelled && err.response?.status === 401) onUnauthorized?.();
      });
    return () => {
      cancelled = true;
    };
  }, [onUnauthorized]);

  const links = ME_LINKS.filter((l) => !hidden.includes(l.page));
  const row = 'flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-soft';

  return (
    <div className="min-h-screen bg-page px-4 py-12 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-2xl">
        <div className="flex items-center gap-4">
          <Avatar src={me?.avatar} name={me?.name} figure={me?.figure} className="h-16 w-16 text-2xl" />
          <div className="min-w-0">
            <h1 className="truncate text-ink">{me?.name || 'Me'}</h1>
            {me && <VerifiedBadge verified={me.verified} showUnverified />}
          </div>
        </div>

        <ul aria-label="Me" className="mt-8 divide-y divide-line overflow-hidden rounded-2xl bg-surface shadow-sm ring-1 ring-line">
          {links.map(({ page, label, hint, icon: Icon, badge }) => {
            const count = badge ? badges[badge] || 0 : 0;
            return (
              <li key={page}>
                <button type="button" onClick={() => onOpen(page)} className={row}>
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-soft text-primary">
                    <Icon {...ICON} size={18} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium text-ink">{label}</span>
                    <span className="block truncate text-sm text-muted">{hint}</span>
                  </span>
                  {count > 0 && (
                    <span aria-label={`${count} new`} className="rounded-full bg-accent px-2 py-0.5 text-xs font-semibold text-on-accent">
                      {count > 99 ? '99+' : count}
                    </span>
                  )}
                  <ChevronRight {...ICON} size={18} className="text-muted" />
                </button>
              </li>
            );
          })}
          <li>
            <button type="button" onClick={openFeedback} className={row}>
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-soft text-primary">
                <MessageSquareHeart {...ICON} size={18} />
              </span>
              <span className="flex-1">
                <span className="block font-medium text-ink">Send feedback</span>
                <span className="block text-sm text-muted">A one-minute survey: what works and what doesn’t</span>
              </span>
              <ChevronRight {...ICON} size={18} className="text-muted" />
            </button>
          </li>
          <li>
            <button type="button" onClick={() => onOpen('about')} className={row}>
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-soft text-primary">
                <Info {...ICON} size={18} />
              </span>
              <span className="flex-1">
                <span className="block font-medium text-ink">About Groupites</span>
                <span className="block text-sm text-muted">How it works, safety tips and questions</span>
              </span>
              <ChevronRight {...ICON} size={18} className="text-muted" />
            </button>
          </li>
          {isAdmin && (
            <li>
              <button type="button" onClick={() => onOpen('admin')} className={row}>
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-soft text-primary">
                  <ShieldCheck {...ICON} size={18} />
                </span>
                <span className="flex-1 font-medium text-ink">Admin</span>
                <ChevronRight {...ICON} size={18} className="text-muted" />
              </button>
            </li>
          )}
        </ul>

        <button
          type="button"
          onClick={onLogout}
          className="mt-6 flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium text-danger hover:bg-soft"
        >
          <LogOut {...ICON} size={18} />
          Log out
        </button>
      </div>
    </div>
  );
}
