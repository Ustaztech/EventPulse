import React, { useState, useMemo, useEffect } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { 
  Search, 
  Calendar as CalendarIcon, 
  Grid, 
  MapPin, 
  X,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  RefreshCw,
  Users,
  Building,
  GraduationCap,
  Layers,
  Filter,
  LocateFixed,
  LoaderCircle
} from 'lucide-react';
import { db } from '../lib/storage';
import { EventCard } from '../components/EventCard';
import { CATEGORY_DEFINITIONS, NSUK_CAMPUSES } from '../lib/nsuk-data';
import { Event } from '../lib/types';

interface UserLocation {
  latitude: number;
  longitude: number;
}

const getDistanceKm = (from: UserLocation, to: UserLocation) => {
  const radians = (degrees: number) => (degrees * Math.PI) / 180;
  const latitudeDelta = radians(to.latitude - from.latitude);
  const longitudeDelta = radians(to.longitude - from.longitude);
  const value =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(radians(from.latitude)) *
      Math.cos(radians(to.latitude)) *
      Math.sin(longitudeDelta / 2) ** 2;

  return 6371 * 2 * Math.atan2(Math.sqrt(value), Math.sqrt(1 - value));
};

export const ExplorePage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();

  const searchQuery = searchParams.get('search') || '';
  const selectedCategory = searchParams.get('category') || 'all';
  const selectedDateOption = searchParams.get('dateOption') || 'any';
  const selectedCampus = searchParams.get('campus') || 'all';
  const selectedOrganizer = searchParams.get('organizer') || 'all';
  const selectedFormat = searchParams.get('format') || 'all';
  const selectedNearby = searchParams.get('nearby') || 'all';
  const activeView = searchParams.get('view') === 'calendar' ? 'calendar' : 'grid';
  const setFilter = (key: string, value: string, defaultValue: string) => {
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      if (value === defaultValue) next.delete(key);
      else next.set(key, value);
      return next;
    }, { replace: true });
  };
  const setSearchQuery = (value: string) => setFilter('search', value, '');
  const setSelectedCategory = (value: string) => setFilter('category', value, 'all');
  const setSelectedDateOption = (value: string) => setFilter('dateOption', value, 'any');
  const setSelectedCampus = (value: string) => setFilter('campus', value, 'all');
  const setSelectedOrganizer = (value: string) => setFilter('organizer', value, 'all');
  const setSelectedFormat = (value: string) => setFilter('format', value, 'all');
  const setSelectedNearby = (value: string) => setFilter('nearby', value, 'all');
  const setActiveView = (value: string) => setFilter('view', value, 'grid');
  const [selectedSort, setSelectedSort] = useState<'date-asc' | 'date-desc' | 'popular' | 'alpha' | 'distance'>('date-asc');

  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [eventsList, setEventsList] = useState<Event[]>(() => db.getEvents());
  const [userLocation, setUserLocation] = useState<UserLocation | null>(null);
  const [isLocating, setIsLocating] = useState(false);
  const [locationMessage, setLocationMessage] = useState('');
  const [nearbyRadiusKm, setNearbyRadiusKm] = useState(25);

  // Accordion toggle states
  const [catOpen, setCatOpen] = useState(true);
  const [dateOpen, setDateOpen] = useState(true);
  const [orgOpen, setOrgOpen] = useState(true);
  const [campusOpen, setCampusOpen] = useState(true);
  const [formatOpen, setFormatOpen] = useState(true);

  // Calendar State
  const [currentMonthDate, setCurrentMonthDate] = useState(new Date());

  const loadEvents = async () => {
    setIsLoading(true);
    const success = await db.syncFromBackend();
    setEventsList(db.getEvents());
    setLoadError(!success);
    setIsLoading(false);
  };

  const requestNearbyEvents = () => {
    if (userLocation) {
      setUserLocation(null);
      setSelectedSort((sort) => sort === 'distance' ? 'date-asc' : sort);
      setLocationMessage('Nearby location filtering is off.');
      return;
    }

    if (!navigator.geolocation) {
      setLocationMessage('Location access is not supported by this browser.');
      return;
    }

    setIsLocating(true);
    setLocationMessage('');
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setUserLocation({ latitude: coords.latitude, longitude: coords.longitude });
        setLocationMessage('Showing physical and hybrid events near your current location.');
        setIsLocating(false);
      },
      (error) => {
        setLocationMessage(
          error.code === error.PERMISSION_DENIED
            ? 'Location permission was denied. You can enable it in your browser settings.'
            : 'We could not get your location. Check your device settings and try again.'
        );
        setIsLocating(false);
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 }
    );
  };

  useEffect(() => {
    loadEvents();
  }, []);

  // Distinct Organisers List
  const uniqueOrganizers = useMemo(() => {
    const map = new Map<string, string>();
    eventsList.forEach(e => {
      if (e.organizerName) {
        map.set(e.organizerId, e.organizerName);
      }
    });
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [eventsList]);

  // Filtering & Sorting Pipeline
  const filteredEvents = useMemo(() => {
    const now = new Date();

    return eventsList
      .filter((evt) => {
        const startTime = new Date(evt.startTime);
        const endTime = new Date(evt.endTime);

        // Date option filtering
        if (selectedDateOption === 'today') {
          const today = new Date();
          if (startTime.toDateString() !== today.toDateString()) return false;
        } else if (selectedDateOption === 'this_week') {
          const nextWeek = new Date();
          nextWeek.setDate(nextWeek.getDate() + 7);
          if (startTime < now || startTime > nextWeek) return false;
        } else if (selectedDateOption === 'this_month') {
          if (startTime.getMonth() !== now.getMonth() || startTime.getFullYear() !== now.getFullYear()) return false;
        }

        // Keyword Search
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase().trim();
          const matchTitle = evt.title.toLowerCase().includes(q);
          const matchDesc = evt.description.toLowerCase().includes(q);
          const matchVenue = (evt.venueName || '').toLowerCase().includes(q);
          const matchOrganizer = (evt.organizerName || '').toLowerCase().includes(q);
          if (!matchTitle && !matchDesc && !matchVenue && !matchOrganizer) {
            return false;
          }
        }

        // Nearby location filter
        if (selectedNearby !== 'all') {
          const locationText = [evt.venueName, evt.campusArea, evt.address, evt.landmark]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          const matchesKeffi = locationText.includes('keffi') || locationText.includes('nsuk');
          const matchesNasarawa = locationText.includes('nasarawa') || matchesKeffi;
          if (selectedNearby === 'keffi' && !matchesKeffi) return false;
          if (selectedNearby === 'nasarawa' && !matchesNasarawa) return false;
        }

        if (userLocation) {
          if (evt.format === 'ONLINE' || evt.latitude == null || evt.longitude == null) return false;
          if (
            getDistanceKm(userLocation, { latitude: evt.latitude, longitude: evt.longitude }) >
            nearbyRadiusKm
          ) return false;
        }

        // Category Filter
        if (selectedCategory !== 'all') {
          if (evt.categoryId !== selectedCategory && evt.categorySlug !== selectedCategory) {
            return false;
          }
        }

        // Campus Filter
        if (selectedCampus !== 'all') {
          if (evt.campusArea !== selectedCampus) {
            return false;
          }
        }

        // Organiser Filter
        if (selectedOrganizer !== 'all') {
          if (evt.organizerId !== selectedOrganizer) {
            return false;
          }
        }

        // Format Filter
        if (selectedFormat !== 'all') {
          if (evt.format !== selectedFormat) {
            return false;
          }
        }

        return true;
      })
      .sort((a, b) => {
        if (selectedSort === 'distance' && userLocation) {
          const distanceA = a.latitude == null || a.longitude == null
            ? Number.POSITIVE_INFINITY
            : getDistanceKm(userLocation, { latitude: a.latitude, longitude: a.longitude });
          const distanceB = b.latitude == null || b.longitude == null
            ? Number.POSITIVE_INFINITY
            : getDistanceKm(userLocation, { latitude: b.latitude, longitude: b.longitude });
          return distanceA - distanceB;
        }
        if (selectedSort === 'date-asc') {
          return new Date(a.startTime).getTime() - new Date(b.startTime).getTime();
        }
        if (selectedSort === 'date-desc') {
          return new Date(b.startTime).getTime() - new Date(a.startTime).getTime();
        }
        if (selectedSort === 'popular') {
          return (b.registeredCount || 0) - (a.registeredCount || 0);
        }
        if (selectedSort === 'alpha') {
          return a.title.localeCompare(b.title);
        }
        return 0;
      });
  }, [
    eventsList,
    searchQuery,
    selectedCategory,
    selectedDateOption,
    selectedCampus,
    selectedOrganizer,
    selectedFormat,
    selectedNearby,
    selectedSort,
    userLocation,
    nearbyRadiusKm,
  ]);

  const clearFilters = () => {
    setSelectedSort('date-asc');
    setUserLocation(null);
    setLocationMessage('');
    setSearchParams({});
  };

  const hasActiveFilters = 
    Boolean(searchQuery) ||
    selectedCategory !== 'all' ||
    selectedDateOption !== 'any' ||
    selectedCampus !== 'all' ||
    selectedOrganizer !== 'all' ||
    selectedFormat !== 'all' ||
    selectedNearby !== 'all' ||
    userLocation !== null;

  // Calendar Helpers
  const currentYear = currentMonthDate.getFullYear();
  const currentMonth = currentMonthDate.getMonth();
  const daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();
  const firstDayIndex = new Date(currentYear, currentMonth, 1).getDay();

  const prevMonth = () => setCurrentMonthDate(new Date(currentYear, currentMonth - 1, 1));
  const nextMonth = () => setCurrentMonthDate(new Date(currentYear, currentMonth + 1, 1));
  const goToToday = () => setCurrentMonthDate(new Date());

  const categories = [
    { slug: 'all', name: 'All Categories' },
    ...CATEGORY_DEFINITIONS
  ];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6 pb-20">
      
      {/* Dual Column Layout matching Image 4 */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        
        {/* Left Filter Sidebar (3 cols) */}
        <aside className="order-2 space-y-5 lg:order-1 lg:col-span-3">
          <div className="bg-white dark:bg-[#111A33] rounded-2xl border border-slate-200/90 dark:border-navy-light/40 p-5 shadow-xs space-y-6">
            
            {/* Search Events input */}
            <div>
              <label htmlFor="sidebar-event-search" className="text-xs font-bold text-slate-900 dark:text-white block mb-2">
                Search Events
              </label>
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="sidebar-event-search"
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search for events, topics..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-navy-light/60 bg-white dark:bg-[#0B132B] text-slate-900 dark:text-white text-xs placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 transition-all"
                />
                {searchQuery && (
                  <button type="button" aria-label="Clear event search" onClick={() => setSearchQuery('')} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600">
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Category Filter */}
            <div className="border-t border-slate-100 dark:border-navy-light/40 pt-4">
              <button
                type="button"
                onClick={() => setCatOpen(!catOpen)}
                className="w-full flex items-center justify-between text-xs font-bold text-slate-900 dark:text-white mb-2"
              >
                <span>Category</span>
                {catOpen ? <ChevronUp className="w-3.5 h-3.5 text-slate-400" /> : <ChevronDown className="w-3.5 h-3.5 text-slate-400" />}
              </button>

              {catOpen && (
                <div className="space-y-1.5 pt-1">
                  {categories.map((c) => (
                    <label
                      key={c.slug}
                      className="flex items-center gap-2.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer hover:text-slate-900 dark:hover:text-white"
                    >
                      <input
                        type="radio"
                        name="category_filter"
                        checked={selectedCategory === c.slug}
                        onChange={() => setSelectedCategory(c.slug)}
                        className="w-3.5 h-3.5 text-blue-600 focus:ring-blue-500 rounded-full cursor-pointer"
                      />
                      <span>{c.name}</span>
                    </label>
                  ))}
                </div>
              )}
            </div>

            {/* Date Filter */}
            <div className="border-t border-slate-100 dark:border-navy-light/40 pt-4">
              <button
                type="button"
                onClick={() => setDateOpen(!dateOpen)}
                className="w-full flex items-center justify-between text-xs font-bold text-slate-900 dark:text-white mb-2"
              >
                <span>Date</span>
                {dateOpen ? <ChevronUp className="w-3.5 h-3.5 text-slate-400" /> : <ChevronDown className="w-3.5 h-3.5 text-slate-400" />}
              </button>

              {dateOpen && (
                <div className="space-y-1.5 pt-1">
                  {[
                    { id: 'any', label: 'Any Date' },
                    { id: 'today', label: 'Today' },
                    { id: 'this_week', label: 'This Week' },
                    { id: 'this_month', label: 'This Month' },
                  ].map((d) => (
                    <label
                      key={d.id}
                      className="flex items-center gap-2.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer hover:text-slate-900 dark:hover:text-white"
                    >
                      <input
                        type="radio"
                        name="date_filter"
                        checked={selectedDateOption === d.id}
                        onChange={() => setSelectedDateOption(d.id)}
                        className="w-3.5 h-3.5 text-blue-600 focus:ring-blue-500 rounded-full cursor-pointer"
                      />
                      <span>{d.label}</span>
                    </label>
                  ))}
                </div>
              )}
            </div>

            {/* Organiser Filter */}
            <div className="border-t border-slate-100 dark:border-navy-light/40 pt-4">
              <button
                type="button"
                onClick={() => setOrgOpen(!orgOpen)}
                className="w-full flex items-center justify-between text-xs font-bold text-slate-900 dark:text-white mb-2"
              >
                <span>Organiser</span>
                {orgOpen ? <ChevronUp className="w-3.5 h-3.5 text-slate-400" /> : <ChevronDown className="w-3.5 h-3.5 text-slate-400" />}
              </button>

              {orgOpen && (
                <div className="space-y-1.5 pt-1 max-h-40 overflow-y-auto">
                  <label className="flex items-center gap-2.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer hover:text-slate-900 dark:hover:text-white">
                    <input
                      type="radio"
                      name="org_filter"
                      checked={selectedOrganizer === 'all'}
                      onChange={() => setSelectedOrganizer('all')}
                      className="w-3.5 h-3.5 text-blue-600 focus:ring-blue-500 rounded-full cursor-pointer"
                    />
                    <span>All Organisers</span>
                  </label>
                  {uniqueOrganizers.map((org) => (
                    <label
                      key={org.id}
                      className="flex items-center gap-2.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer hover:text-slate-900 dark:hover:text-white truncate"
                    >
                      <input
                        type="radio"
                        name="org_filter"
                        checked={selectedOrganizer === org.id}
                        onChange={() => setSelectedOrganizer(org.id)}
                        className="w-3.5 h-3.5 text-blue-600 focus:ring-blue-500 rounded-full cursor-pointer"
                      />
                      <span className="truncate">{org.name}</span>
                    </label>
                  ))}
                </div>
              )}
            </div>

            {/* Format Filter */}
            <div className="border-t border-slate-100 dark:border-navy-light/40 pt-4">
              <button
                type="button"
                onClick={() => setFormatOpen(!formatOpen)}
                className="w-full flex items-center justify-between text-xs font-bold text-slate-900 dark:text-white mb-2"
              >
                <span>Format</span>
                {formatOpen ? <ChevronUp className="w-3.5 h-3.5 text-slate-400" /> : <ChevronDown className="w-3.5 h-3.5 text-slate-400" />}
              </button>

              {formatOpen && (
                <div className="space-y-1.5 pt-1">
                  {[
                    { id: 'all', label: 'All Formats' },
                    { id: 'PHYSICAL', label: 'Physical' },
                    { id: 'ONLINE', label: 'Virtual' },
                    { id: 'HYBRID', label: 'Hybrid' },
                  ].map((f) => (
                    <label
                      key={f.id}
                      className="flex items-center gap-2.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer hover:text-slate-900 dark:hover:text-white"
                    >
                      <input
                        type="radio"
                        name="format_filter"
                        checked={selectedFormat === f.id}
                        onChange={() => setSelectedFormat(f.id)}
                        className="w-3.5 h-3.5 text-blue-600 focus:ring-blue-500 rounded-full cursor-pointer"
                      />
                      <span>{f.label}</span>
                    </label>
                  ))}
                </div>
              )}
            </div>

            {/* Reset Button */}
            {hasActiveFilters && (
              <button
                onClick={clearFilters}
                className="w-full py-2 rounded-xl text-xs font-bold text-blue-600 dark:text-teal-300 hover:bg-blue-50 dark:hover:bg-navy-light/30 border border-blue-200 dark:border-navy-light transition-all"
              >
                Reset All Filters
              </button>
            )}

          </div>
        </aside>

        {/* Right Main Content Area (9 cols) */}
        <main className="order-1 space-y-6 lg:order-2 lg:col-span-9">
          
          {/* Main Title & Subtitle matching Image 4 */}
          <div>
            <h1 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white tracking-tight">
              Explore Campus Events
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
              Discover workshops, sports, cultural events and more.
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-2" role="group" aria-label="Filter events by nearby location">
              <span className="mr-1 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400">
                <MapPin className="h-3.5 w-3.5" aria-hidden="true" /> Nearby
              </span>
              {[
                { id: 'all', label: 'All locations' },
                { id: 'keffi', label: 'Keffi' },
                { id: 'nasarawa', label: 'Nasarawa State' },
              ].map((location) => (
                <button
                  key={location.id}
                  type="button"
                  aria-pressed={selectedNearby === location.id}
                  onClick={() => setSelectedNearby(location.id)}
                  className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
                    selectedNearby === location.id
                      ? 'border-blue-600 bg-blue-600 text-white dark:border-teal-400 dark:bg-teal-400 dark:text-navy'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-blue-300 dark:border-navy-light dark:bg-navy-light/30 dark:text-slate-300'
                  }`}
                >
                  {location.label}
                </button>
              ))}
              <button
                type="button"
                onClick={requestNearbyEvents}
                disabled={isLocating}
                aria-pressed={Boolean(userLocation)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors disabled:cursor-wait disabled:opacity-70 ${
                  userLocation
                    ? 'border-teal-600 bg-teal-600 text-white dark:border-teal-400 dark:bg-teal-400 dark:text-navy'
                    : 'border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 dark:border-teal-800 dark:bg-teal-950/40 dark:text-teal-200'
                }`}
              >
                {isLocating ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <LocateFixed className="h-3.5 w-3.5" aria-hidden="true" />}
                {isLocating ? 'Finding you…' : userLocation ? 'Nearby is on' : 'Use my location'}
              </button>
              {userLocation && (
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300">
                  <span className="sr-only">Search radius</span>
                  <select
                    value={nearbyRadiusKm}
                    onChange={(event) => setNearbyRadiusKm(Number(event.target.value))}
                    aria-label="Nearby event search radius"
                    className="rounded-full border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-navy-light dark:bg-[#0B132B] dark:text-slate-200"
                  >
                    {[5, 10, 25, 50].map((radius) => (
                      <option key={radius} value={radius}>{radius} km</option>
                    ))}
                  </select>
                </label>
              )}
            </div>
            {locationMessage && <p className="mt-2 text-xs text-slate-500 dark:text-slate-400" role="status">{locationMessage}</p>}
          </div>

          {/* Search, Sort, and View Controls matching Image 4 */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                aria-label="Search events"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search events, e.g. &quot;AI workshop&quot;, &quot;football&quot;, &quot;career&quot;..."
                className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 dark:border-navy-light/60 bg-white dark:bg-[#111A33] text-slate-900 dark:text-white text-xs sm:text-sm placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 shadow-xs"
              />
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              {/* Sort Dropdown */}
              <select
                value={selectedSort}
                onChange={(e) => setSelectedSort(e.target.value as any)}
                aria-label="Sort events"
                className="px-3 py-2.5 rounded-xl border border-slate-200 dark:border-navy-light/60 bg-white dark:bg-[#111A33] text-xs font-semibold text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-600 shadow-xs cursor-pointer"
              >
                <option value="date-asc">Date (Soonest)</option>
                <option value="date-desc">Date (Latest)</option>
                <option value="popular">Most Popular</option>
                <option value="alpha">Alphabetical</option>
                {userLocation && <option value="distance">Distance (Nearest)</option>}
              </select>

              {/* View Switcher: Grid vs Calendar */}
              <div className="flex items-center bg-slate-100 dark:bg-[#0B132B] p-1 rounded-xl border border-slate-200 dark:border-navy-light/60">
                <button
                  type="button"
                  onClick={() => setActiveView('grid')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
                    activeView === 'grid'
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                  }`}
                >
                  <Grid className="w-3.5 h-3.5" />
                  <span>Grid</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveView('calendar')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
                    activeView === 'calendar'
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                  }`}
                >
                  <CalendarIcon className="w-3.5 h-3.5" />
                  <span>Calendar</span>
                </button>
              </div>

              {/* Refresh */}
              <button
                type="button"
                onClick={loadEvents}
                disabled={isLoading}
                aria-label="Refresh events"
                className="p-2.5 rounded-xl border border-slate-200 dark:border-navy-light/60 bg-white dark:bg-[#111A33] text-slate-600 dark:text-slate-300 hover:bg-slate-50 shadow-xs"
              >
                <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          {loadError && (
            <div role="alert" className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
              Events could not be loaded. Please try refreshing.
            </div>
          )}
          <div className="text-xs font-bold text-slate-600 dark:text-slate-400" aria-live="polite">
            {isLoading ? 'Loading events…' : loadError && eventsList.length === 0 ? 'Events unavailable' : `${filteredEvents.length} ${filteredEvents.length === 1 ? 'event' : 'events'} found`}
          </div>

          {/* Grid View */}
          {!isLoading && !(loadError && eventsList.length === 0) && (activeView === 'grid' ? (
            <div>
              {filteredEvents.length === 0 ? (
                <div className="text-center py-16 bg-white dark:bg-[#111A33] rounded-3xl border border-slate-200/90 dark:border-navy-light/40 p-8 space-y-3">
                  <div className="w-12 h-12 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center mx-auto text-slate-400">
                    <Search className="w-6 h-6" />
                  </div>
                  <h3 className="text-base font-bold text-slate-800 dark:text-white">
                    {userLocation && eventsList.some((event) => event.format !== 'ONLINE' && (event.latitude == null || event.longitude == null))
                      ? 'No nearby events with mapped locations yet'
                      : 'No events matched your filters'}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
                    {userLocation && eventsList.some((event) => event.format !== 'ONLINE' && (event.latitude == null || event.longitude == null))
                      ? 'Nearby search needs event coordinates. Organizers can add a venue location when creating or editing an event.'
                      : 'Try adjusting your search criteria, clearing category filters, or selecting any date.'}
                  </p>
                  {hasActiveFilters && (
                    <button
                      onClick={clearFilters}
                      className="px-4 py-2 rounded-xl text-xs font-bold bg-blue-600 text-white hover:bg-blue-700 shadow-xs transition-all mt-2"
                    >
                      Clear Filters
                    </button>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {filteredEvents.map((evt) => (
                    <EventCard
                      key={evt.id}
                      event={evt}
                      distanceKm={userLocation && evt.latitude != null && evt.longitude != null
                        ? getDistanceKm(userLocation, { latitude: evt.latitude, longitude: evt.longitude })
                        : undefined}
                    />
                  ))}
                </div>
              )}
            </div>
          ) : (
            /* Calendar View */
            <div className="bg-white dark:bg-[#111A33] rounded-3xl border border-slate-200 dark:border-navy-light/40 p-6 shadow-sm space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h3 className="text-lg font-black text-slate-900 dark:text-white">
                    {currentMonthDate.toLocaleString('default', { month: 'long', year: 'numeric' })}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Campus events scheduled in WAT (UTC+1)</p>
                </div>
                <div className="flex items-center gap-2">
                  <button onClick={prevMonth} aria-label="Previous Month" className="p-2 rounded-xl border border-slate-200 dark:border-navy-light/60 hover:bg-slate-50 text-slate-700 dark:text-slate-200">
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button onClick={goToToday} className="px-3.5 py-1.5 rounded-xl text-xs font-bold border border-slate-200 dark:border-navy-light/60 hover:bg-slate-50 text-slate-700 dark:text-slate-200">
                    Today
                  </button>
                  <button onClick={nextMonth} aria-label="Next Month" className="p-2 rounded-xl border border-slate-200 dark:border-navy-light/60 hover:bg-slate-50 text-slate-700 dark:text-slate-200">
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-7 gap-2 text-center text-xs font-bold text-slate-400 uppercase">
                <span>Sun</span><span>Mon</span><span>Tue</span><span>Wed</span><span>Thu</span><span>Fri</span><span>Sat</span>
              </div>

              <div className="grid grid-cols-7 gap-2">
                {Array.from({ length: firstDayIndex }).map((_, i) => (
                  <div key={`empty-${i}`} className="min-h-[85px] rounded-xl bg-slate-50/50 dark:bg-slate-800/20" />
                ))}

                {Array.from({ length: daysInMonth }).map((_, i) => {
                  const day = i + 1;
                  const isToday = 
                    new Date().getDate() === day &&
                    new Date().getMonth() === currentMonth &&
                    new Date().getFullYear() === currentYear;

                  const dayEvents = filteredEvents.filter(e => {
                    const s = new Date(e.startTime);
                    return s.getDate() === day && s.getMonth() === currentMonth && s.getFullYear() === currentYear;
                  });

                  return (
                    <div
                      key={`day-${day}`}
                      className={`min-h-[85px] p-2 rounded-xl border transition-all flex flex-col justify-between ${
                        isToday
                          ? 'border-blue-600 bg-blue-50/30 dark:bg-blue-950/20 shadow-xs'
                          : 'border-slate-200 dark:border-navy-light/40 hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className={`text-xs font-bold ${isToday ? 'text-blue-600 dark:text-teal-300' : 'text-slate-700 dark:text-slate-300'}`}>
                          {day}
                        </span>
                        {dayEvents.length > 0 && <span className="w-2 h-2 rounded-full bg-blue-600" />}
                      </div>

                      <div className="space-y-1 mt-1 overflow-y-auto max-h-[50px]">
                        {dayEvents.map(evt => (
                          <Link
                            key={evt.id}
                            to={`/events/${evt.slug}`}
                            className="block p-1 rounded text-[10px] font-semibold bg-blue-50 dark:bg-navy-light/40 text-blue-700 dark:text-teal-300 hover:bg-blue-600 hover:text-white transition-all truncate"
                          >
                            {evt.title}
                          </Link>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}

        </main>
      </div>

    </div>
  );
};
export default ExplorePage;
