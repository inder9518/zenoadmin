import React, { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { EventItem, PhotoItem, AboutProfile, ContactMessage, SiteSettings, AppUser } from './types';
import { INITIAL_ABOUT, INITIAL_SETTINGS } from './data/initialData';
import {
  fetchEvents,
  fetchPhotos,
  fetchAbout,
  fetchMessages,
  fetchSiteSettings,
  subscribeToEvents,
  subscribeToPhotos,
  subscribeToSiteSettings,
  subscribeToAbout,
  subscribeToMessages,
  getLocalEvents,
  getLocalPhotos,
  getLocalAbout,
  getLocalSettings,
} from './services/cloudflareDb';
import { AdminPanel } from './components/AdminPanel';
import { AmbientBackground } from './components/AmbientBackground';
import { Shield, ExternalLink, Sparkles, Aperture, Image as ImageIcon, Gem, Camera, LogOut } from 'lucide-react';
import { getPublicGalleryBaseUrl } from './config/api';

export default function App() {
  const [events, setEvents] = useState<EventItem[]>(() => getLocalEvents());
  const [photos, setPhotos] = useState<PhotoItem[]>([]);
  const [about, setAbout] = useState<AboutProfile>(() => getLocalAbout());
  const [messages, setMessages] = useState<ContactMessage[]>([]);
  const [siteSettings, setSiteSettings] = useState<SiteSettings>(() => getLocalSettings());

  const [isAdminLoggedIn, setIsAdminLoggedIn] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem('lumina_admin_session') === 'true';
    } catch {
      return false;
    }
  });

  const [loggedInUploader, setLoggedInUploader] = useState<AppUser | null>(() => {
    try {
      const saved = sessionStorage.getItem('lumina_uploader_user_v2');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  const [loading, setLoading] = useState<boolean>(true);

  // Refresh state from Cloudflare D1 (with IndexedDB cache; forceRefresh when user triggers changes)
  const refreshData = useCallback(async (forceRefresh = true) => {
    try {
      const tasks: Promise<any>[] = [
        fetchEvents(forceRefresh),
        fetchAbout(forceRefresh),
        fetchSiteSettings(forceRefresh),
      ];
      if (isAdminLoggedIn || loggedInUploader) {
        tasks.push(fetchMessages());
      }
      const results = await Promise.all(tasks);
      if (results[0]) setEvents(results[0]);
      if (results[1]) setAbout(results[1]);
      if (results[2]) setSiteSettings(results[2]);
      if (results[3]) setMessages(results[3]);
    } catch (err) {
      console.warn('[Admin] Data refresh notice:', err);
    } finally {
      setLoading(false);
    }
  }, [isAdminLoggedIn, loggedInUploader]);

  // Initial cached load + Cross-Tab D1 Sync Listeners (Zero continuous polling!)
  useEffect(() => {
    refreshData(false);

    const unsubEvents = subscribeToEvents(newEvents => {
      setEvents(newEvents);
      setLoading(false);
    });
    const unsubSettings = subscribeToSiteSettings(newSettings => {
      setSiteSettings(newSettings);
    });
    const unsubAbout = subscribeToAbout(newAbout => {
      setAbout(newAbout);
    });

    let unsubPhotos: (() => void) | undefined;
    let unsubMessages: (() => void) | undefined;
    if (isAdminLoggedIn || loggedInUploader) {
      unsubPhotos = subscribeToPhotos(newPhotos => {
        setPhotos(newPhotos);
      });
      unsubMessages = subscribeToMessages(newMessages => {
        setMessages(newMessages);
      });
    }

    return () => {
      try {
        unsubEvents?.();
        unsubPhotos?.();
        unsubSettings?.();
        unsubAbout?.();
        unsubMessages?.();
      } catch {}
    };
  }, [refreshData, isAdminLoggedIn, loggedInUploader]);

  const handleSetAdminLoggedIn = (status: boolean) => {
    setIsAdminLoggedIn(status);
    try {
      if (status) {
        sessionStorage.setItem('lumina_admin_session', 'true');
      } else {
        sessionStorage.removeItem('lumina_admin_session');
      }
    } catch {}
  };

  const handleLogoutAdmin = () => {
    setIsAdminLoggedIn(false);
    try {
      sessionStorage.removeItem('lumina_admin_session');
    } catch {}
  };

  const handleLogoutUploader = () => {
    setLoggedInUploader(null);
    try {
      sessionStorage.removeItem('lumina_uploader_user_v2');
    } catch {}
  };

  // URL to the public gallery site
  const publicGalleryUrl = getPublicGalleryBaseUrl();

  return (
    <div className="min-h-screen text-slate-800 flex flex-col relative font-sans selection:bg-sky-500/20 selection:text-sky-900">
      <AmbientBackground />

      {/* Top Admin Header Bar */}
      <header className="sticky top-0 z-50 w-full pt-2 sm:pt-3 pb-2 px-3 sm:px-8 xl:px-12 max-w-7xl xl:max-w-none mx-auto transition-all">
        <div className="liquid-glass-nav rounded-2xl px-4 sm:px-7 py-3 flex items-center justify-between gap-3 sm:gap-4 shadow-sm border border-white/80 bg-white/70 backdrop-blur-xl">
          {/* Studio Brand / Logo */}
          <div className="flex items-center gap-3">
            {siteSettings.logoUrl ? (
              <>
                <div className="w-10 h-10 rounded-xl overflow-hidden bg-white/90 border border-white flex items-center justify-center shadow-xs shrink-0">
                  <img
                    src={siteSettings.logoUrl}
                    alt={siteSettings.siteName}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-display font-bold text-base sm:text-lg tracking-tight text-slate-900 block leading-tight">
                      {siteSettings.siteName || 'Photography Studio'}
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold tracking-wider uppercase bg-sky-500/15 text-sky-800 border border-sky-300">
                      Control Panel
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 font-medium hidden sm:block">
                    Studio Management, Albums, Photos & Cloudflare R2
                  </p>
                </div>
              </>
            ) : (
              <div className="flex items-center gap-3">
                <img
                  src="/logo.png"
                  alt={siteSettings.siteName || 'ZenoGallery Photography'}
                  className="h-9 sm:h-10 w-auto object-contain shrink-0"
                />
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold tracking-wider uppercase bg-sky-500/15 text-sky-800 border border-sky-300">
                  Control Panel
                </span>
              </div>
            )}
          </div>

          {/* Header Action Buttons */}
          <div className="flex items-center gap-2 sm:gap-3">
            {/* View Public Site Link */}
            {publicGalleryUrl && (
              <a
                href={publicGalleryUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-white/80 hover:bg-white text-slate-700 hover:text-sky-900 border border-slate-200/80 shadow-2xs transition-all hover:scale-[1.02]"
                title="Open Public Gallery in new tab"
              >
                <ExternalLink className="w-3.5 h-3.5 text-sky-600" />
                <span>View Public Site</span>
              </a>
            )}

            {/* Admin Status & Logout */}
            {isAdminLoggedIn && (
              <div className="flex items-center gap-2">
                <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/15 border border-emerald-400/50 text-emerald-900 text-xs font-bold shadow-2xs">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  <Shield className="w-3.5 h-3.5 text-emerald-700" />
                  <span className="hidden sm:inline">Master Admin</span>
                </div>
                <button
                  type="button"
                  onClick={handleLogoutAdmin}
                  className="flex items-center gap-1 px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-semibold bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 shadow-2xs transition-all cursor-pointer"
                  title="Logout Master Admin"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Logout</span>
                </button>
              </div>
            )}

            {/* Staff Uploader Status & Logout */}
            {loggedInUploader && !isAdminLoggedIn && (
              <div className="flex items-center gap-2">
                <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-violet-500/15 border border-violet-400/50 text-violet-900 text-xs font-bold shadow-2xs">
                  <span className="w-2 h-2 rounded-full bg-violet-500 animate-pulse" />
                  <span className="truncate max-w-[120px]">{loggedInUploader.displayName}</span>
                </div>
                <button
                  type="button"
                  onClick={handleLogoutUploader}
                  className="flex items-center gap-1 px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-semibold bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 shadow-2xs transition-all cursor-pointer"
                  title="Logout Staff Account"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Logout</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Main Admin Panel View */}
      <main className="flex-1 w-full max-w-7xl xl:max-w-none mx-auto px-3 sm:px-8 xl:px-12 py-4 sm:py-6">
        <AdminPanel
          events={events}
          photos={photos}
          about={about}
          messages={messages}
          siteSettings={siteSettings}
          onEventsChange={refreshData}
          onPhotosChange={refreshData}
          onAboutChange={refreshData}
          onMessagesChange={refreshData}
          onSettingsChange={refreshData}
          isAdminLoggedIn={isAdminLoggedIn}
          setIsAdminLoggedIn={handleSetAdminLoggedIn}
          loggedInUploader={loggedInUploader}
          setLoggedInUploader={setLoggedInUploader}
          onLogoutAdmin={handleLogoutAdmin}
          onLogoutUploader={handleLogoutUploader}
        />
      </main>

      {/* Admin Footer */}
      <footer className="w-full max-w-7xl xl:max-w-none mx-auto px-3 sm:px-8 xl:px-12 py-4 text-center text-xs text-slate-400">
        <span>Studio Control Center · Authenticated Management Panel</span>
      </footer>
    </div>
  );
}
