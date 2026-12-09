import React, { useState, useSyncExternalStore } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Bell, Bookmark, CalendarDays, Compass, Search, Ticket, User as UserIcon } from 'lucide-react';
import { useAuth } from '../lib/AuthContext';
import { db } from '../lib/storage';
import type { Registration } from '../lib/types';
import { DashboardLayout, type DashboardNavItem } from '../components/DashboardLayout';
import { DigitalTicketModal } from '../components/DigitalTicketModal';

type Tab = 'dashboard' | 'registrations' | 'bookmarks' | 'notifications' | 'profile';

export const StudentDashboard: React.FC = () => {
  const { currentUser, unreadCount } = useAuth();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const initialTab = searchParams.get('tab');
  const [activeTab, setActiveTab] = useState<Tab>(initialTab === 'registrations' || initialTab === 'bookmarks' || initialTab === 'notifications' || initialTab === 'profile' ? initialTab : 'dashboard');
  const [selectedReg, setSelectedReg] = useState<Registration | null>(null);
  useSyncExternalStore(db.subscribeBookmarks, db.getBookmarkVersion, db.getBookmarkVersion);

  if (!currentUser) return null;

  const registrations = db.getUserRegistrations(currentUser.id).filter(registration => registration.status === 'CONFIRMED');
  const events = db.getEvents();
  const upcoming = events.filter(event => event.status === 'PUBLISHED' && new Date(event.startTime) > new Date()).sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime());
  const bookmarks = db.getBookmarks(currentUser.id);
  const saved = events.filter(event => bookmarks.some(bookmark => bookmark.eventId === event.id));
  const notifications = db.getInAppNotifications(currentUser.id);
  const navItems: DashboardNavItem[] = [
    { id: 'dashboard', label: 'Dashboard', icon: Compass },
    { id: 'explore', label: 'Explore events', icon: Search },
    { id: 'registrations', label: 'My registrations', icon: Ticket },
    { id: 'bookmarks', label: 'Saved events', icon: Bookmark },
    { id: 'notifications', label: 'Notifications', icon: Bell, badge: unreadCount || undefined },
    { id: 'profile', label: 'Profile', icon: UserIcon },
  ];
  const card = 'rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-navy-light/40 dark:bg-[#111A33]';
  const heading = 'font-bold text-slate-900 dark:text-white';
  const eventList = (items: typeof events) => items.length ? (
    <div className="flex flex-col gap-3">
      {items.map(event => (
        <Link key={event.id} to={`/events/${event.slug || event.id}`} className={`${card} flex flex-col gap-2 transition-colors hover:border-blue-400`}>
          <span className="text-xs font-semibold text-blue-700 dark:text-blue-300">{new Date(event.startTime).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: event.timezone || 'Africa/Lagos' })}</span>
          <span className={heading}>{event.title}</span>
          <span className="text-sm text-slate-500 dark:text-slate-400">{event.venueName || (event.format === 'ONLINE' ? 'Online event' : 'Venue to be announced')}</span>
        </Link>
      ))}
    </div>
  ) : <p className={`${card} text-sm text-slate-500 dark:text-slate-400`}>No events to show yet.</p>;

  return (
    <>
      <DashboardLayout title={`Hello, ${currentUser.name.split(' ')[0] || 'there'}`} subtitle="Your campus events at a glance." dateSubtitle={new Date().toLocaleDateString('en-GB', { dateStyle: 'full', timeZone: 'Africa/Lagos' })} activeTab={activeTab} onTabChange={id => id === 'explore' ? navigate('/explore') : setActiveTab(id as Tab)} navItems={navItems}>
        {activeTab === 'dashboard' && <div className="flex flex-col gap-6">
          <div className="grid gap-4 sm:grid-cols-3">
            {[[upcoming.length, 'Upcoming events', CalendarDays], [registrations.length, 'My registrations', Ticket], [saved.length, 'Saved events', Bookmark]].map(([count, label, Icon]) => {
              const StatIcon = Icon as typeof Ticket;
              return <div key={label as string} className={`${card} flex items-center gap-4`}><StatIcon className="h-6 w-6 text-blue-600 dark:text-blue-400" aria-hidden="true" /><div><span className="block text-2xl font-black text-slate-900 dark:text-white">{count as number}</span><span className="text-sm text-slate-600 dark:text-slate-300">{label as string}</span></div></div>;
            })}
          </div>
          <div className="grid items-start gap-6 lg:grid-cols-3">
            <section className="flex flex-col gap-4 lg:col-span-2"><div className="flex items-center justify-between"><h2 className={heading}>Upcoming events</h2><Link to="/explore" className="text-sm font-semibold text-blue-700 dark:text-blue-300">View all</Link></div>{eventList(upcoming.slice(0, 5))}</section>
            <section className={`${card} flex flex-col gap-4`}><div className="flex items-center justify-between"><h2 className={heading}>Recent notifications</h2><Link to="/notifications" className="text-sm font-semibold text-blue-700 dark:text-blue-300">View all</Link></div>{notifications.length ? notifications.slice(0, 4).map(notification => <div key={notification.id} className="flex flex-col gap-1"><span className={heading}>{notification.title}</span><p className="text-sm text-slate-600 dark:text-slate-300">{notification.message}</p></div>) : <p className="text-sm text-slate-500 dark:text-slate-400">No notifications yet.</p>}</section>
          </div>
        </div>}
        {activeTab === 'registrations' && <section className="flex flex-col gap-4"><h2 className={heading}>My registrations</h2>{registrations.length ? registrations.map(registration => <div key={registration.id} className={`${card} flex flex-wrap items-center justify-between gap-4`}><div><h3 className={heading}>{registration.event?.title || 'Event'}</h3><p className="text-sm text-slate-500 dark:text-slate-400">Reference: {registration.referenceCode}</p></div><button type="button" onClick={() => setSelectedReg(registration)} className="rounded-xl bg-blue-700 px-4 py-2 text-sm font-bold text-white">View ticket</button></div>) : <p className={`${card} text-sm text-slate-500 dark:text-slate-400`}>No active registrations yet. <Link className="font-semibold text-blue-700 dark:text-blue-300" to="/explore">Explore events</Link></p>}</section>}
        {activeTab === 'bookmarks' && <section className="flex flex-col gap-4"><h2 className={heading}>Saved events</h2>{!db.getBookmarkReady() ? <p className={`${card} text-sm text-slate-600 dark:text-slate-300`}>Loading saved events...</p> : db.getBookmarkLoadFailed() ? <p className={`${card} text-sm text-slate-600 dark:text-slate-300`}>Saved events could not be loaded. Please refresh and try again.</p> : eventList(saved)}</section>}
        {activeTab === 'notifications' && <section className={`${card} flex flex-col gap-4`}><h2 className={heading}>Notifications</h2>{notifications.length ? notifications.map(notification => <div key={notification.id} className="border-b border-slate-200 pb-3 dark:border-navy-light/40"><h3 className={heading}>{notification.title}</h3><p className="text-sm text-slate-600 dark:text-slate-300">{notification.message}</p><time className="text-xs text-slate-500" dateTime={notification.createdAt}>{new Date(notification.createdAt).toLocaleString('en-GB')}</time></div>) : <p className="text-sm text-slate-500 dark:text-slate-400">No notifications yet.</p>}<Link to="/notifications" className="text-sm font-semibold text-blue-700 dark:text-blue-300">Manage notifications</Link></section>}
        {activeTab === 'profile' && <section className={`${card} flex flex-col gap-3`}><h2 className={heading}>Profile details</h2><p className="text-sm text-slate-600 dark:text-slate-300">{currentUser.name} · {currentUser.email}</p><Link to="/profile" className="text-sm font-semibold text-blue-700 dark:text-blue-300">Manage profile</Link></section>}
      </DashboardLayout>
      {selectedReg && <DigitalTicketModal registration={selectedReg} isOpen onClose={() => setSelectedReg(null)} />}
    </>
  );
};
export default StudentDashboard;
