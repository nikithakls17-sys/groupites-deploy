import axios from 'axios';
import { authHeaders } from './auth';

// Where a notification leads, used by the Notifications page and the live pop-ups (toasts).
//   h = { onOpenMessage, onOpenPost, onOpenPlans, onOpenUniversity, onOpenConnections, onChanged }
export function openNotification(item, h) {
  if (item.type === 'message') {
    h.onOpenMessage?.({ id: item.userId, name: item.name, avatar: item.avatar });
  } else if (item.type === 'interested') {
    // Looking at the post counts as seeing who is interested
    axios.post('/api/notifications/seen', { kind: 'interested' }, { headers: authHeaders() }).finally(() => h.onChanged?.());
    h.onOpenPost?.({ id: item.postId, category: item.category });
  } else if (item.type === 'reminder' || item.type === 'plan_changed') {
    if (item.postId) h.onOpenPost?.({ id: item.postId, category: item.category });
    else h.onOpenPlans?.();
  } else if (item.type === 'campus_event' || item.type === 'calendar_connected') {
    h.onOpenUniversity?.();
  } else if (item.postId) {
    h.onOpenPost?.({ id: item.postId, category: item.category });
  } else {
    h.onOpenConnections?.();
  }
}
