import { Bell, CalendarDays, MapPin, Sparkles } from 'lucide-react';

export function HeroCalendar() {
  return (
    <div className="hero-scene" aria-hidden="true">
      <div className="hero-scene-glow" />
      <div className="hero-calendar">
        <div className="hero-calendar-top">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15"><CalendarDays className="h-5 w-5" /></span>
            <div><p className="text-[10px] font-bold uppercase tracking-[0.2em] text-blue-100">Your campus</p><p className="text-sm font-bold">All in one place</p></div>
          </div>
          <Sparkles className="h-5 w-5 text-teal-200" />
        </div>
        <div className="hero-calendar-body">
          <div className="flex items-center justify-between"><span className="text-xs font-bold uppercase tracking-[0.16em] text-slate-400">Campus calendar</span><span className="rounded-full bg-teal-50 px-2.5 py-1 text-[10px] font-bold text-teal-700">NSUK</span></div>
          <div className="mt-5 grid grid-cols-7 gap-2 text-center text-[10px] font-bold text-slate-400">
            {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((day, i) => <span key={i}>{day}</span>)}
          </div>
          <div className="mt-3 grid grid-cols-7 gap-2 text-center text-xs font-semibold text-slate-600">
            {Array.from({ length: 21 }, (_, i) => <span key={i} className={`flex aspect-square items-center justify-center rounded-lg ${i === 11 ? 'bg-blue-600 text-white shadow-lg shadow-blue-600/30' : i === 16 ? 'bg-teal-50 text-teal-700' : ''}`}>{i + 1}</span>)}
          </div>
          <div className="mt-5 flex items-center gap-3 rounded-xl bg-slate-50 p-3"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-100 text-blue-600"><MapPin className="h-4 w-4" /></span><div><p className="text-xs font-bold text-slate-800">Find your next event</p><p className="mt-0.5 text-[10px] text-slate-500">Discover what is happening on campus</p></div></div>
        </div>
      </div>
      <div className="hero-floating-badge"><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-100 text-teal-700"><Bell className="h-4 w-4" /></span><span><strong className="block text-xs text-slate-800">Stay in the loop</strong><span className="text-[10px] text-slate-500">Your campus, connected</span></span></div>
      <div className="hero-orbit hero-orbit-one" />
      <div className="hero-orbit hero-orbit-two" />
    </div>
  );
}
