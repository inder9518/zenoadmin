import React, { useState, useEffect, useRef } from 'react';
import { EventItem, PhotoItem, AboutProfile, ContactMessage, SiteSettings, AppUser, EventAboutInfo, LinkGallery, LinkGalleryPhoto, AlbumItem, AlbumPhotographer } from '../types';
import {
  uploadPhotoToR2,
  uploadPhotoFast,
  uploadPhotosInParallel,
  deletePhotoFromR2,
  deletePhotosFromR2,
  checkR2Status,
  StorageStatus,
  scanR2Folder,
  R2FolderScanResult,
  ScannedR2Photo,
} from '../services/r2Storage';
import { formatBytes, generateThumbnailBlobFast, fileToBase64Fast, optimizeCoverImageFast } from '../services/imageOptimizer';
import { sortPhotosNewestFirst, sortEventsNewestFirst, getEventTimestamp } from '../utils/photoSorter';
import { getVersionedImageUrl } from '../utils/imageHelper';
import {
  saveEvent,
  deleteEvent,
  savePhoto,
  savePhotos,
  deletePhoto,
  deletePhotosBatch,
  saveAbout,
  saveSiteSettings,
  deleteMessage,
  markMessageAsRead,
  isCloudflareConfigured,
  verifyAdminPasscode,
  checkAdminSessionValid,
  saveAdminPasscode,
  fetchAdminPasscode,
  purgeAllDummyData,
  fetchUsers,
  saveUser,
  deleteUser,
  subscribeToUsers,
  verifyUploaderLogin,
  fetchLinkGalleries,
  fetchLinkGalleryById,
  saveLinkGallery,
  deleteLinkGallery,
  subscribeToLinkGalleries,
  getNextLinkGalleryNumericId,
  fetchAlbums,
  saveAlbum,
  deleteAlbum,
  subscribeToAlbums,
  getLocalAlbums,
  invalidateAdminCache,
  getAlbumShareUrl,
  getCanonicalAlbumId,
  fetchPhotos,
  fetchFaceIndexByEvent,
  saveFaceIndexBatch,
} from '../services/cloudflareDb';
import {
  Shield,
  Upload,
  Calendar,
  Image as ImageIcon,
  Folder,
  FolderDown,
  Edit3,
  Trash2,
  Filter,
  User,
  Mail,
  CheckCircle,
  AlertCircle,
  Cloud,
  FileCode,
  Lock,
  Unlock,
  Plus,
  RefreshCw,
  ExternalLink,
  Info,
  MapPin,
  X,
  XCircle,
  Settings,
  Sliders,
  Camera,
  Sparkles,
  Aperture,
  Gem,
  KeyRound,
  Zap,
  ShieldCheck,
  Eye,
  EyeOff,
  Phone,
  MessageCircle,
  Search,
  Users,
  UserPlus,
  Award,
  Instagram,
  UserCheck,
  UserX,
  LogOut,
  Share2,
  Link as LinkIcon,
  Copy,
  Check,
  FolderPlus,
  CheckSquare,
  Square,
  BookOpen,
  ChevronDown,
  ChevronUp,
  QrCode,
  Globe,
  ScanFace,
} from 'lucide-react';
import { QRCodeModal } from './QRCodeModal';
import { getApiUrl, getPublicGalleryBaseUrl, getPublicLinkGalleryShareUrl } from '../config/api';
import { ensureAdminFaceModelsLoaded, extractFaceDescriptorsFromFile, extractFaceDescriptorsFromUrl, scanPhotoQueuePipelined, type FastFaceScanItem } from '../services/faceSearch';

interface AdminPanelProps {
  events: EventItem[];
  photos: PhotoItem[];
  about: AboutProfile;
  messages: ContactMessage[];
  siteSettings: SiteSettings;
  onEventsChange: () => void;
  onPhotosChange: () => void;
  onAboutChange: () => void;
  onMessagesChange: () => void;
  onSettingsChange: () => void;
  isAdminLoggedIn: boolean;
  setIsAdminLoggedIn: (val: boolean) => void;
  loggedInUploader?: AppUser | null;
  setLoggedInUploader?: (val: AppUser | null) => void;
  onLogoutAdmin?: () => void;
  onLogoutUploader?: () => void;
}

interface DeleteTarget {
  type: 'photo' | 'event' | 'user' | 'message' | 'link_gallery' | 'album' | 'album_event';
  id: string;
  title: string;
  extra?: any;
}

export const AdminPanel: React.FC<AdminPanelProps> = ({
  events,
  photos,
  about,
  messages,
  siteSettings,
  onEventsChange,
  onPhotosChange,
  onAboutChange,
  onMessagesChange,
  onSettingsChange,
  isAdminLoggedIn,
  setIsAdminLoggedIn,
  loggedInUploader,
  setLoggedInUploader,
  onLogoutAdmin,
  onLogoutUploader,
}) => {
  const [passcode, setPasscode] = useState('');
  const [loginError, setLoginError] = useState('');
  const [loginChecking, setLoginChecking] = useState(false);

  // Automatically reset passcode input and verify live D1 passcode session whenever admin is logged in
  useEffect(() => {
    if (!isAdminLoggedIn) {
      setPasscode('');
      setLoginError('');
      return;
    }
    checkAdminSessionValid().then(valid => {
      if (!valid) {
        setIsAdminLoggedIn(false);
        setLoginError('Admin passcode was updated or session expired. Please sign in with the current passcode.');
      }
    }).catch(() => {});
  }, [isAdminLoggedIn]);
  const [activeAdminTab, setActiveAdminTab] = useState<'branding' | 'security' | 'albums' | 'events' | 'upload' | 'photos' | 'users' | 'link_galleries' | 'about' | 'contact' | 'messages' | 'setup'>('upload');
  const [adminCategoryFilter, setAdminCategoryFilter] = useState<'all' | 'galleries' | 'studio' | 'system'>('all');
  const [adminPhotoSearch, setAdminPhotoSearch] = useState('');
  const [adminPhotoEventFilter, setAdminPhotoEventFilter] = useState<string>('all');
  const [selectedPhotoIds, setSelectedPhotoIds] = useState<string[]>([]);
  const [adminEventSearch, setAdminEventSearch] = useState('');
  // User Feedback Message state (fixes TS2304)
  const [userFeedbackMsg, setUserFeedbackMsg] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  // Albums State
  const [albums, setAlbums] = useState<AlbumItem[]>(() => getLocalAlbums());
  const [albumTitle, setAlbumTitle] = useState('');
  const [albumPosterUrl, setAlbumPosterUrl] = useState('');
  const [albumDescription, setAlbumDescription] = useState('');
  const [albumDate, setAlbumDate] = useState('');
  const [editingAlbum, setEditingAlbum] = useState<AlbumItem | null>(null);
  const [albumPosterUploading, setAlbumPosterUploading] = useState(false);
  const [albumPosterUploadError, setAlbumPosterUploadError] = useState('');
  const [copiedAlbumId, setCopiedAlbumId] = useState<string | null>(null);
  const [expandedAlbumId, setExpandedAlbumId] = useState<string | null>(null);
  const [adminAlbumSearch, setAdminAlbumSearch] = useState('');
  const [eventAlbumId, setEventAlbumId] = useState('');
  const [eventShowOnMainSite, setEventShowOnMainSite] = useState(false);
  const [eventFaceSearchEnabled, setEventFaceSearchEnabled] = useState(false);
  const [eventAboutEnabled, setEventAboutEnabled] = useState(false);
  const [eventTeamEnabled, setEventTeamEnabled] = useState(false);
  const [albumFaceSearchEnabled, setAlbumFaceSearchEnabled] = useState(false);
  const [albumTeamEnabled, setAlbumTeamEnabled] = useState(false);
  const [scanningFaceTargetId, setScanningFaceTargetId] = useState<string | null>(null);
  const [scanningFaceTitle, setScanningFaceTitle] = useState('');
  const [faceScanProgressText, setFaceScanProgressText] = useState('');
  const [faceScanCancelling, setFaceScanCancelling] = useState(false);
  const [togglingFaceTargetId, setTogglingFaceTargetId] = useState<string | null>(null);
  const faceScanAbortControllerRef = useRef<AbortController | null>(null);
  const [albumEventModalTarget, setAlbumEventModalTarget] = useState<{ album: AlbumItem; editingEvent: EventItem | null } | null>(null);
  const [isAboutSectionExpanded, setIsAboutSectionExpanded] = useState(false);
  const [uploadCategoryType, setUploadCategoryType] = useState<'standard' | 'album'>('standard');
  const [uploadAlbumId, setUploadAlbumId] = useState<string>('');


  // Permanent Delete Modal State (Non-blocking liquid glass UI)
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const [deleteInProgress, setDeleteInProgress] = useState(false);

  // In-App Notification Toast
  const [adminToast, setAdminToast] = useState<{ text: string; type: 'success' | 'error' | 'info' } | null>(null);
  const showNotificationToast = (text: string, type: 'success' | 'error' | 'info' = 'success') => {
    setAdminToast({ text, type });
    setTimeout(() => setAdminToast(null), 4000);
  };

  const getAlbumForEvent = (ev?: EventItem | null): AlbumItem | undefined => {
    if (!ev?.albumId) return undefined;
    const evCanonical = getCanonicalAlbumId(ev.albumId);
    return albums.find(
      a => a.id === ev.albumId || a.id === `album-${ev.albumId}` || getCanonicalAlbumId(a.id) === evCanonical
    );
  };

  const handleToggleEventFaceSearch = async (ev: EventItem) => {
    if (togglingFaceTargetId === ev.id) return;
    setTogglingFaceTargetId(ev.id);
    const nextEnabled = !ev.faceSearchEnabled;
    try {
      const updatedEvent: EventItem = {
        ...ev,
        faceSearchEnabled: nextEnabled,
        updatedAt: new Date().toISOString(),
      };
      await saveEvent(updatedEvent);
      onEventsChange();
      if (nextEnabled) {
        const count = Math.max(Number(ev.photoCount) || 0, photos.filter(p => p.eventId === ev.id).length);
        const indexed = Number(ev.indexedFacesCount) || 0;
        if (count > 0 && indexed < count) {
          showNotificationToast(`Face Search ON for "${ev.title}". Click "Index Faces" to scan existing photos.`, 'info');
        } else {
          showNotificationToast(`Face Search enabled for "${ev.title}"!`, 'success');
        }
      } else {
        showNotificationToast(`Face Search turned OFF for "${ev.title}".`, 'info');
      }
    } catch (err: any) {
      showNotificationToast(err?.message || 'Failed to update Face Search setting.', 'error');
    } finally {
      setTogglingFaceTargetId(null);
    }
  };

  const handleToggleAlbumFaceSearch = async (alb: AlbumItem) => {
    if (togglingFaceTargetId === alb.id) return;
    setTogglingFaceTargetId(alb.id);
    const nextEnabled = !alb.faceSearchEnabled;
    const canonicalId = getCanonicalAlbumId(alb.id);
    try {
      const updatedAlbum: AlbumItem = {
        ...alb,
        id: canonicalId,
        faceSearchEnabled: nextEnabled,
        updatedAt: new Date().toISOString(),
      };
      await saveAlbum(updatedAlbum);
      setAlbums(prev => prev.map(a => (a.id === canonicalId || a.id === alb.id ? updatedAlbum : a)));
      if (nextEnabled) {
        showNotificationToast(`Face Search ON for "${alb.title}". Click "Index Faces" to scan existing album photos.`, 'info');
      } else {
        showNotificationToast(`Face Search turned OFF for "${alb.title}".`, 'info');
      }
    } catch (err: any) {
      showNotificationToast(err?.message || 'Failed to update album Face Search setting.', 'error');
    } finally {
      setTogglingFaceTargetId(null);
    }
  };

  const buildFastFaceScanUrls = (photo: { storageKey?: string; previewUrl?: string; url?: string; thumbnailUrl?: string }): string[] => {
    const candidates: string[] = [];
    const addUrl = (u?: string) => {
      if (!u) return;
      const resolved = getApiUrl(u);
      if (resolved && !candidates.includes(resolved)) candidates.push(resolved);
    };
    let storageKey = photo.storageKey || '';
    if (!storageKey && photo.url && photo.url.includes('key=')) {
      try {
        storageKey = decodeURIComponent(photo.url.split('key=')[1].split('&')[0]);
      } catch {}
    }
    if (storageKey) {
      addUrl(`/api/images?key=${encodeURIComponent(storageKey)}&w=640&q=75`);
    }
    addUrl(photo.previewUrl);
    addUrl(photo.thumbnailUrl);
    addUrl(photo.url);
    return candidates;
  };

  const handleCancelFaceScan = () => {
    if (!faceScanAbortControllerRef.current && !scanningFaceTargetId) return;
    setFaceScanCancelling(true);
    setFaceScanProgressText('Stopping & saving indexed photos...');
    try {
      faceScanAbortControllerRef.current?.abort();
    } catch {}
  };

  const handleScanFacesForEvents = async (targetId: string, targetTitle: string, targetEvents: EventItem[]) => {
    if (scanningFaceTargetId) {
      showNotificationToast('A face scan is already running. Click Cancel if you want to stop it.', 'info');
      return;
    }
    if (!targetEvents || targetEvents.length === 0) {
      showNotificationToast(`No events found inside "${targetTitle}" to scan.`, 'info');
      return;
    }

    const abortController = new AbortController();
    faceScanAbortControllerRef.current = abortController;
    setFaceScanCancelling(false);
    setScanningFaceTargetId(targetId);
    setScanningFaceTitle(targetTitle);
    setFaceScanProgressText(`Preparing photos for "${targetTitle}"...`);

    try {
      const eventResults = await Promise.all(
        targetEvents.map(async ev => {
          const [evPhotos, existingIndex] = await Promise.all([
            fetchPhotos(ev.id, true),
            fetchFaceIndexByEvent(ev.id),
          ]);
          return { ev, evPhotos, existingIndex };
        })
      );

      if (abortController.signal.aborted) {
        showNotificationToast(`Face indexing cancelled for "${targetTitle}".`, 'info');
        return;
      }

      const scanItems: FastFaceScanItem[] = [];
      for (const { ev, evPhotos, existingIndex } of eventResults) {
        const indexedIds = new Set(existingIndex.map(x => x.photoId));
        for (const p of evPhotos) {
          if (!indexedIds.has(p.id)) {
            scanItems.push({
              photoId: p.id,
              eventId: p.eventId || ev.id,
              urls: buildFastFaceScanUrls(p),
            });
          }
        }
      }

      if (scanItems.length === 0) {
        showNotificationToast(`All photos in "${targetTitle}" are already face-indexed!`, 'success');
        return;
      }

      const summary = await scanPhotoQueuePipelined(scanItems, {
        signal: abortController.signal,
        batchSize: 15,
        onStatus: msg => {
          if (!abortController.signal.aborted) setFaceScanProgressText(msg);
        },
        onProgress: (processedCount, totalCount) => {
          if (!abortController.signal.aborted) {
            setFaceScanProgressText(`Indexing faces: ${processedCount} / ${totalCount}...`);
          }
        },
        onBatchSave: saveFaceIndexBatch,
      });

      onEventsChange();
      if (summary.cancelled) {
        showNotificationToast(
          `Face indexing cancelled for "${targetTitle}": ${summary.processed} photo${summary.processed === 1 ? '' : 's'} saved (${summary.totalFacesDetected} face${summary.totalFacesDetected === 1 ? '' : 's'}).`,
          'info'
        );
      } else {
        showNotificationToast(
          `Face indexing complete for "${targetTitle}": ${summary.processed} photo${summary.processed === 1 ? '' : 's'} scanned, ${summary.totalFacesDetected} face${summary.totalFacesDetected === 1 ? '' : 's'} indexed!`,
          'success'
        );
      }
    } catch (err: any) {
      if (err?.name === 'AbortError' || abortController.signal.aborted) {
        onEventsChange();
        showNotificationToast(`Face indexing cancelled for "${targetTitle}".`, 'info');
      } else {
        showNotificationToast(err?.message || `Failed to index faces for "${targetTitle}".`, 'error');
      }
    } finally {
      faceScanAbortControllerRef.current = null;
      setFaceScanCancelling(false);
      setScanningFaceTargetId(null);
      setScanningFaceTitle('');
      setFaceScanProgressText('');
    }
  };

  const handleToggleLinkGalleryFaceSearch = async (gallery: LinkGallery) => {
    if (togglingFaceTargetId === gallery.id) return;
    setTogglingFaceTargetId(gallery.id);
    const nextEnabled = !gallery.faceSearchEnabled;
    try {
      const updatedGallery: LinkGallery = {
        ...gallery,
        faceSearchEnabled: nextEnabled,
        updatedAt: new Date().toISOString(),
      };
      setLinkGalleries(prev => prev.map(g => (g.id === gallery.id ? updatedGallery : g)));
      const savedGallery = await saveLinkGallery({ ...updatedGallery, mergeMode: 'metadata-only' });
      setLinkGalleries(prev => prev.map(g => (g.id === savedGallery.id ? savedGallery : g)));
      await loadLinkGalleriesList();
      if (nextEnabled) {
        const indexed = Number(gallery.indexedFacesCount) || 0;
        if (gallery.photos.length > 0 && indexed < gallery.photos.length) {
          showNotificationToast(`Face Search ON for "${gallery.title}". Click "Index Faces" to scan photos.`, 'info');
        } else {
          showNotificationToast(`Face Search enabled for "${gallery.title}"!`, 'success');
        }
      } else {
        showNotificationToast(`Face Search turned OFF for "${gallery.title}".`, 'info');
      }
    } catch (err: any) {
      showNotificationToast(err?.message || 'Failed to update Link Gallery Face Search.', 'error');
    } finally {
      setTogglingFaceTargetId(null);
    }
  };

  const handleScanFacesForLinkGallery = async (gallery: LinkGallery) => {
    if (scanningFaceTargetId) {
      showNotificationToast('A face scan is already running. Click Cancel if you want to stop it.', 'info');
      return;
    }
    if (!gallery.photos || gallery.photos.length === 0) {
      showNotificationToast(`No photos inside "${gallery.title}" to scan.`, 'info');
      return;
    }

    const abortController = new AbortController();
    faceScanAbortControllerRef.current = abortController;
    setFaceScanCancelling(false);
    setScanningFaceTargetId(gallery.id);
    setScanningFaceTitle(gallery.title);
    setFaceScanProgressText(`Checking "${gallery.title}"...`);
    try {
      const existingIndex = await fetchFaceIndexByEvent(gallery.id);
      if (abortController.signal.aborted) {
        showNotificationToast(`Face indexing cancelled for "${gallery.title}".`, 'info');
        return;
      }
      const indexedIds = new Set(existingIndex.map(x => x.photoId));
      const pendingPhotos = gallery.photos.filter(p => !indexedIds.has(p.id));
      if (pendingPhotos.length === 0) {
        showNotificationToast(`All photos in "${gallery.title}" are already face-indexed!`, 'success');
        return;
      }

      const scanItems: FastFaceScanItem[] = pendingPhotos.map(p => ({
        photoId: p.id,
        eventId: gallery.id,
        urls: buildFastFaceScanUrls(p),
      }));

      const summary = await scanPhotoQueuePipelined(scanItems, {
        signal: abortController.signal,
        batchSize: 15,
        onStatus: msg => {
          if (!abortController.signal.aborted) setFaceScanProgressText(msg);
        },
        onProgress: (processedCount, totalCount) => {
          if (!abortController.signal.aborted) {
            setFaceScanProgressText(`Indexing faces: ${processedCount} / ${totalCount}...`);
          }
        },
        onBatchSave: saveFaceIndexBatch,
      });

      await loadLinkGalleriesList();
      if (summary.cancelled) {
        showNotificationToast(
          `Face indexing cancelled for "${gallery.title}": ${summary.processed} photo${summary.processed === 1 ? '' : 's'} saved (${summary.totalFacesDetected} face${summary.totalFacesDetected === 1 ? '' : 's'}).`,
          'info'
        );
      } else {
        showNotificationToast(
          `Face indexing complete for "${gallery.title}": ${summary.processed} photo${summary.processed === 1 ? '' : 's'} scanned, ${summary.totalFacesDetected} face${summary.totalFacesDetected === 1 ? '' : 's'} indexed!`,
          'success'
        );
      }
    } catch (err: any) {
      if (err?.name === 'AbortError' || abortController.signal.aborted) {
        await loadLinkGalleriesList();
        showNotificationToast(`Face indexing cancelled for "${gallery.title}".`, 'info');
      } else {
        showNotificationToast(err?.message || `Failed to index faces for "${gallery.title}".`, 'error');
      }
    } finally {
      faceScanAbortControllerRef.current = null;
      setFaceScanCancelling(false);
      setScanningFaceTargetId(null);
      setScanningFaceTitle('');
      setFaceScanProgressText('');
    }
  };


  // Sync Albums from Firestore / local mirror
  useEffect(() => {
    fetchAlbums().then(res => {
      if (res) setAlbums(res);
    }).catch(console.warn);

    const unsubAlbums = subscribeToAlbums(liveAlbums => {
      setAlbums(liveAlbums);
    });

    const handleLocalAlbumsUpdate = (e: Event) => {
      const customEv = e as CustomEvent<AlbumItem[]>;
      if (Array.isArray(customEv?.detail)) {
        setAlbums(customEv.detail);
      }
    };

    window.addEventListener('studio_local_albums_updated', handleLocalAlbumsUpdate);

    return () => {
      unsubAlbums();
      window.removeEventListener('studio_local_albums_updated', handleLocalAlbumsUpdate);
    };
  }, []);

  // Team Uploader & User Accounts State
  const [users, setUsers] = useState<AppUser[]>([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [internalUploader, setInternalUploader] = useState<AppUser | null>(() => {
    try {
      const saved = sessionStorage.getItem('lumina_uploader_user_v2');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  const activeUploader = loggedInUploader !== undefined ? loggedInUploader : internalUploader;

  const handleSetCurrentUploader = (user: AppUser | null) => {
    setInternalUploader(user);
    setLoggedInUploader?.(user);
    if (user) {
      sessionStorage.setItem('lumina_uploader_user_v2', JSON.stringify(user));
    } else {
      sessionStorage.removeItem('lumina_uploader_user_v2');
    }
  };

  // Login Screen Mode: 'admin' (Security Passcode) vs 'uploader' (Username & Password)
  const [loginMode, setLoginMode] = useState<'admin' | 'uploader'>('admin');
  const [uploaderUsernameInput, setUploaderUsernameInput] = useState('');
  const [uploaderPasswordInput, setUploaderPasswordInput] = useState('');
  const [showUploaderPasswordInput, setShowUploaderPasswordInput] = useState(false);

  // Admin Panel "Team Users" Tab Form State
  const [isAddUserModalOpen, setIsAddUserModalOpen] = useState(false);
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [userFormUsername, setUserFormUsername] = useState('');
  const [userFormDisplayName, setUserFormDisplayName] = useState('');
  const [userFormPassword, setUserFormPassword] = useState('');
  const [userFormNotes, setUserFormNotes] = useState('');
  const [userFormIsActive, setUserFormIsActive] = useState(true);
  const [showUserFormPassword, setShowUserFormPassword] = useState(false);
  const [userSaveLoading, setUserSaveLoading] = useState(false);
  const [revealedPasswords, setRevealedPasswords] = useState<Record<string, boolean>>({});

  // Link Galleries State (Separate shareable private galleries)
  const [linkGalleries, setLinkGalleries] = useState<LinkGallery[]>([]);
  const [linkGalleriesLoading, setLinkGalleriesLoading] = useState(false);
  const [copiedGalleryId, setCopiedGalleryId] = useState<string | null>(null);

  // Universal Standee QR Code Modal State
  const [qrModalData, setQrModalData] = useState<{
    isOpen: boolean;
    title: string;
    subtitle?: string;
    shareUrl: string;
    categoryName?: string;
    coverImageUrl?: string;
  } | null>(null);

  // Link Gallery Create Modal State
  const [isCreateGalleryModalOpen, setIsCreateGalleryModalOpen] = useState(false);
  const [editingGalleryId, setEditingGalleryId] = useState<string | null>(null);
  const [galleryFormTitle, setGalleryFormTitle] = useState('');
  const [galleryFormClient, setGalleryFormClient] = useState('');
  const [galleryFormDesc, setGalleryFormDesc] = useState('');
  const [galleryFormPasscode, setGalleryFormPasscode] = useState('');
  const [galleryFormAllowDownload, setGalleryFormAllowDownload] = useState(true);
  const [galleryFormFaceSearch, setGalleryFormFaceSearch] = useState(false);
  const [galleryFormPhotos, setGalleryFormPhotos] = useState<LinkGalleryPhoto[]>([]);
  const [galleryFormCoverUrl, setGalleryFormCoverUrl] = useState('');
  const [galleryCoverUploading, setGalleryCoverUploading] = useState(false);
  const [galleryUploadLoading, setGalleryUploadLoading] = useState(false);
  const [galleryUploadProgressText, setGalleryUploadProgressText] = useState('');
  const [gallerySaveLoading, setGallerySaveLoading] = useState(false);
  const [gallerySaveProgressText, setGallerySaveProgressText] = useState('');
  const [linkGalleryScanCancelling, setLinkGalleryScanCancelling] = useState(false);
  const linkGalleryScanAbortRef = useRef<AbortController | null>(null);
  const [isSelectFromEventsModalOpen, setIsSelectFromEventsModalOpen] = useState(false);
  const [selectedExistingPhotoIds, setSelectedExistingPhotoIds] = useState<Set<string>>(new Set());
  const newlyUploadedLinkGalleryKeysRef = useRef<string[]>([]);
  const linkGalleryFileMapRef = useRef<Map<string, File>>(new Map());
  const linkGalleryDescriptorsMapRef = useRef<Map<string, number[][]>>(new Map());
  const explicitlyRemovedLinkPhotoIdsRef = useRef<Set<string>>(new Set());
  const editingGallerySlugRef = useRef<string>('');

  // Admin Security & Passcode State
  const [newPasscode, setNewPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [passcodeSaving, setPasscodeSaving] = useState(false);
  const [passcodeSuccessMsg, setPasscodeSuccessMsg] = useState('');
  const [passcodeErrorMsg, setPasscodeErrorMsg] = useState('');
  const [showPasscodeText, setShowPasscodeText] = useState(false);
  const [currentAdminPasscode, setCurrentAdminPasscode] = useState('');

  // Admin Photos Tab Infinite Scrolling state (batch of 50 photos)
  const [adminPhotosLimit, setAdminPhotosLimit] = useState<number>(50);
  const adminPhotosSentinelRef = useRef<HTMLDivElement | null>(null);

  // Seamless Infinite Scrolling for Admin Photos Management (Zero Lag)
  useEffect(() => {
    if (activeAdminTab !== 'photos' || photos.length <= adminPhotosLimit) return;
    const observer = new IntersectionObserver(
      entries => {
        if (entries[0]?.isIntersecting) {
          setAdminPhotosLimit(prev => prev + 50);
        }
      },
      { root: null, rootMargin: '400px', threshold: 0.01 }
    );
    const target = adminPhotosSentinelRef.current;
    if (target) observer.observe(target);
    return () => {
      if (target) observer.unobserve(target);
      observer.disconnect();
    };
  }, [activeAdminTab, photos.length, adminPhotosLimit]);

  // Turbo Fast Upload State
  const [turboUpload, setTurboUpload] = useState(true);
  const [uploadProgressItems, setUploadProgressItems] = useState<
    Array<{ name: string; status: string; done: boolean; percentSaved?: number }>
  >([]);
  const [savedBandwidthBytes, setSavedBandwidthBytes] = useState(0);

  // Site Settings & Branding Form State
  const [settingsForm, setSettingsForm] = useState<SiteSettings>(siteSettings);
  const settingsDirtyRef = useRef(false);
  const [settingsSaving, setSettingsSaving] = useState(false);
  const [settingsSuccessMsg, setSettingsSuccessMsg] = useState('');
  const [settingsErrorMsg, setSettingsErrorMsg] = useState('');
  const [logoUploading, setLogoUploading] = useState(false);
  const [logoUploadError, setLogoUploadError] = useState('');
  const [posterUploading, setPosterUploading] = useState(false);
  const [posterUploadError, setPosterUploadError] = useState('');

  // Contact Us Page Settings Form State
  const [contactSaving, setContactSaving] = useState(false);
  const [contactSuccessMsg, setContactSuccessMsg] = useState('');
  const [contactErrorMsg, setContactErrorMsg] = useState('');

  // R2 Status State
  const [r2Status, setR2Status] = useState<StorageStatus>({
    configured: false,
    bucketName: null,
    publicDomain: null,
    instructionsAvailable: true,
  });

  // Event Creation State
  const [eventTitle, setEventTitle] = useState('');
  const [eventDate, setEventDate] = useState('');
  const [eventLocation, setEventLocation] = useState('');
  const [eventDescription, setEventDescription] = useState('');
  const [eventCoverUrl, setEventCoverUrl] = useState('');
  const [eventCoverUploading, setEventCoverUploading] = useState(false);
  const [eventCoverUploadError, setEventCoverUploadError] = useState('');
  const [editingEvent, setEditingEvent] = useState<EventItem | null>(null);
  const [eventSaving, setEventSaving] = useState(false);
  const [eventErrorMsg, setEventErrorMsg] = useState('');
  const [eventSuccessMsg, setEventSuccessMsg] = useState('');

  // Event About & Team Configuration State
  const [aboutMainPersonName, setAboutMainPersonName] = useState('');
  const [aboutMainPersonPhoto, setAboutMainPersonPhoto] = useState('');
  const [aboutMainPersonTitle, setAboutMainPersonTitle] = useState('');
  const [aboutDescription, setAboutDescription] = useState('');
  const [aboutTeamMembers, setAboutTeamMembers] = useState<{ id: string; name: string; role: string; photoUrl: string }[]>([]);
  const [aboutMainPersonUploading, setAboutMainPersonUploading] = useState(false);
  const [teamMemberUploadingIndex, setTeamMemberUploadingIndex] = useState<number | null>(null);

  const handleMainPersonPhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const file = e.target.files[0];
      setAboutMainPersonUploading(true);
      try {
        const photoData = await optimizeCoverImageFast(file, 640, 0.82);
        if (photoData) {
          setAboutMainPersonPhoto(photoData);
          showNotificationToast('Lead person photo selected (saved when you click Create/Save)', 'success');
        }
      } catch (err: any) {
        showNotificationToast(err?.message || 'Failed to process photo.', 'error');
      } finally {
        setAboutMainPersonUploading(false);
        e.target.value = '';
      }
    }
  };

  const handleTeamMemberPhotoUpload = async (index: number, e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const file = e.target.files[0];
      setTeamMemberUploadingIndex(index);
      try {
        const photoData = await optimizeCoverImageFast(file, 640, 0.82);
        if (photoData) {
          setAboutTeamMembers(prev => {
            const updated = [...prev];
            if (updated[index]) updated[index].photoUrl = photoData;
            return updated;
          });
          showNotificationToast('Team member photo selected (saved when you click Create/Save)', 'success');
        }
      } catch (err: any) {
        showNotificationToast(err?.message || 'Failed to process team member photo.', 'error');
      } finally {
        setTeamMemberUploadingIndex(null);
        e.target.value = '';
      }
    }
  };

  // Album About & Team Configuration State (1 Main Person + 4 Team Members + Story)
  const [isAlbumAboutExpanded, setIsAlbumAboutExpanded] = useState(false);
  const [albumMainPersonName, setAlbumMainPersonName] = useState('');
  const [albumMainPersonPhoto, setAlbumMainPersonPhoto] = useState('');
  const [albumMainPersonTitle, setAlbumMainPersonTitle] = useState('');
  const [albumAboutStory, setAlbumAboutStory] = useState('');
  const [albumTeamMembers, setAlbumTeamMembers] = useState<{ id: string; name: string; role: string; photoUrl: string }[]>([]);
  const [albumMainPersonUploading, setAlbumMainPersonUploading] = useState(false);
  const [albumTeamUploadingIndex, setAlbumTeamUploadingIndex] = useState<number | null>(null);

  // Album Photographer Profile State
  const [isAlbumPhotographerExpanded, setIsAlbumPhotographerExpanded] = useState(false);
  const [albumPhotographerName, setAlbumPhotographerName] = useState('');
  const [albumPhotographerPhoto, setAlbumPhotographerPhoto] = useState('');
  const [albumPhotographerTitle, setAlbumPhotographerTitle] = useState('');
  const [albumPhotographerBio, setAlbumPhotographerBio] = useState('');
  const [albumPhotographerInstagram, setAlbumPhotographerInstagram] = useState('');
  const [albumPhotographerPhone, setAlbumPhotographerPhone] = useState('');
  const [albumPhotographerUploading, setAlbumPhotographerUploading] = useState(false);
  const [isAlbumPhotographerExplicitlyRemoved, setIsAlbumPhotographerExplicitlyRemoved] = useState(false);

  // Single-tick toggle to use Album About in Event
  const [useSameAsAlbumAbout, setUseSameAsAlbumAbout] = useState(false);
  const [isEventLeadPersonOpen, setIsEventLeadPersonOpen] = useState(false);
  const [isAlbumLeadPersonOpen, setIsAlbumLeadPersonOpen] = useState(false);
  const [isSyncingAlbumTeam, setIsSyncingAlbumTeam] = useState<string | null>(null);

  // Helper to discover master Lead Person & Team for any album (from album itself or its existing events)
  const getAlbumMasterAbout = (alb: AlbumItem): EventAboutInfo | null => {
    if (
      alb.aboutAlbum &&
      (alb.aboutAlbum.mainPersonName ||
        alb.aboutAlbum.mainPersonPhoto ||
        (alb.aboutAlbum.teamMembers && alb.aboutAlbum.teamMembers.length > 0) ||
        alb.aboutAlbum.description)
    ) {
      return alb.aboutAlbum;
    }
    // Check existing events belonging to this album
    const albumEvs = events.filter(
      e =>
        e.albumId === alb.id ||
        e.albumId === `album-${alb.id}` ||
        (alb.eventIds && alb.eventIds.includes(e.id))
    );
    const evWithAbout = albumEvs.find(
      e =>
        e.aboutEvent &&
        (e.aboutEvent.mainPersonName ||
          e.aboutEvent.mainPersonPhoto ||
          (e.aboutEvent.teamMembers && e.aboutEvent.teamMembers.length > 0))
    );
    if (evWithAbout?.aboutEvent) {
      return evWithAbout.aboutEvent;
    }
    return null;
  };

  const handleAlbumMainPersonUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const file = e.target.files[0];
      setAlbumMainPersonUploading(true);
      try {
        const photoData = await optimizeCoverImageFast(file, 640, 0.82);
        if (photoData) {
          setAlbumMainPersonPhoto(photoData);
          showNotificationToast('Album lead person photo selected (saved when you click Create/Save)', 'success');
        }
      } catch (err: any) {
        showNotificationToast(err?.message || 'Failed to process photo.', 'error');
      } finally {
        setAlbumMainPersonUploading(false);
        e.target.value = '';
      }
    }
  };

  const handleAlbumTeamMemberUpload = async (index: number, e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const file = e.target.files[0];
      setAlbumTeamUploadingIndex(index);
      try {
        const photoData = await optimizeCoverImageFast(file, 640, 0.82);
        if (photoData) {
          setAlbumTeamMembers(prev => {
            const updated = [...prev];
            if (updated[index]) updated[index].photoUrl = photoData;
            return updated;
          });
          showNotificationToast('Album team member photo selected (saved when you click Create/Save)', 'success');
        }
      } catch (err: any) {
        showNotificationToast(err?.message || 'Failed to process photo.', 'error');
      } finally {
        setAlbumTeamUploadingIndex(null);
        e.target.value = '';
      }
    }
  };

  const handleAlbumPhotographerUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const file = e.target.files[0];
      setAlbumPhotographerUploading(true);
      try {
        const photoData = await optimizeCoverImageFast(file, 1280, 0.85);
        if (photoData) {
          setAlbumPhotographerPhoto(photoData);
          showNotificationToast('Photographer photo selected (saved when you click Create/Save)', 'success');
        }
      } catch (err: any) {
        showNotificationToast(err?.message || 'Failed to process photo.', 'error');
      } finally {
        setAlbumPhotographerUploading(false);
        e.target.value = '';
      }
    }
  };

  const handleCopyStudioPhotographerToAlbum = () => {
    if (!about) {
      showNotificationToast('Studio photographer profile not found in website settings.', 'info');
      return;
    }
    setAlbumPhotographerName(about.name || '');
    setAlbumPhotographerTitle(about.role || '');
    setAlbumPhotographerPhoto(about.portraitUrl || '');
    setAlbumPhotographerBio(about.bio || '');
    setAlbumPhotographerInstagram(about.instagram || '');
    setIsAlbumPhotographerExpanded(true);
    showNotificationToast('Copied website photographer profile to album!', 'success');
  };

  // Photo Upload State (Device, Cloudflare R2 Folder Link, or URL)
  const [photoUploadMethod, setPhotoUploadMethod] = useState<'device' | 'r2_folder' | 'url'>('device');
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [previewUrls, setPreviewUrls] = useState<string[]>([]);
  const [uploadEventId, setUploadEventId] = useState<string>(events[0]?.id || '');
  const [autoIndexFacesOnUpload, setAutoIndexFacesOnUpload] = useState<boolean>(true);
  const [uploading, setUploading] = useState(false);
  const [isCancellingUpload, setIsCancellingUpload] = useState(false);
  const [uploadStatusText, setUploadStatusText] = useState('');
  const [uploadSuccessMsg, setUploadSuccessMsg] = useState('');
  const [uploadErrorMsg, setUploadErrorMsg] = useState('');

  // Cloudflare R2 Folder Link Import State
  const [r2FolderInput, setR2FolderInput] = useState('');
  const [r2FolderScanning, setR2FolderScanning] = useState(false);
  const [r2FolderScanResult, setR2FolderScanResult] = useState<R2FolderScanResult | null>(null);
  const [r2FolderImporting, setR2FolderImporting] = useState(false);
  const [r2ImportingPhase, setR2ImportingPhase] = useState<'import' | 'indexing' | null>(null);
  const [r2FolderImportCancelling, setR2FolderImportCancelling] = useState(false);
  const r2FolderImportCancelledRef = useRef<boolean>(false);
  const r2FaceScanAbortRef = useRef<AbortController | null>(null);
  const [r2FolderImportProgress, setR2FolderImportProgress] = useState('');
  const [r2FolderError, setR2FolderError] = useState('');

  // Link Gallery R2 Folder Import State
  const [showLinkGalleryR2Modal, setShowLinkGalleryR2Modal] = useState(false);
  const [linkGalleryR2Input, setLinkGalleryR2Input] = useState('');
  const [linkGalleryR2Scanning, setLinkGalleryR2Scanning] = useState(false);
  const [linkGalleryR2Error, setLinkGalleryR2Error] = useState('');

  // Abort controller and uploaded items tracker for instant cancel and R2 cleanup
  const uploadAbortControllerRef = useRef<AbortController | null>(null);
  const uploadedBatchItemsRef = useRef<{ id: string; key: string; url: string }[]>([]);

  // URL Photo Upload State
  const [urlPhotoInput, setUrlPhotoInput] = useState('');
  const [urlPhotoTitle, setUrlPhotoTitle] = useState('');
  const [urlPhotoAspect, setUrlPhotoAspect] = useState<'wide' | 'tall' | 'square'>('wide');
  const [urlPhotoSubmitting, setUrlPhotoSubmitting] = useState(false);

  // Photo Edit State
  const [editingPhoto, setEditingPhoto] = useState<PhotoItem | null>(null);
  const [replacePhotoUploading, setReplacePhotoUploading] = useState(false);
  const [replacePhotoError, setReplacePhotoError] = useState('');

  // About Form State
  const [aboutForm, setAboutForm] = useState<AboutProfile>(about);
  const [aboutSaving, setAboutSaving] = useState(false);
  const [aboutSuccess, setAboutSuccess] = useState(false);

  useEffect(() => {
    checkR2Status().then(setR2Status);
  }, []);

  useEffect(() => {
    if (!settingsDirtyRef.current) {
      setSettingsForm(siteSettings);
    }
  }, [siteSettings]);

  useEffect(() => {
    setAboutForm(about);
  }, [about]);

  useEffect(() => {
    if (!uploadEventId && events.length > 0) {
      setUploadEventId(events[0].id);
    }
  }, [events, uploadEventId]);

  // Shared helper: optimize image in browser, upload directly to Cloudflare R2, fallback to data URI
  const uploadOptimizedCoverAsset = async (
    file: File,
    maxDim: number,
    quality: number,
    prefix: string
  ): Promise<string> => {
    const optimizedDataUrl = await optimizeCoverImageFast(file, maxDim, quality);
    let uploadFile: File = file;

    if (optimizedDataUrl && optimizedDataUrl.startsWith('data:image/')) {
      try {
        const parts = optimizedDataUrl.split(',');
        const mimeMatch = parts[0].match(/data:(.*?);base64/);
        const mime = mimeMatch?.[1] || 'image/webp';
        const binaryStr = atob(parts[1] || '');
        const bytes = new Uint8Array(binaryStr.length);
        for (let i = 0; i < binaryStr.length; i++) {
          bytes[i] = binaryStr.charCodeAt(i);
        }
        const ext = mime.includes('png') ? 'png' : mime.includes('webp') ? 'webp' : 'jpg';
        uploadFile = new File([bytes.buffer], `${prefix}-${Date.now()}.${ext}`, { type: mime });
      } catch {}
    }

    try {
      const res = await uploadPhotoToR2(uploadFile);
      if (res?.url) {
        return res.url.startsWith('/api/') ? getApiUrl(res.url) : res.url;
      }
    } catch (r2Err) {
      console.warn('Direct R2 cover upload fallback to base64:', r2Err);
    }

    return optimizedDataUrl || '';
  };

  // Handle Poster Upload to R2 / Local mirror
  const handlePosterUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const file = e.target.files[0];
      setPosterUploading(true);
      setPosterUploadError('');
      try {
        const coverUrl = await uploadOptimizedCoverAsset(file, 1600, 0.82, 'hero-poster');
        if (coverUrl) {
          settingsDirtyRef.current = true;
          setSettingsForm(prev => ({ ...prev, heroPosterUrl: coverUrl }));
          showNotificationToast('Hero poster uploaded to R2 (click Save Site Name & Logo Across Site to apply)', 'success');
        }
      } catch (err: any) {
        console.warn('Poster load notice:', err);
        setPosterUploadError('Failed to load poster image.');
      } finally {
        setPosterUploading(false);
        e.target.value = '';
      }
    }
  };

  // Handle Logo Upload to R2 / Local mirror
  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const file = e.target.files[0];
      setLogoUploading(true);
      setLogoUploadError('');
      try {
        const logoUrl = await uploadOptimizedCoverAsset(file, 600, 0.85, 'site-logo');
        if (logoUrl) {
          settingsDirtyRef.current = true;
          setSettingsForm(prev => ({ ...prev, logoUrl }));
          showNotificationToast('Logo uploaded to R2 (click Save Site Name & Logo Across Site to apply)', 'success');
        }
      } catch (err: any) {
        console.warn('Logo load notice:', err);
        setLogoUploadError('Failed to load logo image.');
      } finally {
        setLogoUploading(false);
        e.target.value = '';
      }
    }
  };

  // Handle Save Site Settings & Branding
  const handleSaveSettings = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (settingsSaving) return;

    setSettingsSaving(true);
    setSettingsSuccessMsg('');
    setSettingsErrorMsg('');
    try {
      const normalizedSettings: SiteSettings = {
        ...settingsForm,
        siteName: (settingsForm.siteName || '').trim(),
        tagline: (settingsForm.tagline || '').trim(),
        publicGalleryUrl: (settingsForm.publicGalleryUrl || '').trim() || 'https://zenogallery.in',
        logoUrl: (settingsForm.logoUrl || '').trim(),
        heroPosterUrl: (settingsForm.heroPosterUrl || '').trim(),
        contactEmail: (settingsForm.contactEmail || '').trim(),
        contactPhone: (settingsForm.contactPhone || '').trim(),
        atelierLocation: (settingsForm.atelierLocation || '').trim(),
        copyrightName: (settingsForm.copyrightName || '').trim(),
        footerText: (settingsForm.footerText || '').trim(),
      };

      const saved = await saveSiteSettings(normalizedSettings);
      settingsDirtyRef.current = false;
      setSettingsForm(saved);
      try {
        localStorage.setItem('lumina_glass_settings_v2', JSON.stringify(saved));
        if (saved.siteName) {
          document.title = `${saved.siteName} | Admin Panel`;
        }
      } catch {}
      setSettingsSuccessMsg('Site Name, Logo, and Branding updated successfully across the entire site!');
      showNotificationToast('Site Branding saved and synchronized!', 'success');
      await onSettingsChange();
      setTimeout(() => setSettingsSuccessMsg(''), 5000);
    } catch (err: any) {
      console.error('Failed to save site settings', err);
      const msg = err?.message || 'Failed to save Site Branding. Please check connection and try again.';
      setSettingsErrorMsg(msg);
      showNotificationToast(msg, 'error');
    } finally {
      setSettingsSaving(false);
    }
  };

  // Handle Portrait Photo Upload to R2 / Cloud Storage
  const [portraitUploading, setPortraitUploading] = useState(false);
  const [portraitUploadError, setPortraitUploadError] = useState('');

  const handlePortraitUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const file = e.target.files[0];
      setPortraitUploading(true);
      setPortraitUploadError('');
      try {
        const photoData = await optimizeCoverImageFast(file, 1000, 0.82);
        if (photoData) {
          setAboutForm(prev => ({ ...prev, portraitUrl: photoData }));
          showNotificationToast('Portrait selected (click Save Profile to apply)', 'success');
        }
      } catch (err: any) {
        setPortraitUploadError(err?.message || 'Failed to load portrait photo.');
      } finally {
        setPortraitUploading(false);
        e.target.value = '';
      }
    }
  };

  // Handle Save Contact Us Settings
  const handleSaveContactSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setContactSaving(true);
    setContactSuccessMsg('');
    setContactErrorMsg('');
    try {
      const saved = await saveSiteSettings(settingsForm);
      settingsDirtyRef.current = false;
      setSettingsForm(saved);
      setContactSuccessMsg('Contact Us page details saved and synchronized across the website!');
      await onSettingsChange();
      setTimeout(() => setContactSuccessMsg(''), 4000);
    } catch (err: any) {
      setContactErrorMsg(err?.message || 'Failed to save contact settings.');
    } finally {
      setContactSaving(false);
    }
  };

  useEffect(() => {
    fetchAdminPasscode().then(code => {
      if (code) setCurrentAdminPasscode(code);
    });
  }, []);

  // Login handler with Cloudflare Backend verification
  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const input = passcode.trim();
    if (!input) {
      setLoginError('Please enter the security passcode.');
      return;
    }

    setLoginChecking(true);
    setLoginError('');

    try {
      const isValid = await verifyAdminPasscode(input);
      if (isValid) {
        try {
          sessionStorage.setItem('lumina_admin_passcode', input);
        } catch {}
        setCurrentAdminPasscode(input);
        setPasscode('');
        setIsAdminLoggedIn(true);
        setLoginError('');
      } else {
        setLoginError('Invalid security passcode. Access denied.');
      }
    } catch (err) {
      setLoginError('Passcode verification failed. Please try again.');
    } finally {
      setLoginChecking(false);
    }
  };

  // Handle Save Admin Passcode to Firestore
  const handleSavePasscode = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasscodeErrorMsg('');
    setPasscodeSuccessMsg('');

    const cleanNew = newPasscode.trim();
    const cleanConfirm = confirmPasscode.trim();

    if (cleanNew.length < 4) {
      setPasscodeErrorMsg('Passcode must be at least 4 characters long.');
      return;
    }

    if (cleanNew !== cleanConfirm) {
      setPasscodeErrorMsg('New passcode and confirmation do not match.');
      return;
    }

    setPasscodeSaving(true);
    try {
      await saveAdminPasscode(cleanNew);
      try {
        sessionStorage.setItem('lumina_admin_passcode', cleanNew);
      } catch {}
      setCurrentAdminPasscode(cleanNew);
      setPasscodeSuccessMsg('Admin passcode successfully updated & saved!');
      setNewPasscode('');
      setConfirmPasscode('');
      setTimeout(() => setPasscodeSuccessMsg(''), 5000);
    } catch (err: any) {
      setPasscodeErrorMsg(err?.message || 'Failed to update admin passcode.');
    } finally {
      setPasscodeSaving(false);
    }
  };

  // Load team users from Firestore
  const loadUsersList = async () => {
    setUsersLoading(true);
    try {
      const uList = await fetchUsers();
      setUsers(uList);
    } catch (err) {
      console.warn('Failed to load users from Firestore:', err);
    } finally {
      setUsersLoading(false);
    }
  };

  useEffect(() => {
    loadUsersList();
    const unsubUsers = subscribeToUsers(liveUsers => {
      setUsers(liveUsers);
    });
    return () => {
      unsubUsers();
    };
  }, []);

  // Staff Uploader Login Handler
  const handleUploaderLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const uName = uploaderUsernameInput.trim();
    const uPass = uploaderPasswordInput.trim();

    if (!uName || !uPass) {
      setLoginError('Please enter both username and password.');
      return;
    }

    setLoginChecking(true);
    setLoginError('');

    try {
      const matched = await verifyUploaderLogin(uName, uPass);
      if (matched) {
        if (!matched.isActive) {
          setLoginError('This uploader account is suspended. Please contact the studio Master Admin.');
          return;
        }
        handleSetCurrentUploader(matched);
        setIsAdminLoggedIn(false);
        setLoginError('');
      } else {
        setLoginError('Invalid username or password. Please verify your credentials.');
      }
    } catch (err: any) {
      setLoginError(err?.message || 'Uploader login failed. Please try again.');
    } finally {
      setLoginChecking(false);
    }
  };

  // Staff Uploader Logout
  const handleUploaderLogout = () => {
    handleSetCurrentUploader(null);
    onLogoutUploader?.();
    setUploaderUsernameInput('');
    setUploaderPasswordInput('');
  };

  // Admin: Open Create User Modal
  const handleOpenAddUser = () => {
    setEditingUserId(null);
    setUserFormUsername('');
    setUserFormDisplayName('');
    setUserFormPassword('');
    setUserFormNotes('');
    setUserFormIsActive(true);
    setShowUserFormPassword(false);
    setUserFeedbackMsg(null);
    setIsAddUserModalOpen(true);
  };

  // Admin: Open Edit User Modal (Change password / details)
  const handleEditUser = (user: AppUser) => {
    setEditingUserId(user.id);
    setUserFormUsername(user.username);
    setUserFormDisplayName(user.displayName);
    setUserFormPassword(user.password);
    setUserFormNotes(user.notes || '');
    setUserFormIsActive(user.isActive);
    setShowUserFormPassword(false);
    setUserFeedbackMsg(null);
    setIsAddUserModalOpen(true);
  };

  // Admin: Save or Update User in Firestore
  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    const username = userFormUsername.trim().toLowerCase();
    const displayName = userFormDisplayName.trim();
    const password = userFormPassword.trim();

    if (!username) {
      setUserFeedbackMsg({ type: 'error', text: 'Please provide a username for login.' });
      return;
    }
    if (!displayName) {
      setUserFeedbackMsg({ type: 'error', text: 'Please provide the user full / display name.' });
      return;
    }
    if (!password || password.length < 4) {
      setUserFeedbackMsg({ type: 'error', text: 'Password must be at least 4 characters long.' });
      return;
    }

    if (!editingUserId) {
      const exists = users.find(u => u.username.toLowerCase() === username);
      if (exists) {
        setUserFeedbackMsg({ type: 'error', text: `Username "${username}" already exists. Choose another.` });
        return;
      }
    }

    setUserSaveLoading(true);
    setUserFeedbackMsg(null);

    try {
      const userToSave: AppUser = {
        id: editingUserId || `user-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
        username,
        displayName,
        password,
        role: 'uploader',
        notes: userFormNotes.trim(),
        createdAt: editingUserId
          ? (users.find(u => u.id === editingUserId)?.createdAt || new Date().toISOString())
          : new Date().toISOString(),
        isActive: userFormIsActive,
      };

      await saveUser(userToSave);
      await loadUsersList();
      setUserFeedbackMsg({
        type: 'success',
        text: editingUserId
          ? `User "${displayName}" and password successfully updated!`
          : `New uploader "${displayName}" created with configured password!`,
      });

      setTimeout(() => {
        setIsAddUserModalOpen(false);
        setUserFeedbackMsg(null);
      }, 1400);
    } catch (err: any) {
      setUserFeedbackMsg({ type: 'error', text: err?.message || 'Failed to save user.' });
    } finally {
      setUserSaveLoading(false);
    }
  };

  // Admin: Toggle User Status (Active / Suspended)
  const handleToggleUserStatus = async (user: AppUser) => {
    try {
      const updated: AppUser = { ...user, isActive: !user.isActive };
      await saveUser(updated);
      await loadUsersList();
      showNotificationToast(`Account "${user.displayName}" is now ${updated.isActive ? 'Active' : 'Suspended'}.`);
    } catch (err: any) {
      showNotificationToast(`Failed to update status: ${err?.message}`, 'error');
    }
  };

  // Admin: Delete User (Triggers reliable in-app confirmation modal)
  const handleDeleteUser = async (userId: string, name: string) => {
    setDeleteTarget({ type: 'user', id: userId, title: name });
  };

  // =============================================================
  // LINK GALLERIES HANDLERS (Create, Select, Delete, Copy)
  // =============================================================

  const loadLinkGalleriesList = async () => {
    setLinkGalleriesLoading(true);
    try {
      const list = await fetchLinkGalleries();
      setLinkGalleries(list);
    } catch (err) {
      console.warn('Failed to load link galleries:', err);
    } finally {
      setLinkGalleriesLoading(false);
    }
  };

  useEffect(() => {
    loadLinkGalleriesList();
    const unsub = subscribeToLinkGalleries(list => {
      setLinkGalleries(list);
    });
    return () => unsub();
  }, []);

  const handleOpenCreateGalleryModal = () => {
    newlyUploadedLinkGalleryKeysRef.current = [];
    linkGalleryFileMapRef.current.clear();
    linkGalleryDescriptorsMapRef.current.clear();
    explicitlyRemovedLinkPhotoIdsRef.current = new Set();
    editingGallerySlugRef.current = '';
    setEditingGalleryId(null);
    setGalleryFormTitle('');
    setGalleryFormClient('');
    setGalleryFormDesc('');
    setGalleryFormPasscode('');
    setGalleryFormAllowDownload(true);
    setGalleryFormFaceSearch(false);
    setGalleryFormPhotos([]);
    setGalleryFormCoverUrl('');
    setGalleryCoverUploading(false);
    setGalleryUploadLoading(false);
    setGalleryUploadProgressText('');
    setGallerySaveProgressText('');
    setSelectedExistingPhotoIds(new Set());
    setIsCreateGalleryModalOpen(true);
  };

  const handleCloseLinkGalleryModal = () => {
    if (newlyUploadedLinkGalleryKeysRef.current.length > 0) {
      const keysToDelete = [...newlyUploadedLinkGalleryKeysRef.current];
      newlyUploadedLinkGalleryKeysRef.current = [];
      deletePhotosFromR2(keysToDelete).catch(console.warn);
      showNotificationToast(`Gallery cancelled. ${keysToDelete.length} uncommitted photo(s) removed from storage.`, 'info');
    }
    linkGalleryFileMapRef.current.clear();
    linkGalleryDescriptorsMapRef.current.clear();
    explicitlyRemovedLinkPhotoIdsRef.current = new Set();
    editingGallerySlugRef.current = '';
    setIsCreateGalleryModalOpen(false);
    setEditingGalleryId(null);
    setGalleryFormPhotos([]);
    setGalleryFormCoverUrl('');
    setGalleryFormTitle('');
    setGalleryFormClient('');
    setGalleryFormDesc('');
    setGalleryFormPasscode('');
    setGalleryFormFaceSearch(false);
    setGallerySaveProgressText('');
    setSelectedExistingPhotoIds(new Set());
  };

  const handleEditLinkGallery = (gallery: LinkGallery) => {
    newlyUploadedLinkGalleryKeysRef.current = [];
    linkGalleryFileMapRef.current.clear();
    linkGalleryDescriptorsMapRef.current.clear();
    explicitlyRemovedLinkPhotoIdsRef.current = new Set();
    editingGallerySlugRef.current = gallery.slug || gallery.id || '';
    setEditingGalleryId(gallery.id);
    setGalleryFormTitle(gallery.title || '');
    setGalleryFormClient(gallery.clientName || '');
    setGalleryFormDesc(gallery.description || '');
    setGalleryFormPasscode(gallery.passcode || '');
    setGalleryFormAllowDownload(gallery.allowDownload !== false);
    setGalleryFormFaceSearch(Boolean(gallery.faceSearchEnabled));
    setGalleryFormPhotos(gallery.photos || []);
    setGalleryFormCoverUrl(gallery.coverPhotoUrl || '');
    setGalleryCoverUploading(false);
    setGalleryUploadLoading(false);
    setGalleryUploadProgressText('');
    setGallerySaveProgressText('');
    setSelectedExistingPhotoIds(new Set());
    setIsCreateGalleryModalOpen(true);

    // Fetch latest live D1 record so any Android-synced photos appear in Edit modal & never get dropped
    fetchLinkGalleryById(gallery.id).then(fresh => {
      if (!fresh) return;
      if (fresh.slug) editingGallerySlugRef.current = fresh.slug;
      setGalleryFormPhotos(prev => {
        const merged = [...prev];
        const removed = explicitlyRemovedLinkPhotoIdsRef.current;
        for (const p of (fresh.photos || [])) {
          if (removed.has(p.id)) continue;
          const exists = merged.some(
            m =>
              m.id === p.id ||
              (p.storageKey && m.storageKey === p.storageKey) ||
              (p.url && m.url === p.url)
          );
          if (!exists) merged.push(p);
        }
        return merged;
      });
    }).catch(() => {});
  };

  const handleUploadGalleryThumbnail = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const file = e.target.files[0];
      setGalleryCoverUploading(true);
      try {
        const coverUrl = await uploadOptimizedCoverAsset(file, 1000, 0.82, 'gallery-cover');
        if (coverUrl) {
          setGalleryFormCoverUrl(coverUrl);
          showNotificationToast('Gallery thumbnail uploaded to R2 (click Create/Save to apply)', 'success');
        }
      } catch (err: any) {
        showNotificationToast(err?.message || 'Failed to process thumbnail.', 'error');
      } finally {
        setGalleryCoverUploading(false);
        e.target.value = '';
      }
    }
  };

  const handleUploadPhotosToLinkGallery = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const selectedFiles = Array.from(e.target.files);
      if (selectedFiles.length === 0) return;

      // Extract existing photo identifiers in the gallery to prevent any duplicates
      const existingFingerprints = new Set(
        galleryFormPhotos.map(p => p.fileFingerprint).filter(Boolean)
      );
      const existingNames = new Set(
        galleryFormPhotos.map(p => (p.originalFileName || '').trim().toLowerCase()).filter(Boolean)
      );
      const existingTitles = new Set(
        galleryFormPhotos.map(p => (p.title || '').trim().toLowerCase()).filter(Boolean)
      );

      // Filter: Keep ONLY genuinely new photos
      const newFilesToUpload = selectedFiles.filter(file => {
        const cleanTitle = file.name.replace(/\.[^/.]+$/, '').trim().toLowerCase();
        const fileNameLower = file.name.trim().toLowerCase();
        const fingerprint = `${file.name}_${file.size}_${file.lastModified}`;
        const basicFingerprint = `${file.name}_${file.size}`;

        if (existingFingerprints.has(fingerprint) || existingFingerprints.has(basicFingerprint)) {
          return false;
        }
        if (existingNames.has(fileNameLower)) {
          return false;
        }
        if (existingTitles.has(cleanTitle)) {
          return false;
        }
        return true;
      });

      if (newFilesToUpload.length === 0) {
        showNotificationToast('All selected photographs are already in this gallery. No duplicate photos uploaded.', 'info');
        e.target.value = '';
        return;
      }

      const duplicateCount = selectedFiles.length - newFilesToUpload.length;
      if (duplicateCount > 0) {
        showNotificationToast(`Skipped ${duplicateCount} duplicate photograph(s). Uploading ${newFilesToUpload.length} new photo(s)...`, 'info');
      }

      setGalleryUploadLoading(true);
      setGalleryUploadProgressText(
        autoIndexFacesOnUpload
          ? `⚡ Uploading & indexing 0 / ${newFilesToUpload.length} photos (0%)...`
          : `⚡ Uploading 0 / ${newFilesToUpload.length} photos in original quality (0%)...`
      );
      if (autoIndexFacesOnUpload) {
        ensureAdminFaceModelsLoaded().catch(() => {});
      }

      try {
        let doneCount = 0;
        let successCount = 0;
        let indexedPhotosCount = 0;
        let indexedFacesTotal = 0;
        let faceQueue: Promise<void> = Promise.resolve();
        const pendingFaceSaveBatch: { photoId: string; eventId: string; descriptors: number[][] }[] = [];
        const uploadBaseTime = Date.now();
        const pendingBatch: LinkGalleryPhoto[] = [];

        await uploadPhotosInParallel(newFilesToUpload, 4, async (idx, status, isDone, result) => {
          if (isDone) {
            doneCount++;
            const percent = Math.round((doneCount / newFilesToUpload.length) * 100);

            if (result) {
              successCount++;
              if (result.key) {
                newlyUploadedLinkGalleryKeysRef.current.push(result.key);
              }
              const file = newFilesToUpload[idx];
              const cleanTitle = file?.name?.replace(/\.[^/.]+$/, '') || `Photo ${galleryFormPhotos.length + doneCount}`;

              let thumbUrl = result.thumbnailUrl || '';
              if (!thumbUrl) {
                try {
                  const thumbRes = await generateThumbnailBlobFast(file, 480, 0.76);
                  if (thumbRes.base64) thumbUrl = thumbRes.base64;
                } catch {}
              }

              const singlePhoto: LinkGalleryPhoto = {
                id: `lgp-${uploadBaseTime}-${idx}-${Math.random().toString(36).substring(2, 6)}`,
                url: result.url,
                thumbnailUrl: thumbUrl || result.url,
                title: cleanTitle,
                originalFileName: file?.name,
                fileFingerprint: `${file?.name}_${file?.size}_${file?.lastModified}`,
                storageKey: result.key,
                createdAt: new Date(uploadBaseTime + doneCount * 25).toISOString(),
              };

              if (file) {
                linkGalleryFileMapRef.current.set(singlePhoto.id, file);
                if (autoIndexFacesOnUpload) {
                  const capturedFile = file;
                  const capturedPhotoId = singlePhoto.id;
                  const targetEditingId = editingGalleryId;
                  faceQueue = faceQueue.then(async () => {
                    let descriptors: number[][] = [];
                    try {
                      descriptors = await extractFaceDescriptorsFromFile(capturedFile);
                    } catch {
                      descriptors = [];
                    }
                    indexedPhotosCount++;
                    indexedFacesTotal += descriptors.length;
                    linkGalleryDescriptorsMapRef.current.set(capturedPhotoId, descriptors);
                    if (targetEditingId) {
                      pendingFaceSaveBatch.push({ photoId: capturedPhotoId, eventId: targetEditingId, descriptors });
                      if (pendingFaceSaveBatch.length >= 8) {
                        await saveFaceIndexBatch(pendingFaceSaveBatch.splice(0, pendingFaceSaveBatch.length));
                      }
                    }
                  });
                }
              }
              pendingBatch.push(singlePhoto);

              // Batch update gallery items every 5 photos to keep UI responsive without freezing
              if (pendingBatch.length >= 5) {
                const chunk = pendingBatch.splice(0, pendingBatch.length);
                setGalleryFormPhotos(prev => {
                  const copy = [...prev];
                  for (const item of chunk) {
                    const existingIdx = copy.findIndex(
                      existing =>
                        (existing.originalFileName && existing.originalFileName.toLowerCase() === item.originalFileName?.toLowerCase()) ||
                        (existing.storageKey && existing.storageKey === item.storageKey) ||
                        (existing.title && existing.title.toLowerCase() === item.title.toLowerCase())
                    );
                    if (existingIdx >= 0) {
                      copy[existingIdx] = { ...copy[existingIdx], ...item, id: copy[existingIdx].id };
                    } else {
                      copy.push(item);
                    }
                  }
                  return copy;
                });
              }
            }

            setGalleryUploadProgressText(
              autoIndexFacesOnUpload
                ? `⚡ Uploading & indexing faces: ${doneCount} / ${newFilesToUpload.length} (${percent}%)...`
                : `⚡ Uploaded ${doneCount} / ${newFilesToUpload.length} photos in original quality (${percent}%)...`
            );
          } else {
            setGalleryUploadProgressText(`⚡ Uploading (${doneCount}/${newFilesToUpload.length}): ${newFilesToUpload[idx].name}...`);
          }
        });

        // Flush remaining photos
        if (pendingBatch.length > 0) {
          const chunk = pendingBatch.splice(0, pendingBatch.length);
          setGalleryFormPhotos(prev => {
            const copy = [...prev];
            for (const item of chunk) {
              const existingIdx = copy.findIndex(
                existing =>
                  (existing.originalFileName && existing.originalFileName.toLowerCase() === item.originalFileName?.toLowerCase()) ||
                  (existing.storageKey && existing.storageKey === item.storageKey) ||
                  (existing.title && existing.title.toLowerCase() === item.title.toLowerCase())
              );
              if (existingIdx >= 0) {
                copy[existingIdx] = { ...copy[existingIdx], ...item, id: copy[existingIdx].id };
              } else {
                copy.push(item);
              }
            }
            return copy;
          });
        }

        if (autoIndexFacesOnUpload && successCount > 0) {
          setGalleryUploadProgressText(`Finishing face indexing (${indexedPhotosCount}/${successCount} photos)...`);
          try {
            await faceQueue;
            if (editingGalleryId && pendingFaceSaveBatch.length > 0) {
              await saveFaceIndexBatch(pendingFaceSaveBatch.splice(0, pendingFaceSaveBatch.length));
            }
          } catch (faceErr) {
            console.warn('Link Gallery upload-time face indexing notice:', faceErr);
          }
        }

        showNotificationToast(
          autoIndexFacesOnUpload
            ? `${successCount} new photograph(s) added & ${indexedFacesTotal} face(s) indexed at upload time!`
            : `${successCount} new photograph(s) successfully added to the gallery in original quality!`,
          'success'
        );
      } catch (err: any) {
        showNotificationToast(`Upload finished with notice: ${err?.message || 'Some photos encountered issue'}`, 'error');
      } finally {
        setGalleryUploadLoading(false);
        setGalleryUploadProgressText('');
        e.target.value = '';
      }
    }
  };

  const handleRemovePhotoFromGalleryForm = (photoId: string) => {
    if (photoId) {
      explicitlyRemovedLinkPhotoIdsRef.current.add(photoId);
    }
    setGalleryFormPhotos(prev => prev.filter(p => p.id !== photoId));
  };

  const handleToggleSelectExistingPhoto = (photoId: string) => {
    setSelectedExistingPhotoIds(prev => {
      const next = new Set(prev);
      if (next.has(photoId)) {
        next.delete(photoId);
      } else {
        next.add(photoId);
      }
      return next;
    });
  };

  const handleConfirmSelectExistingPhotos = () => {
    const chosenPhotos = photos.filter(p => selectedExistingPhotoIds.has(p.id));
    const converted: LinkGalleryPhoto[] = chosenPhotos.map(p => ({
      id: `lgp-${Date.now()}-${p.id}`,
      url: p.url,
      title: p.title || 'Studio Photo',
      thumbnailUrl: p.thumbnailUrl,
      storageKey: p.storageKey,
      aspectRatio: p.aspectRatio,
      createdAt: new Date().toISOString(),
    }));

    setGalleryFormPhotos(prev => [...prev, ...converted]);
    setIsSelectFromEventsModalOpen(false);
    showNotificationToast(`Added ${converted.length} photo(s) from studio events!`, 'success');
  };

  const handleSaveLinkGallerySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!galleryFormTitle.trim()) {
      showNotificationToast('Please provide a title for the link gallery.', 'error');
      return;
    }

    if (galleryFormPhotos.length === 0) {
      showNotificationToast('Please add at least 1 photo to the link gallery.', 'error');
      return;
    }

    setGallerySaveLoading(true);
    try {
      const isEditing = !!editingGalleryId;
      const existingGallery = isEditing ? linkGalleries.find(g => g.id === editingGalleryId) : null;

      // Generate clean URL slug based on gallery title + unique non-reusable numeric ID
      const rawTitleSlug = galleryFormTitle
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'gallery';

      let generatedTitleSlug: string;
      if (isEditing) {
        // When editing, preserve existing id & slug strictly so existing links & QR codes NEVER change
        generatedTitleSlug = editingGallerySlugRef.current || existingGallery?.slug || existingGallery?.id || editingGalleryId!;
      } else {
        // For new galleries: Allocate a unique numeric ID that is NEVER reused even if a gallery was deleted
        const numericId = await getNextLinkGalleryNumericId();
        generatedTitleSlug = `${rawTitleSlug}-${numericId}`;
      }

      const id = isEditing && editingGalleryId ? editingGalleryId : generatedTitleSlug;
      const cleanSlug = isEditing
        ? (editingGallerySlugRef.current || existingGallery?.slug || existingGallery?.id || id)
        : generatedTitleSlug;

      const targetGallery: LinkGallery = {
        id,
        slug: cleanSlug,
        title: galleryFormTitle.trim(),
        clientName: galleryFormClient.trim() || '',
        description: galleryFormDesc.trim() || '',
        coverPhotoUrl: galleryFormCoverUrl.trim() || galleryFormPhotos[0]?.url || '',
        photos: galleryFormPhotos.map(p => ({
          id: p.id,
          url: p.url,
          title: p.title || '',
          originalFileName: p.originalFileName || '',
          fileFingerprint: p.fileFingerprint || '',
          thumbnailUrl: p.thumbnailUrl || p.url,
          storageKey: p.storageKey || '',
          aspectRatio: p.aspectRatio || 'wide',
          createdAt: p.createdAt || new Date().toISOString(),
        })),
        createdAt: existingGallery?.createdAt || new Date().toISOString(),
        allowDownload: galleryFormAllowDownload,
        faceSearchEnabled: galleryFormFaceSearch,
        passcode: galleryFormPasscode.trim() || '',
        viewsCount: existingGallery?.viewsCount || 0,
      };

      setGallerySaveProgressText('Saving gallery...');
      const savedGallery = await saveLinkGallery({
        ...targetGallery,
        removedPhotoIds: Array.from(explicitlyRemovedLinkPhotoIdsRef.current),
      });
      explicitlyRemovedLinkPhotoIdsRef.current.clear();
      editingGallerySlugRef.current = '';
      newlyUploadedLinkGalleryKeysRef.current = [];

      let indexedFacesTotal = 0;
      let indexingCancelled = false;
      const hasPreExtractedDescriptors = linkGalleryDescriptorsMapRef.current.size > 0;
      if ((galleryFormFaceSearch || hasPreExtractedDescriptors) && savedGallery.photos.length > 0) {
        try {
          const existingFaceIdx = await fetchFaceIndexByEvent(savedGallery.id);
          const alreadyIndexed = new Set(existingFaceIdx.map(x => x.photoId));
          const pendingToScan = savedGallery.photos.filter(p => !alreadyIndexed.has(p.id));
          if (pendingToScan.length > 0) {
            const preExtractedBatch: { photoId: string; eventId: string; descriptors: number[][] }[] = [];
            const fastScanQueue: FastFaceScanItem[] = [];

            for (const p of pendingToScan) {
              const preExtracted = linkGalleryDescriptorsMapRef.current.get(p.id);
              if (preExtracted !== undefined) {
                indexedFacesTotal += preExtracted.length;
                preExtractedBatch.push({ photoId: p.id, eventId: savedGallery.id, descriptors: preExtracted });
              } else if (galleryFormFaceSearch) {
                const localFile = linkGalleryFileMapRef.current.get(p.id);
                fastScanQueue.push({
                  photoId: p.id,
                  eventId: savedGallery.id,
                  file: localFile,
                  urls: buildFastFaceScanUrls(p),
                });
              }
            }

            if (preExtractedBatch.length > 0) {
              for (let k = 0; k < preExtractedBatch.length; k += 20) {
                await saveFaceIndexBatch(preExtractedBatch.slice(k, k + 20));
              }
            }

            if (fastScanQueue.length > 0) {
              const abortCtrl = new AbortController();
              linkGalleryScanAbortRef.current = abortCtrl;
              setLinkGalleryScanCancelling(false);

              const summary = await scanPhotoQueuePipelined(fastScanQueue, {
                signal: abortCtrl.signal,
                batchSize: 15,
                onStatus: msg => {
                  if (!abortCtrl.signal.aborted) setGallerySaveProgressText(msg);
                },
                onProgress: (done, total) => {
                  if (!abortCtrl.signal.aborted) {
                    setGallerySaveProgressText(`Indexing Faces (${done}/${total})...`);
                  }
                },
                onBatchSave: saveFaceIndexBatch,
              });

              indexedFacesTotal += summary.totalFacesDetected;
              indexingCancelled = summary.cancelled;
            }
          }
        } catch (faceErr) {
          console.warn('Link Gallery auto face indexing notice:', faceErr);
        } finally {
          linkGalleryScanAbortRef.current = null;
          setLinkGalleryScanCancelling(false);
        }
      }

      linkGalleryFileMapRef.current.clear();
      linkGalleryDescriptorsMapRef.current.clear();
      await loadLinkGalleriesList();
      setIsCreateGalleryModalOpen(false);
      setEditingGalleryId(null);
      showNotificationToast(
        indexingCancelled
          ? `Link Gallery "${targetGallery.title}" saved (face indexing stopped early, partial index saved).`
          : isEditing
            ? `Link Gallery "${targetGallery.title}" updated successfully! The share link remains unchanged.`
            : galleryFormFaceSearch
              ? `Link Gallery "${targetGallery.title}" created & ${indexedFacesTotal} face(s) indexed!`
              : `Link Gallery "${targetGallery.title}" created! Link: ${getPublicLinkGalleryShareUrl(cleanSlug, siteSettings?.publicGalleryUrl)}`,
        indexingCancelled ? 'info' : 'success'
      );
    } catch (err: any) {
      console.error('Error saving link gallery:', err);
      showNotificationToast(`Failed to save gallery: ${err?.message || 'Error occurred'}`, 'error');
    } finally {
      setGallerySaveProgressText('');
      setGallerySaveLoading(false);
    }
  };

  const handleCopyShareLink = (gallery: LinkGallery) => {
    const slug = gallery.slug || (gallery.id.startsWith('lg-') ? gallery.title.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') : gallery.id);
    const fullUrl = getPublicLinkGalleryShareUrl(slug, siteSettings?.publicGalleryUrl);
    if (navigator.clipboard) {
      navigator.clipboard.writeText(fullUrl);
      setCopiedGalleryId(gallery.id);
      setTimeout(() => setCopiedGalleryId(null), 3000);
      showNotificationToast(`Share link copied: ${fullUrl}`, 'success');
    }
  };

  const handleDeleteLinkGalleryClick = (gallery: LinkGallery) => {
    setDeleteTarget({
      type: 'link_gallery',
      id: gallery.id,
      title: gallery.title,
      extra: gallery,
    });
  };


  // Album Poster Upload Handler
  const handleAlbumPosterUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const file = e.target.files[0];
      setAlbumPosterUploading(true);
      setAlbumPosterUploadError('');
      try {
        const coverUrl = await uploadOptimizedCoverAsset(file, 1280, 0.82, 'album-cover');
        if (coverUrl) {
          setAlbumPosterUrl(coverUrl);
          showNotificationToast('Album poster uploaded to R2 (click Create/Save to apply)', 'success');
        }
      } catch (err: any) {
        console.warn('Album poster load notice:', err);
        setAlbumPosterUploadError('Failed to load poster image.');
      } finally {
        setAlbumPosterUploading(false);
        e.target.value = '';
      }
    }
  };

  // Helper to generate clean, URL-friendly slug from title
  const generateAlbumSlug = (title: string): string => {
    const slug = title
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 35);
    return slug || 'event';
  };

  // Save or Update Album
  const handleSaveAlbum = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!albumTitle.trim()) {
      showNotificationToast('Please enter an album name.', 'error');
      return;
    }
    if (!albumPosterUrl.trim()) {
      showNotificationToast('Please upload or specify an album poster image.', 'error');
      return;
    }

    try {
      const cleanSlug = generateAlbumSlug(albumTitle);

      // Determine album ID:
      // When editing an existing album, ALWAYS keep the canonical ID strictly unchanged!
      // This guarantees the public link and QR code NEVER change, even if album title or details are updated.
      let canonicalId: string;
      const aliasIds: string[] = editingAlbum?.aliasIds ? [...editingAlbum.aliasIds] : [];

      if (editingAlbum) {
        canonicalId = getCanonicalAlbumId(editingAlbum.id);
        if (editingAlbum.id && !aliasIds.includes(editingAlbum.id)) {
          aliasIds.push(editingAlbum.id);
        }
      } else {
        canonicalId = getCanonicalAlbumId(`${cleanSlug}-${Date.now()}`);
      }
      aliasIds.push(canonicalId);
      aliasIds.push(`album-${canonicalId}`);

      // Configure Album About (1 Main Person + 4 Team Members + Story)
      // Preserves existing about if user was only editing other album details
      const resolvedAlbumTeam = albumTeamEnabled
        ? (albumTeamMembers.length > 0
            ? albumTeamMembers.slice(0, 4).map(t => ({
                id: t.id || `team-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
                name: t.name.trim(),
                role: t.role?.trim() || '',
                photoUrl: t.photoUrl.trim(),
              }))
            : editingAlbum?.aboutAlbum?.teamMembers)
        : [];
      const aboutAlbum: EventAboutInfo | undefined =
        isAlbumAboutExpanded &&
        (albumMainPersonName.trim() ||
        albumMainPersonPhoto.trim() ||
        albumAboutStory.trim() ||
        (resolvedAlbumTeam && resolvedAlbumTeam.length > 0))
          ? {
              mainPersonName: albumMainPersonName.trim() || editingAlbum?.aboutAlbum?.mainPersonName,
              mainPersonPhoto: albumMainPersonPhoto.trim() || editingAlbum?.aboutAlbum?.mainPersonPhoto,
              mainPersonTitle: albumMainPersonTitle.trim() || editingAlbum?.aboutAlbum?.mainPersonTitle,
              description: albumAboutStory.trim() || editingAlbum?.aboutAlbum?.description,
              teamMembers: resolvedAlbumTeam,
            }
          : isAlbumAboutExpanded
            ? editingAlbum?.aboutAlbum
            : undefined;

      // Configure Photographer Profile (Appears on Poster button with Big Photo)
      // Strictly preserves previously created photographer profile when making changes to album
      const photographer: AlbumPhotographer | undefined =
        albumPhotographerName.trim() || albumPhotographerPhoto.trim()
          ? {
              name: albumPhotographerName.trim() || editingAlbum?.photographer?.name || '',
              photoUrl: albumPhotographerPhoto.trim() || editingAlbum?.photographer?.photoUrl || '',
              title: albumPhotographerTitle.trim() || editingAlbum?.photographer?.title || undefined,
              bio: albumPhotographerBio.trim() || editingAlbum?.photographer?.bio || undefined,
              instagram: albumPhotographerInstagram.trim() || editingAlbum?.photographer?.instagram || undefined,
              phone: albumPhotographerPhone.trim() || editingAlbum?.photographer?.phone || undefined,
            }
          : isAlbumPhotographerExplicitlyRemoved
            ? undefined
            : editingAlbum?.photographer;

      const nowISO = new Date().toISOString();
      const newAlbum: AlbumItem = {
        id: canonicalId,
        title: albumTitle.trim(),
        coverImage: albumPosterUrl.trim(),
        description: albumDescription.trim(),
        date: albumDate.trim() || new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' }),
        createdAt: editingAlbum?.createdAt || nowISO,
        updatedAt: nowISO,
        eventIds: editingAlbum?.eventIds || [],
        aliasIds: Array.from(new Set(aliasIds)),
        faceSearchEnabled: albumFaceSearchEnabled,
        ...(aboutAlbum ? { aboutAlbum } : {}),
        ...(photographer ? { photographer } : {}),
      };

      await saveAlbum(newAlbum, editingAlbum?.id);

      setAlbums(prev => {
        const filtered = prev.filter(
          a =>
            a.id !== canonicalId &&
            a.id !== `album-${canonicalId}` &&
            (!editingAlbum || (a.id !== editingAlbum.id && a.id !== `album-${editingAlbum.id}`))
        );
        return [newAlbum, ...filtered];
      });

      showNotificationToast(
        editingAlbum ? `Album "${newAlbum.title}" updated successfully!` : `Album "${newAlbum.title}" created successfully!`,
        'success'
      );

      setEditingAlbum(null);
      setAlbumTitle('');
      setAlbumPosterUrl('');
      setAlbumDescription('');
      setAlbumDate('');
      setAlbumPosterUploadError('');
      setAlbumMainPersonName('');
      setAlbumMainPersonPhoto('');
      setAlbumMainPersonTitle('');
      setAlbumAboutStory('');
      setAlbumTeamMembers([]);
      setIsAlbumAboutExpanded(false);
      setAlbumPhotographerName('');
      setAlbumPhotographerTitle('');
      setAlbumPhotographerPhoto('');
      setAlbumPhotographerBio('');
      setAlbumPhotographerInstagram('');
      setAlbumPhotographerPhone('');
      setIsAlbumPhotographerExpanded(false);
      setIsAlbumPhotographerExplicitlyRemoved(false);
      setAlbumFaceSearchEnabled(false);
      setAlbumTeamEnabled(false);
    } catch (err: any) {
      console.error('Error saving album:', err);
      showNotificationToast(err?.message || 'Failed to save album', 'error');
    }
  };

  const handleCopyAlbumShareLink = (alb: AlbumItem) => {
    const fullUrl = getAlbumShareUrl(alb.id);
    if (navigator.clipboard) {
      navigator.clipboard.writeText(fullUrl);
      setCopiedAlbumId(alb.id);
      setTimeout(() => setCopiedAlbumId(null), 3000);
      showNotificationToast(`Album share link copied: ${fullUrl}`, 'success');
    }
  };

  const openCreateAlbumEventModal = (alb: AlbumItem) => {
    setEditingEvent(null);
    setEventTitle('');
    setEventDate('');
    setEventLocation('');
    setEventDescription('');
    setEventCoverUrl('');
    setEventCoverUploadError('');
    setUseSameAsAlbumAbout(false);
    setAboutMainPersonName('');
    setAboutMainPersonPhoto('');
    setAboutMainPersonTitle('');
    setAboutDescription('');
    setAboutTeamMembers([]);
    setIsEventLeadPersonOpen(false);
    setIsAboutSectionExpanded(false);
    setEventAboutEnabled(false);
    setEventTeamEnabled(false);
    setEventAlbumId(alb.id);
    setEventShowOnMainSite(false);
    setEventFaceSearchEnabled(false);
    setAlbumEventModalTarget({ album: alb, editingEvent: null });
  };

  const openEditAlbumEventModal = (alb: AlbumItem, ev: EventItem) => {
    setEditingEvent(ev);
    setEventTitle(ev.title || '');
    setEventDate(ev.date || '');
    setEventLocation(ev.location || '');
    setEventDescription(ev.description || '');
    setEventCoverUrl(ev.coverImage || '');
    setEventCoverUploadError('');
    setAboutMainPersonName(ev.aboutEvent?.mainPersonName || '');
    setAboutMainPersonPhoto(ev.aboutEvent?.mainPersonPhoto || '');
    setAboutMainPersonTitle(ev.aboutEvent?.mainPersonTitle || '');
    setAboutDescription(ev.aboutEvent?.description || '');
    const evTeam = ev.aboutEvent?.teamMembers ? ev.aboutEvent.teamMembers.map(t => ({ ...t, role: t.role || '' })) : [];
    setAboutTeamMembers(evTeam);
    setIsEventLeadPersonOpen(Boolean(ev.aboutEvent?.mainPersonName || ev.aboutEvent?.mainPersonPhoto));
    setEventAlbumId(alb.id);
    setEventShowOnMainSite(ev.showOnMainSite ?? false);
    setEventFaceSearchEnabled(false);
    const hasAbout = Boolean(
      ev.aboutEvent?.mainPersonName ||
      ev.aboutEvent?.mainPersonPhoto ||
      ev.aboutEvent?.description ||
      evTeam.length > 0
    );
    setEventAboutEnabled(hasAbout);
    setEventTeamEnabled(evTeam.length > 0);
    setIsAboutSectionExpanded(hasAbout);

    const isSameAsAlbum =
      Boolean(alb.aboutAlbum) &&
      alb.aboutAlbum?.mainPersonName === ev.aboutEvent?.mainPersonName &&
      alb.aboutAlbum?.description === ev.aboutEvent?.description;
    setUseSameAsAlbumAbout(Boolean(isSameAsAlbum));

    setAlbumEventModalTarget({ album: alb, editingEvent: ev });
  };

  const handleCloseAlbumEventModal = () => {
    setAlbumEventModalTarget(null);
    setEditingEvent(null);
    setEventTitle('');
    setEventDate('');
    setEventLocation('');
    setEventDescription('');
    setEventCoverUrl('');
    setEventCoverUploadError('');
    setAboutMainPersonName('');
    setAboutMainPersonPhoto('');
    setAboutMainPersonTitle('');
    setAboutDescription('');
    setAboutTeamMembers([]);
    setEventAlbumId('');
    setEventShowOnMainSite(false);
    setEventFaceSearchEnabled(false);
    setEventAboutEnabled(false);
    setEventTeamEnabled(false);
    setIsAboutSectionExpanded(false);
    setIsEventLeadPersonOpen(false);
    setUseSameAsAlbumAbout(false);
  };

  const handleSaveAlbumEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!albumEventModalTarget) return;
    const { album: targetAlb, editingEvent: targetEv } = albumEventModalTarget;

    if (!eventTitle.trim()) {
      showNotificationToast('Please enter an event title.', 'error');
      return;
    }

    const trimmedAlbumTeam = eventTeamEnabled
      ? aboutTeamMembers
          .slice(0, 5)
          .map(t => ({
            id: t.id || `team-${Date.now()}-${Math.random()}`,
            name: t.name.trim(),
            role: t.role.trim(),
            photoUrl: t.photoUrl.trim(),
          }))
          .filter(t => t.name || t.role || t.photoUrl)
      : [];

    const aboutEvent: EventAboutInfo | undefined =
      eventAboutEnabled &&
      (aboutMainPersonName.trim() ||
        aboutMainPersonPhoto.trim() ||
        aboutDescription.trim() ||
        trimmedAlbumTeam.length > 0)
        ? {
            mainPersonName: aboutMainPersonName.trim(),
            mainPersonPhoto: aboutMainPersonPhoto.trim(),
            mainPersonTitle: aboutMainPersonTitle.trim(),
            description: aboutDescription.trim(),
            teamMembers: trimmedAlbumTeam,
          }
        : undefined;

    const cleanEventSlug = generateAlbumSlug(eventTitle);

    let eventId: string;
    let oldEventIdToMigrate: string | null = null;

    if (targetEv) {
      // Strictly preserve event ID on edit so links, QR codes, and bookmarks never change
      eventId = targetEv.id;
    } else {
      eventId = `${cleanEventSlug}-${Date.now()}`;
    }

    const newEvent: EventItem = {
      id: eventId,
      title: eventTitle.trim(),
      date: eventDate.trim() || new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }),
      location: eventLocation.trim() || 'Worldwide',
      description: eventDescription.trim() || `Curated event for ${targetAlb.title}`,
      coverImage:
        eventCoverUrl.trim() ||
        targetAlb.coverImage ||
        'https://images.unsplash.com/photo-1519741497674-611481863552?auto=format&fit=crop&w=1200&q=80',
      featured: true,
      albumId: targetAlb.id,
      showOnMainSite: eventShowOnMainSite,
      faceSearchEnabled: false,
      ...(aboutEvent ? { aboutEvent } : {}),
      ...(targetEv
        ? {
            timestamp: getEventTimestamp(targetEv) || targetEv.timestamp,
            createdAt: targetEv.createdAt || (targetEv.timestamp ? new Date(targetEv.timestamp).toISOString() : undefined),
            order: targetEv.order,
            updatedAt: new Date().toISOString(),
          }
        : {
            timestamp: Date.now(),
            createdAt: new Date().toISOString(),
          }),
    };

    try {
      await saveEvent(newEvent, oldEventIdToMigrate || undefined);

      // If legacy event was migrated, update photos
      if (oldEventIdToMigrate && oldEventIdToMigrate !== eventId) {
        const affectedPhotos = photos.filter(p => p.eventId === oldEventIdToMigrate);
        for (const p of affectedPhotos) {
          await savePhoto({ ...p, eventId });
        }
        if (affectedPhotos.length > 0) {
          onPhotosChange();
        }
      }

      // Link to album eventIds (new events are placed at the very front / index 0)
      const currentIds = targetAlb.eventIds || [];
      const updatedIds = currentIds.map(id => (id === oldEventIdToMigrate ? eventId : id));
      if (!updatedIds.includes(newEvent.id)) {
        updatedIds.unshift(newEvent.id);
      }
      const canonicalAlbId = getCanonicalAlbumId(targetAlb.id);
      const updatedAlb: AlbumItem = {
        ...targetAlb,
        id: canonicalAlbId,
        eventIds: updatedIds,
        updatedAt: new Date().toISOString(),
        ...(aboutEvent && (!targetAlb.aboutAlbum || !targetAlb.aboutAlbum.mainPersonName)
          ? { aboutAlbum: aboutEvent }
          : {}),
      };
      await saveAlbum(updatedAlb);
      setAlbums(prev => prev.map(a => (a.id === canonicalAlbId || a.id === targetAlb.id ? updatedAlb : a)));

      onEventsChange();
      showNotificationToast(
        targetEv
          ? `Event "${newEvent.title}" updated in album "${targetAlb.title}"!`
          : `New Event "${newEvent.title}" created in album "${targetAlb.title}"!`,
        'success'
      );

      // Close modal & reset all fields
      handleCloseAlbumEventModal();
    } catch (err: any) {
      showNotificationToast(err?.message || 'Failed to save event to album', 'error');
    }
  };

  const handleStartCreateEventInAlbum = (alb: AlbumItem) => {
    openCreateAlbumEventModal(alb);
  };

  const handleRemoveEventFromAlbum = async (alb: AlbumItem, eventId: string) => {
    try {
      const canonicalAlbId = getCanonicalAlbumId(alb.id);
      const updatedIds = (alb.eventIds || []).filter(id => id !== eventId);
      const updatedAlb: AlbumItem = {
        ...alb,
        id: canonicalAlbId,
        eventIds: updatedIds,
        updatedAt: new Date().toISOString(),
      };
      await saveAlbum(updatedAlb);
      setAlbums(prev => prev.map(a => (a.id === canonicalAlbId || a.id === alb.id ? updatedAlb : a)));

      const ev = events.find(e => e.id === eventId);
      if (ev) {
        const updatedEv = { ...ev, albumId: undefined, showOnMainSite: true };
        await saveEvent(updatedEv);
        onEventsChange();
      }
      showNotificationToast('Event removed from album successfully.', 'success');
    } catch (err: any) {
      showNotificationToast(err?.message || 'Failed to remove event from album.', 'error');
    }
  };

  // 1-Click Sync Album Team & Lead Person to All Events inside an Album
  const handleSyncAlbumTeamToAllEvents = async (
    targetAlb: AlbumItem,
    customTeam?: { id: string; name: string; role: string; photoUrl: string }[],
    customMainPerson?: { name?: string; title?: string; photo?: string },
    customStory?: string
  ) => {
    const albCanonicalId = getCanonicalAlbumId(targetAlb.id);
    const targetEvents = events.filter(
      e =>
        e.albumId === targetAlb.id ||
        e.albumId === albCanonicalId ||
        (e.albumId && getCanonicalAlbumId(e.albumId) === albCanonicalId) ||
        (targetAlb.eventIds && targetAlb.eventIds.includes(e.id))
    );

    if (targetEvents.length === 0) {
      showNotificationToast(
        `No events currently linked to album "${targetAlb.title}". Create or assign events first.`,
        'info'
      );
      return;
    }

    const teamToApply =
      customTeam !== undefined
        ? customTeam
        : targetAlb.aboutAlbum?.teamMembers || [];

    const leadName =
      customMainPerson?.name !== undefined
        ? customMainPerson.name
        : targetAlb.aboutAlbum?.mainPersonName || '';
    const leadTitle =
      customMainPerson?.title !== undefined
        ? customMainPerson.title
        : targetAlb.aboutAlbum?.mainPersonTitle || '';
    const leadPhoto =
      customMainPerson?.photo !== undefined
        ? customMainPerson.photo
        : targetAlb.aboutAlbum?.mainPersonPhoto || '';
    const story =
      customStory !== undefined
        ? customStory
        : targetAlb.aboutAlbum?.description || '';

    if (teamToApply.length === 0 && !leadName && !story) {
      showNotificationToast(
        'Please add team members or lead person to this album first before applying to events.',
        'error'
      );
      return;
    }

    setIsSyncingAlbumTeam(targetAlb.id);
    try {
      let updatedCount = 0;
      for (const ev of targetEvents) {
        const existingAbout = ev.aboutEvent;
        const updatedAbout: EventAboutInfo = {
          mainPersonName: leadName || existingAbout?.mainPersonName || '',
          mainPersonTitle: leadTitle || existingAbout?.mainPersonTitle || '',
          mainPersonPhoto: leadPhoto || existingAbout?.mainPersonPhoto || '',
          description: existingAbout?.description || story || ev.description || '',
          teamMembers: teamToApply.map(t => ({
            id: t.id || `team-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
            name: t.name,
            role: t.role || '',
            photoUrl: t.photoUrl || '',
          })),
        };

        const updatedEv: EventItem = {
          ...ev,
          aboutEvent: updatedAbout,
          updatedAt: new Date().toISOString(),
        };

        await saveEvent(updatedEv);
        updatedCount++;
      }

      onEventsChange();
      showNotificationToast(
        `⚡ Applied same team to all ${updatedCount} event${updatedCount === 1 ? '' : 's'} in "${targetAlb.title}"!`,
        'success'
      );
    } catch (err: any) {
      console.error('Failed to sync team to album events:', err);
      showNotificationToast('Failed to sync team to events: ' + (err?.message || 'Unknown error'), 'error');
    } finally {
      setIsSyncingAlbumTeam(null);
    }
  };

  const handleCopyTeamFromAlbum = (albId: string) => {
    const alb = albums.find(
      a =>
        a.id === albId ||
        a.id === `album-${albId}` ||
        a.id === getCanonicalAlbumId(albId)
    );
    if (!alb) {
      showNotificationToast('Album not found.', 'error');
      return;
    }
    if (
      !alb.aboutAlbum ||
      (!alb.aboutAlbum.teamMembers?.length &&
        !alb.aboutAlbum.mainPersonName &&
        !alb.aboutAlbum.description)
    ) {
      showNotificationToast(`Album "${alb.title}" does not have team members configured yet.`, 'info');
      return;
    }

    if (alb.aboutAlbum.mainPersonName) setAboutMainPersonName(alb.aboutAlbum.mainPersonName);
    if (alb.aboutAlbum.mainPersonTitle) setAboutMainPersonTitle(alb.aboutAlbum.mainPersonTitle);
    if (alb.aboutAlbum.mainPersonPhoto) setAboutMainPersonPhoto(alb.aboutAlbum.mainPersonPhoto);
    if (alb.aboutAlbum.description && !aboutDescription.trim()) setAboutDescription(alb.aboutAlbum.description);
    if (alb.aboutAlbum.teamMembers && alb.aboutAlbum.teamMembers.length > 0) {
      setAboutTeamMembers(alb.aboutAlbum.teamMembers.map(t => ({ ...t, role: t.role || '' })));
    }
    setIsEventLeadPersonOpen(Boolean(alb.aboutAlbum.mainPersonName || alb.aboutAlbum.mainPersonPhoto));
    setIsAboutSectionExpanded(true);
    showNotificationToast(`Copied team & details from Album "${alb.title}"!`, 'success');
  };

  const handleCopyTeamFromEvent = (evId: string) => {
    const srcEv = events.find(e => e.id === evId);
    if (!srcEv || !srcEv.aboutEvent) {
      showNotificationToast('Selected event does not have team members.', 'info');
      return;
    }
    if (srcEv.aboutEvent.mainPersonName) setAboutMainPersonName(srcEv.aboutEvent.mainPersonName);
    if (srcEv.aboutEvent.mainPersonTitle) setAboutMainPersonTitle(srcEv.aboutEvent.mainPersonTitle);
    if (srcEv.aboutEvent.mainPersonPhoto) setAboutMainPersonPhoto(srcEv.aboutEvent.mainPersonPhoto);
    if (srcEv.aboutEvent.teamMembers && srcEv.aboutEvent.teamMembers.length > 0) {
      setAboutTeamMembers(srcEv.aboutEvent.teamMembers.map(t => ({ ...t, role: t.role || '' })));
    }
    setIsEventLeadPersonOpen(Boolean(srcEv.aboutEvent.mainPersonName || srcEv.aboutEvent.mainPersonPhoto));
    setIsAboutSectionExpanded(true);
    showNotificationToast(`Copied team from event "${srcEv.title}"!`, 'success');
  };

  // Handle Event Cover Photo Upload to R2
  const handleEventCoverUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const file = e.target.files[0];
      setEventCoverUploading(true);
      setEventCoverUploadError('');
      try {
        const coverUrl = await uploadOptimizedCoverAsset(file, 1280, 0.82, 'event-cover');
        if (coverUrl) {
          setEventCoverUrl(coverUrl.startsWith('/api/') ? getApiUrl(coverUrl) : coverUrl);
          showNotificationToast('Event cover uploaded to R2 (click Create/Save to apply)', 'success');
        } else {
          setEventCoverUploadError('Could not process this cover photo. Please try a JPG, PNG, or WebP file.');
          showNotificationToast('Could not read cover photo. Please try JPG/PNG/WebP.', 'error');
        }
      } catch (err: any) {
        console.warn('Event cover load notice:', err);
        const msg = err?.message || 'Failed to upload cover photo.';
        setEventCoverUploadError(msg);
        showNotificationToast(msg, 'error');
      } finally {
        setEventCoverUploading(false);
        e.target.value = '';
      }
    }
  };

  // Handle Event Creation / Update
  const handleSaveEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (eventCoverUploading || eventSaving) return;
    if (!eventTitle.trim()) {
      setEventErrorMsg('Please enter an Event Name before saving.');
      showNotificationToast('Please enter an Event Name.', 'error');
      return;
    }

    setEventSaving(true);
    setEventErrorMsg('');

    try {
      const trimmedTeam = eventTeamEnabled
        ? aboutTeamMembers
            .slice(0, 5)
            .map(t => ({
              id: t.id || `team-${Date.now()}-${Math.random()}`,
              name: t.name.trim(),
              role: t.role.trim(),
              photoUrl: t.photoUrl.trim(),
            }))
            .filter(t => t.name || t.role || t.photoUrl)
        : [];

      const aboutEvent: EventAboutInfo | undefined =
        eventAboutEnabled &&
        (aboutMainPersonName.trim() ||
          aboutMainPersonPhoto.trim() ||
          aboutDescription.trim() ||
          trimmedTeam.length > 0)
          ? {
              mainPersonName: aboutMainPersonName.trim(),
              mainPersonPhoto: aboutMainPersonPhoto.trim(),
              mainPersonTitle: aboutMainPersonTitle.trim(),
              description: aboutDescription.trim(),
              teamMembers: trimmedTeam,
            }
          : undefined;

      const cleanEventSlug = generateAlbumSlug(eventTitle);

      let eventId: string;
      let oldEventIdToMigrate: string | null = null;

      if (editingEvent) {
        // Strictly preserve event ID on edit so links, QR codes, and bookmarks never change
        eventId = editingEvent.id;
      } else {
        eventId = `${cleanEventSlug}-${Date.now()}`;
      }

      const resolvedAlbumId = editingEvent?.albumId || undefined;
      const newEvent: EventItem = {
        id: eventId,
        title: eventTitle.trim(),
        date: eventDate.trim() || new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }),
        location: eventLocation.trim() || 'Worldwide',
        description: eventDescription.trim() || 'Curated event photography album.',
        coverImage:
          (eventCoverUrl.trim().startsWith('/api/') ? getApiUrl(eventCoverUrl.trim()) : eventCoverUrl.trim()) ||
          'https://images.unsplash.com/photo-1519741497674-611481863552?auto=format&fit=crop&w=1200&q=80',
        featured: true,
        ...(resolvedAlbumId ? { albumId: resolvedAlbumId } : {}),
        showOnMainSite: resolvedAlbumId ? (editingEvent?.showOnMainSite ?? true) : true,
        faceSearchEnabled: resolvedAlbumId ? false : eventFaceSearchEnabled,
        ...(aboutEvent ? { aboutEvent } : {}),
        ...(editingEvent
          ? {
              timestamp: getEventTimestamp(editingEvent) || editingEvent.timestamp,
              createdAt: editingEvent.createdAt || (editingEvent.timestamp ? new Date(editingEvent.timestamp).toISOString() : undefined),
              order: editingEvent.order,
              updatedAt: new Date().toISOString(),
            }
          : {
              timestamp: Date.now(),
              createdAt: new Date().toISOString(),
            }),
      };

      await saveEvent(newEvent, oldEventIdToMigrate || undefined);

      if (oldEventIdToMigrate && oldEventIdToMigrate !== eventId) {
        const affectedPhotos = photos.filter(p => p.eventId === oldEventIdToMigrate);
        for (const p of affectedPhotos) {
          await savePhoto({ ...p, eventId });
        }
        if (affectedPhotos.length > 0) {
          onPhotosChange();
        }
      }

      setEventSuccessMsg(editingEvent ? 'Event updated successfully in Cloudflare D1!' : 'New Event created & saved to your website!');
      showNotificationToast(
        editingEvent ? `Event "${newEvent.title}" updated!` : `Event "${newEvent.title}" created & live on website!`,
        'success'
      );
      setTimeout(() => setEventSuccessMsg(''), 4000);

      // Reset Form
      setEventTitle('');
      setEventDate('');
      setEventLocation('');
      setEventDescription('');
      setEventCoverUrl('');
      setEventCoverUploadError('');
      setAboutMainPersonName('');
      setAboutMainPersonPhoto('');
      setAboutMainPersonTitle('');
      setAboutDescription('');
      setAboutTeamMembers([]);
      setEventAboutEnabled(false);
      setEventTeamEnabled(false);
      setIsAboutSectionExpanded(false);
      setIsEventLeadPersonOpen(false);
      setEventAlbumId('');
      setEventFaceSearchEnabled(false);
      setEditingEvent(null);
      onEventsChange();
    } catch (err: any) {
      const msg = err?.message || 'Failed to save event to Cloudflare D1. Please try again.';
      setEventErrorMsg(msg);
      showNotificationToast(msg, 'error');
    } finally {
      setEventSaving(false);
    }
  };

  // Delete Event (Opens in-app confirmation modal)
  const handleDeleteEvent = async (eventId: string, title: string) => {
    setDeleteTarget({ type: 'event', id: eventId, title });
  };

  // Core universal delete executor: completely replaces window.confirm with in-app modal
  const confirmExecuteDelete = async () => {
    if (!deleteTarget) return;
    setDeleteInProgress(true);
    try {
      if (deleteTarget.type === 'album') {
        const res = await deleteAlbum(deleteTarget.id, {
          cascadeEventsAndPhotos: true,
          allEvents: events,
          allPhotos: photos,
        });
        setAlbums(prev => prev.filter(a => a.id !== deleteTarget.id && a.id !== `album-${deleteTarget.id}`));
        onEventsChange();
        onPhotosChange();
        showNotificationToast(
          res.deletedEventsCount > 0
            ? `Album "${deleteTarget.title}" along with ${res.deletedEventsCount} event(s) and ${res.deletedPhotosCount} photo(s) permanently deleted from database & Cloudflare R2.`
            : `Album "${deleteTarget.title}" permanently deleted from database & Cloudflare R2.`,
          'success'
        );
      } else if (deleteTarget.type === 'album_event') {
        const eventId = deleteTarget.id;
        const targetAlbumId = deleteTarget.extra?.albumId;
        const targetAlb = albums.find(a => a.id === targetAlbumId || a.id === `album-${targetAlbumId}` || (a.eventIds && a.eventIds.includes(eventId)));

        // deleteEvent removes event from RTDB, all its photos from RTDB & R2, and removes this eventId from album.eventIds in RTDB
        const res = await deleteEvent(eventId, photos);

        if (targetAlb) {
          const canonicalAlbId = getCanonicalAlbumId(targetAlb.id);
          const updatedEventIds = (targetAlb.eventIds || []).filter(id => id !== eventId);
          const updatedAlb: AlbumItem = {
            ...targetAlb,
            id: canonicalAlbId,
            eventIds: updatedEventIds,
            updatedAt: new Date().toISOString(),
          };
          await saveAlbum(updatedAlb);
          setAlbums(prev => prev.map(a => (a.id === canonicalAlbId || a.id === targetAlb.id ? updatedAlb : a)));
        }

        onEventsChange();
        onPhotosChange();
        showNotificationToast(
          `Event "${deleteTarget.title}" and ${res.deletedPhotoCount} photo(s) permanently deleted from database & Cloudflare R2. Album "${targetAlb?.title || 'Album'}" and remaining events are safe.`,
          'success'
        );
      } else if (deleteTarget.type === 'photo') {
        const p = deleteTarget.extra as PhotoItem;
        const storageTarget = p?.storageKey || p?.url;
        const deleteRes = await deletePhoto(deleteTarget.id, storageTarget);
        onPhotosChange();
        showNotificationToast(
          deleteRes.r2Deleted
            ? `Photo "${deleteTarget.title}" permanently deleted from database & Cloudflare R2 storage.`
            : `Photo "${deleteTarget.title}" permanently deleted from database & storage.`,
          'success'
        );
        if (editingPhoto && editingPhoto.id === deleteTarget.id) {
          setEditingPhoto(null);
        }
      } else if (deleteTarget.type === 'event') {
        const res = await deleteEvent(deleteTarget.id, photos);
        onEventsChange();
        onPhotosChange();
        showNotificationToast(`Event "${deleteTarget.title}" and ${res.deletedPhotoCount} associated photo(s) permanently deleted from database & Cloudflare R2.`, 'success');
      } else if (deleteTarget.type === 'user') {
        await deleteUser(deleteTarget.id);
        await loadUsersList();
        showNotificationToast(`Staff account "${deleteTarget.title}" deleted successfully.`, 'success');
      } else if (deleteTarget.type === 'message') {
        await deleteMessage(deleteTarget.id);
        onMessagesChange();
        showNotificationToast('Message permanently deleted.', 'success');
      } else if (deleteTarget.type === 'link_gallery') {
        // deleteLinkGallery permanently cleans RTDB nodes, photos matching gallery, and Cloudflare R2 files
        await deleteLinkGallery(deleteTarget.id);
        await loadLinkGalleriesList();
        showNotificationToast(
          `Link Gallery "${deleteTarget.title}" permanently deleted from database & Cloudflare R2. The link is now terminated.`,
          'success'
        );
      }
      setDeleteTarget(null);
    } catch (err: any) {
      showNotificationToast(`Deletion failed: ${err?.message || 'Error occurred'}`, 'error');
    } finally {
      setDeleteInProgress(false);
    }
  };

  // File selection for Photo Upload (supports 1 to 500+ photos completely lag-free with memory cleanup)
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const files = Array.from(e.target.files);

      // Clean up previous blob URLs to immediately free memory
      previewUrls.forEach(url => {
        try { URL.revokeObjectURL(url); } catch {}
      });

      setSelectedFiles(files);

      // Memory & Performance Guard: Generate visual previews only for the first 16 photos.
      // Decoding hundreds of high-res DSLR files in the DOM at once freezes browser tabs!
      const previewLimit = 16;
      const urls = files.slice(0, previewLimit).map(f => URL.createObjectURL(f));
      setPreviewUrls(urls);
      setUploadErrorMsg('');
      setUploadProgressItems(
        files.slice(0, 20).map(f => ({
          name: f.name,
          status: `Ready (${formatBytes(f.size)})`,
          done: false,
        }))
      );
    }
  };

  const handleRemoveFile = (index: number) => {
    if (previewUrls[index]) {
      try { URL.revokeObjectURL(previewUrls[index]); } catch {}
    }
    setSelectedFiles(prev => prev.filter((_, i) => i !== index));
    setPreviewUrls(prev => prev.filter((_, i) => i !== index));
    setUploadProgressItems(prev => prev.filter((_, i) => i !== index));
  };

  // Cancel In-Flight Upload and clean up any uploaded photos from Cloudflare R2
  const handleCancelPhotoUpload = async () => {
    if (!uploading && !uploadAbortControllerRef.current) return;

    setIsCancellingUpload(true);
    setUploadStatusText('Cancelling upload and cleaning up Cloudflare R2 storage...');

    // 1. Instantly abort all active in-flight network requests
    if (uploadAbortControllerRef.current) {
      uploadAbortControllerRef.current.abort();
      uploadAbortControllerRef.current = null;
    }

    const uploadedItems = [...uploadedBatchItemsRef.current];
    uploadedBatchItemsRef.current = [];

    try {
      // 2. Permanently delete all photos from this batch that already finished uploading to Cloudflare R2
      const keysToDelete = uploadedItems.map(item => item.key || item.url).filter(Boolean);
      if (keysToDelete.length > 0) {
        await deletePhotosFromR2(keysToDelete);
      }

      // 3. Remove any saved photo documents from Firestore / localStorage
      for (const item of uploadedItems) {
        if (item.id) {
          try {
            await deletePhoto(item.id, item.key || item.url);
          } catch {}
        }
      }

      onPhotosChange();

      // 4. Free up memory & clear form
      previewUrls.forEach(url => {
        try { URL.revokeObjectURL(url); } catch {}
      });
      setSelectedFiles([]);
      setPreviewUrls([]);
      setUploadProgressItems([]);
      setUploading(false);

      const cleanMsg = uploadedItems.length > 0
        ? `Upload cancelled. ${uploadedItems.length} uploaded photograph(s) removed from Cloudflare R2.`
        : 'Photo upload cancelled.';
      setUploadErrorMsg(cleanMsg);
      showNotificationToast(cleanMsg, 'info');
    } catch (err: any) {
      console.warn('Error during upload cancellation cleanup:', err);
      setUploadErrorMsg('Upload cancelled.');
    } finally {
      setIsCancellingUpload(false);
      setUploading(false);
      setUploadStatusText('');
    }
  };

  // Submit Photo Upload (High-Throughput Streaming Upload with 100% Original DSLR Quality Preservation)
  const handlePhotoUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedFiles.length === 0) {
      setUploadErrorMsg('Please select at least one photo file to upload.');
      return;
    }
    if (!uploadEventId) {
      setUploadErrorMsg('Please select a target event for this photo.');
      return;
    }

    setUploading(true);
    setIsCancellingUpload(false);
    setUploadErrorMsg('');
    setUploadSuccessMsg('');

    uploadAbortControllerRef.current = new AbortController();
    uploadedBatchItemsRef.current = [];
    const { signal } = uploadAbortControllerRef.current;

    const totalFiles = selectedFiles.length;
    let completedCount = 0;
    let lastErrorMessage = '';
    const batchBaseTime = Date.now();
    const accumulatedPhotos: PhotoItem[] = [];
    const targetUploadEvent = events.find(ev => ev.id === uploadEventId);
    const shouldAutoIndexFaces = autoIndexFacesOnUpload;
    let faceQueue: Promise<void> = Promise.resolve();
    let indexedPhotosCount = 0;
    let indexedFacesTotal = 0;
    const pendingFaceBatch: { photoId: string; eventId: string; descriptors: number[][] }[] = [];
    let lastRenderTime = 0;

    if (shouldAutoIndexFaces) {
      ensureAdminFaceModelsLoaded().catch(() => {});
    }

    setUploadStatusText(
      shouldAutoIndexFaces
        ? `Uploading & indexing 0 of ${totalFiles} photos...`
        : `Uploading 0 of ${totalFiles} photos in 100% original quality...`
    );

    const initialItems = selectedFiles.slice(0, 20).map(f => ({
      name: f.name,
      status: 'Queued for original quality streaming...',
      done: false,
    }));
    setUploadProgressItems(initialItems);

    try {
      // Execute concurrent streaming uploads (4 files simultaneously with non-blocking yields + AbortSignal)
      await uploadPhotosInParallel(
        selectedFiles,
        4,
        async (idx, status, isDone, result) => {
          if (signal.aborted) return;
          const now = Date.now();

          if (isDone && result) {
            completedCount++;

            const file = selectedFiles[idx];
            const cleanName = file.name.replace(/\.[^/.]+$/, '').replace(/[-_]/g, ' ');
            const rawFileName = file.name.trim();

            // 1. Check if photo already exists in this event (for auto-replacement and duplicate prevention)
            const existingPhoto = photos.find(p =>
              p.eventId === uploadEventId && (
                p.title?.toLowerCase() === cleanName.toLowerCase() ||
                (p as any).fileName?.toLowerCase() === rawFileName.toLowerCase() ||
                p.storageKey?.toLowerCase().endsWith(rawFileName.toLowerCase()) ||
                p.url?.toLowerCase().includes(encodeURIComponent(rawFileName.toLowerCase()))
              )
            );

            // Re-use existing photo ID so it updates the same photo rather than creating a duplicate
            const photoId = existingPhoto ? existingPhoto.id : `photo-${batchBaseTime}-${idx}-${Math.random().toString(36).substring(2, 6)}`;
            const photoTimestamp = existingPhoto?.timestamp || (batchBaseTime + (totalFiles - idx) * 10);

            // If old photo had a different R2 storage key and is replaced, clean up old R2 file
            if (existingPhoto?.storageKey && existingPhoto.storageKey !== result.key) {
              deletePhotoFromR2(existingPhoto.storageKey).catch(() => {});
            }

            // 2. Generate fast WebP thumbnail (~20KB) for grid
            let thumbUrl = result.thumbnailUrl || '';
            if (!thumbUrl) {
              try {
                const thumbRes = await generateThumbnailBlobFast(file, 480, 0.76);
                if (thumbRes.base64) thumbUrl = thumbRes.base64;
              } catch {}
            }

            // 3. Generate fast HD WebP preview (~200KB - 280KB) for 0.1s instant full-screen display
            let previewUrl = result.previewUrl || '';
            if (!previewUrl) {
              try {
                const previewRes = await generateThumbnailBlobFast(file, 1440, 0.82);
                if (previewRes.base64) previewUrl = previewRes.base64;
              } catch {}
            }

            const newPhoto: PhotoItem = {
              id: photoId,
              eventId: uploadEventId,
              title: cleanName || 'Photograph',
              description: existingPhoto?.description || '',
              url: result.url, // 100% full original DSLR photo for download
              thumbnailUrl: thumbUrl || result.url, // Fast 20KB WebP thumbnail for grid & load more
              previewUrl: previewUrl || result.url, // Fast 250KB WebP preview for modal viewing
              storageKey: result.key,
              aspectRatio: existingPhoto?.aspectRatio || 'wide',
              cameraInfo: existingPhoto?.cameraInfo || '',
              dateAdded: existingPhoto?.dateAdded || new Date(photoTimestamp).toISOString(),
              createdAt: existingPhoto?.createdAt || new Date(photoTimestamp).toISOString(),
              updatedAt: new Date().toISOString(),
              timestamp: photoTimestamp,
              featured: existingPhoto?.featured || false,
              isR2Linked: false,
              source: 'local_upload',
            };
            (newPhoto as any).fileName = rawFileName;

            // Track this item for immediate R2 cleanup if user clicks Cancel
            uploadedBatchItemsRef.current.push({
              id: newPhoto.id,
              key: result.key,
              url: result.url,
            });

            accumulatedPhotos.push(newPhoto);
            if (shouldAutoIndexFaces && file) {
              const capturedFile = file;
              const capturedPhotoId = newPhoto.id;
              const capturedEventId = uploadEventId;
              faceQueue = faceQueue.then(async () => {
                if (signal.aborted) return;
                let descriptors: number[][] = [];
                try {
                  descriptors = await extractFaceDescriptorsFromFile(capturedFile, undefined, signal);
                } catch {
                  descriptors = [];
                }
                indexedPhotosCount++;
                indexedFacesTotal += descriptors.length;
                pendingFaceBatch.push({ photoId: capturedPhotoId, eventId: capturedEventId, descriptors });
                if (pendingFaceBatch.length >= 8) {
                  await saveFaceIndexBatch(pendingFaceBatch.splice(0, pendingFaceBatch.length));
                }
              });
            }

            // Batch save photos every 6 items to prevent main-thread localStorage serialization freezes
            if (accumulatedPhotos.length >= 6) {
              const toSave = accumulatedPhotos.splice(0, accumulatedPhotos.length);
              await savePhotos(toSave);
            }
          } else if (isDone && !result) {
            lastErrorMessage = status;
          }

          // Throttle UI progress updates to prevent high-frequency React re-renders
          if (now - lastRenderTime > 120 || completedCount === totalFiles) {
            lastRenderTime = now;
            const percent = Math.round((completedCount / totalFiles) * 100);
            setUploadStatusText(`Uploading ${completedCount} / ${totalFiles} photos (${percent}%) · 100% Original Quality...`);

            setUploadProgressItems(prev => {
              const copy = [...prev];
              if (idx < 20 && copy[idx]) {
                copy[idx] = {
                  name: selectedFiles[idx].name,
                  status,
                  done: isDone,
                };
              }
              return copy;
            });
          }
        },
        signal
      );

      if (signal.aborted) {
        return;
      }

      if (completedCount === 0) {
        setUploadErrorMsg(lastErrorMessage ? `Upload failed: ${lastErrorMessage}` : 'Upload failed: Photos could not be uploaded to R2 storage. Please check server status.');
        return;
      }

      // Save any remaining photos in the final batch
      if (accumulatedPhotos.length > 0) {
        await savePhotos(accumulatedPhotos);
      }

      if (shouldAutoIndexFaces && !signal.aborted) {
        try {
          setUploadStatusText(`Finishing face indexing (${indexedPhotosCount}/${completedCount} photos)...`);
          await faceQueue;
          if (pendingFaceBatch.length > 0 && !signal.aborted) {
            await saveFaceIndexBatch(pendingFaceBatch.splice(0, pendingFaceBatch.length));
          }
          onEventsChange();
        } catch (faceErr) {
          console.warn('Auto face indexing failed (photos still uploaded):', faceErr);
        }
      }

      const targetEvent = events.find(ev => ev.id === uploadEventId);
      setUploadSuccessMsg(
        shouldAutoIndexFaces && indexedPhotosCount > 0
          ? `⚡ Uploaded ${completedCount} of ${totalFiles} photo${completedCount > 1 ? 's' : ''} to "${targetEvent?.title || 'Selected Event'}" & indexed ${indexedFacesTotal} face${indexedFacesTotal === 1 ? '' : 's'} right at upload time!`
          : `⚡ Successfully uploaded ${completedCount} of ${totalFiles} photograph${completedCount > 1 ? 's' : ''} to "${targetEvent?.title || 'Selected Event'}" in 100% original quality!`
      );

      // Clean up memory and revoke object URLs
      previewUrls.forEach(url => {
        try { URL.revokeObjectURL(url); } catch {}
      });
      setSelectedFiles([]);
      setPreviewUrls([]);
      setUploadProgressItems([]);
      uploadedBatchItemsRef.current = [];
      onPhotosChange();
    } catch (err: any) {
      if (err?.name === 'AbortError' || signal.aborted) {
        // User clicked Cancel Upload, handled by handleCancelPhotoUpload
        return;
      }
      setUploadErrorMsg(err?.message || 'Failed to complete photo upload.');
    } finally {
      uploadAbortControllerRef.current = null;
      setUploading(false);
      setUploadStatusText('');
    }
  };

  // Delete photo (Opens in-app confirmation modal)
  const handleDeletePhoto = async (photo: PhotoItem) => {
    setDeleteTarget({ type: 'photo', id: photo.id, title: photo.title || 'Untitled Photo', extra: photo });
  };

  // Bulk delete selected photos from both Cloudflare R2 and Database
  const handleBulkDeletePhotos = async () => {
    if (selectedPhotoIds.length === 0) return;
    const selectedPhotos = photos.filter(item => selectedPhotoIds.includes(item.id));
    if (selectedPhotos.length === 0) return;

    if (
      !window.confirm(
        `⚠️ Are you sure you want to permanently delete ${selectedPhotos.length} selected photograph(s)?\n\n` +
        `This will permanently remove them from Cloudflare R2 storage and database!`
      )
    ) {
      return;
    }

    setDeleteInProgress(true);
    try {
      const res = await deletePhotosBatch(selectedPhotos);
      onPhotosChange();
      setSelectedPhotoIds([]);
      showNotificationToast(
        `Successfully deleted ${res.deletedCount} photo(s) from database & Cloudflare R2 storage.`,
        'success'
      );
    } catch (err: any) {
      showNotificationToast(`Bulk deletion failed: ${err?.message || 'Error occurred'}`, 'error');
    } finally {
      setDeleteInProgress(false);
    }
  };

  // Delete all photos in the currently filtered event (Permanently from R2 and RTDB)
  const handleDeleteAllPhotosInFilteredEvent = async () => {
    if (adminPhotoEventFilter === 'all') return;
    const targetPhotos = photos.filter(p =>
      adminPhotoEventFilter === 'unassigned' ? !p.eventId : p.eventId === adminPhotoEventFilter
    );
    if (targetPhotos.length === 0) {
      showNotificationToast('No photos found in this event to delete.', 'info');
      return;
    }

    const eventName = adminPhotoEventFilter === 'unassigned'
      ? 'Unassigned'
      : (events.find(e => e.id === adminPhotoEventFilter)?.title || 'Selected Event');

    const confirmed = window.confirm(
      `⚠️ PERMANENT R2 & DATABASE DELETION WARNING:\n\n` +
      `Are you sure you want to permanently delete all ${targetPhotos.length} photographs from "${eventName}"?\n\n` +
      `• Files will be deleted from Cloudflare R2 storage permanently.\n` +
      `• Records will be removed from Cloudflare D1 Database.\n` +
      `• The event album itself will remain safe.\n\n` +
      `This action CANNOT be undone. Proceed?`
    );

    if (!confirmed) return;

    setDeleteInProgress(true);
    try {
      const res = await deletePhotosBatch(targetPhotos);
      onPhotosChange();
      setSelectedPhotoIds([]);
      showNotificationToast(
        `⚡ Successfully deleted ${res.deletedCount} photos from "${eventName}" (Cloudflare R2 & Database)!`,
        'success'
      );
    } catch (err: any) {
      showNotificationToast(`Deletion failed: ${err?.message || 'Error occurred'}`, 'error');
    } finally {
      setDeleteInProgress(false);
    }
  };

  // Handle Replace Photo in Edit Modal (from device file)
  const handleReplacePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0 && editingPhoto) {
      const file = e.target.files[0];
      setReplacePhotoUploading(true);
      setReplacePhotoError('');
      try {
        const photoData = await optimizeCoverImageFast(file, 1600, 0.85);
        const thumbData = await generateThumbnailBlobFast(file, 480, 0.76);
        setEditingPhoto({
          ...editingPhoto,
          url: photoData || editingPhoto.url,
          thumbnailUrl: thumbData.base64 || photoData || editingPhoto.thumbnailUrl,
        });
        showNotificationToast('Photo selected (saved when you click Save Changes)', 'success');
      } catch (err: any) {
        setReplacePhotoError(err?.message || 'Failed to process replacement photo.');
      } finally {
        setReplacePhotoUploading(false);
        e.target.value = '';
      }
    }
  };

  // Add photo(s) to event album by URL
  const handleAddPhotoByUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!urlPhotoInput.trim()) {
      setUploadErrorMsg('Please enter an image URL.');
      return;
    }
    if (!uploadEventId) {
      setUploadErrorMsg('Please select a target event for this photo.');
      return;
    }

    setUrlPhotoSubmitting(true);
    setUploadErrorMsg('');
    setUploadSuccessMsg('');

    try {
      const rawUrls = urlPhotoInput
        .split(/[\n,]/)
        .map(u => u.trim())
        .filter(u => u.length > 5 && (u.startsWith('http://') || u.startsWith('https://') || u.startsWith('data:image/')));

      if (rawUrls.length === 0) {
        setUploadErrorMsg('Please enter a valid image URL starting with http:// or https://');
        setUrlPhotoSubmitting(false);
        return;
      }

      const batchBaseTime = Date.now();
      for (let i = 0; i < rawUrls.length; i++) {
        const u = rawUrls[i];
        const title = urlPhotoTitle.trim() || (rawUrls.length > 1 ? `Photograph ${i + 1}` : 'Curated Photograph');
        const photoTimestamp = batchBaseTime + (rawUrls.length - i) * 10;
        const existingPhoto = photos.find(item =>
          item.eventId === uploadEventId && (
            item.url === u ||
            (title && item.title?.toLowerCase() === title.toLowerCase())
          )
        );
        const photoId = existingPhoto ? existingPhoto.id : `photo-${photoTimestamp}-${i}-${Math.random().toString(36).substring(2, 6)}`;
        let thumbUrl = existingPhoto?.thumbnailUrl || u;
        let prevUrl = existingPhoto?.previewUrl || u;
        if (u.includes('/api/images?key=') && !u.includes('&w=')) {
          thumbUrl = `${u}&w=480&q=70`;
          prevUrl = `${u}&w=1600&q=80`;
        }
        const newPhoto: PhotoItem = {
          id: photoId,
          eventId: uploadEventId,
          title,
          description: existingPhoto?.description || '',
          url: u,
          thumbnailUrl: thumbUrl,
          previewUrl: prevUrl,
          aspectRatio: urlPhotoAspect,
          cameraInfo: existingPhoto?.cameraInfo || '',
          dateAdded: existingPhoto?.dateAdded || new Date(photoTimestamp).toISOString(),
          createdAt: existingPhoto?.createdAt || new Date(photoTimestamp).toISOString(),
          timestamp: existingPhoto?.timestamp || photoTimestamp,
          featured: existingPhoto?.featured || false,
          isR2Linked: true,
          source: 'r2_import',
        };
        await savePhoto(newPhoto);
      }

      const targetEvent = events.find(ev => ev.id === uploadEventId);
      setUploadSuccessMsg(
        `⚡ Successfully added ${rawUrls.length} photo${rawUrls.length > 1 ? 's' : ''} to "${targetEvent?.title || 'Selected Event'}" in Cloudflare D1!`
      );
      setUrlPhotoInput('');
      setUrlPhotoTitle('');
      onPhotosChange();
    } catch (err: any) {
      setUploadErrorMsg(err?.message || 'Failed to save photo by URL.');
    } finally {
      setUrlPhotoSubmitting(false);
    }
  };

  // 1. Scan R2 folder link or prefix
  const handleScanR2Folder = async () => {
    if (!r2FolderInput.trim()) {
      setR2FolderError('Please enter a Cloudflare R2 folder link or prefix.');
      return;
    }

    setR2FolderError('');
    setR2FolderScanning(true);
    setR2FolderScanResult(null);

    try {
      const result = await scanR2Folder(r2FolderInput.trim());
      if (result.photos.length === 0) {
        setR2FolderError(`No image files found in R2 folder "${result.folderPrefix || r2FolderInput}". Supported formats: .jpg, .png, .webp, .avif, .gif, .heic`);
      } else {
        setR2FolderScanResult(result);
        showNotificationToast(`Found ${result.photos.length} photos in R2 folder!`, 'success');
      }
    } catch (err: any) {
      console.error('Scan R2 folder error:', err);
      setR2FolderError(err?.message || 'Failed to scan Cloudflare R2 folder. Make sure your R2 credentials and folder path are correct.');
    } finally {
      setR2FolderScanning(false);
    }
  };

  // Cancel R2 folder import OR stop R2 post-import face indexing cleanly
  const handleCancelR2FolderImport = () => {
    if (r2ImportingPhase === 'indexing' && r2FaceScanAbortRef.current) {
      setR2FolderImportCancelling(true);
      setR2FolderImportProgress('Stopping face indexing & saving progress...');
      try {
        r2FaceScanAbortRef.current.abort();
      } catch {}
      showNotificationToast('Stopping face indexing... Imported photos are safely kept.', 'info');
      return;
    }
    r2FolderImportCancelledRef.current = true;
    setR2FolderImportCancelling(true);
    setR2FolderImportProgress('Cancelling import and rolling back event photos...');
    showNotificationToast('Cancelling import... Cleaning up event. R2 bucket remains 100% untouched.', 'info');
  };

  // 2. Import scanned R2 photos into the selected event
  const handleImportR2FolderPhotos = async () => {
    if (!r2FolderScanResult || r2FolderScanResult.photos.length === 0) {
      showNotificationToast('No photos to import. Please scan an R2 folder first.', 'error');
      return;
    }

    if (!uploadEventId) {
      showNotificationToast('Please select a target event album to import photos into.', 'error');
      return;
    }

    const targetEvent = events.find(ev => ev.id === uploadEventId);
    r2FolderImportCancelledRef.current = false;
    setR2FolderImportCancelling(false);
    setR2ImportingPhase('import');
    setR2FolderImporting(true);
    setR2FolderImportProgress(`Importing 0 / ${r2FolderScanResult.photos.length} photos in 100% original quality...`);

    const importedBatchPhotos: PhotoItem[] = [];

    try {
      const batchBaseTime = Date.now();
      const totalPhotos = r2FolderScanResult.photos.length;
      const accumulated: PhotoItem[] = [];

      for (let i = 0; i < totalPhotos; i++) {
        if (r2FolderImportCancelledRef.current) {
          break;
        }

        const p = r2FolderScanResult.photos[i];
        const photoTimestamp = batchBaseTime + (totalPhotos - i) * 10;
        const cleanTitle = p.title || p.fileName.replace(/\.[^/.]+$/, '').replace(/[-_]/g, ' ');

        // Check if photo already exists in target event (by storage key, filename, or title)
        const existingPhoto = photos.find(item =>
          item.eventId === uploadEventId && (
            item.storageKey === p.key ||
            item.title?.toLowerCase() === cleanTitle.toLowerCase() ||
            (item as any).fileName?.toLowerCase() === p.fileName.toLowerCase() ||
            item.url?.includes(p.fileName)
          )
        );

        const photoId = existingPhoto ? existingPhoto.id : `photo-${batchBaseTime}-${i}-${Math.random().toString(36).substring(2, 6)}`;

        const photoKey = p.key || '';
        const optimizedThumb = photoKey ? `/api/images?key=${encodeURIComponent(photoKey)}&w=480&q=70` : p.url;
        const optimizedPreview = photoKey ? `/api/images?key=${encodeURIComponent(photoKey)}&w=1600&q=80` : p.url;

        const newPhoto: PhotoItem = {
          id: photoId,
          eventId: uploadEventId,
          title: cleanTitle,
          description: existingPhoto?.description || '',
          url: p.url, // Original untouched full-resolution DSLR photo for download
          thumbnailUrl: p.thumbnailUrl || optimizedThumb, // Fast compressed WebP thumbnail for grid display
          previewUrl: existingPhoto?.previewUrl || p.previewUrl || optimizedPreview, // Fast WebP preview for modal
          storageKey: p.key,
          aspectRatio: existingPhoto?.aspectRatio || 'wide',
          cameraInfo: existingPhoto?.cameraInfo || '',
          dateAdded: existingPhoto?.dateAdded || new Date(photoTimestamp).toISOString(),
          createdAt: existingPhoto?.createdAt || new Date(photoTimestamp).toISOString(),
          updatedAt: new Date().toISOString(),
          timestamp: existingPhoto?.timestamp || photoTimestamp,
          featured: existingPhoto?.featured || false,
          isR2Linked: true,
          source: 'r2_import',
        };
        (newPhoto as any).fileName = p.fileName;

        accumulated.push(newPhoto);
        importedBatchPhotos.push(newPhoto);

        // Batch save every 10 photos
        if (accumulated.length >= 10 || i === totalPhotos - 1) {
          const chunk = accumulated.splice(0, accumulated.length);
          await savePhotos(chunk);
        }

        const percent = Math.round(((i + 1) / totalPhotos) * 100);
        setR2FolderImportProgress(`Importing ${i + 1} / ${totalPhotos} photos (${percent}%)...`);
      }

      if (r2FolderImportCancelledRef.current) {
        setR2FolderImportProgress('Import cancelled. Cleaning up imported photos from event...');
        if (importedBatchPhotos.length > 0) {
          // Clean up database / event records for this batch
          // Since newPhoto has isR2Linked: true, deletePhotosBatch will NOT delete files from Cloudflare R2!
          await deletePhotosBatch(importedBatchPhotos);
        }
        showNotificationToast('R2 folder import cancelled. Photos removed from event. R2 bucket remains untouched.', 'info');
      } else {
        let importedIndexedFaces = 0;
        let r2FaceScanCancelled = false;
        if (autoIndexFacesOnUpload && importedBatchPhotos.length > 0 && !r2FolderImportCancelledRef.current) {
          const r2AbortCtrl = new AbortController();
          r2FaceScanAbortRef.current = r2AbortCtrl;
          setR2ImportingPhase('indexing');
          try {
            const existingIdx = await fetchFaceIndexByEvent(uploadEventId);
            const indexedIds = new Set(existingIdx.map(x => x.photoId));
            const toScan = importedBatchPhotos.filter(p => !indexedIds.has(p.id));
            if (toScan.length > 0 && !r2AbortCtrl.signal.aborted) {
              const scanItems: FastFaceScanItem[] = toScan.map(p => ({
                photoId: p.id,
                eventId: uploadEventId,
                urls: buildFastFaceScanUrls(p),
              }));
              const summary = await scanPhotoQueuePipelined(scanItems, {
                signal: r2AbortCtrl.signal,
                batchSize: 15,
                onStatus: msg => {
                  if (!r2AbortCtrl.signal.aborted) setR2FolderImportProgress(msg);
                },
                onProgress: (done, total) => {
                  if (!r2AbortCtrl.signal.aborted) {
                    setR2FolderImportProgress(`Indexing faces: ${done} / ${total}...`);
                  }
                },
                onBatchSave: saveFaceIndexBatch,
              });
              importedIndexedFaces = summary.totalFacesDetected;
              r2FaceScanCancelled = summary.cancelled;
            }
            onEventsChange();
          } catch (faceErr) {
            console.warn('R2 import face indexing notice:', faceErr);
          } finally {
            r2FaceScanAbortRef.current = null;
          }
        }
        setUploadSuccessMsg(
          r2FaceScanCancelled
            ? `⚡ Imported ${totalPhotos} photos into "${targetEvent?.title || 'Event'}" (face indexing stopped early, partial faces saved).`
            : autoIndexFacesOnUpload
              ? `⚡ Imported ${totalPhotos} photos from R2 folder into "${targetEvent?.title || 'Event'}" & indexed ${importedIndexedFaces} face(s)!`
              : `⚡ Successfully imported ${totalPhotos} photos from R2 folder into "${targetEvent?.title || 'Event'}" in 100% original quality!`
        );
        showNotificationToast(
          r2FaceScanCancelled
            ? `Imported ${totalPhotos} photos & stopped face indexing early.`
            : autoIndexFacesOnUpload
              ? `Imported ${totalPhotos} photos & indexed ${importedIndexedFaces} face(s)!`
              : `Imported ${totalPhotos} photos from R2 folder!`,
          r2FaceScanCancelled ? 'info' : 'success'
        );
        setR2FolderScanResult(null);
        setR2FolderInput('');
      }
      onPhotosChange();
    } catch (err: any) {
      console.error('Import R2 photos error:', err);
      showNotificationToast(`Import error: ${err?.message || 'Failed to import photos.'}`, 'error');
    } finally {
      r2FolderImportCancelledRef.current = false;
      r2FaceScanAbortRef.current = null;
      setR2ImportingPhase(null);
      setR2FolderImporting(false);
      setR2FolderImportCancelling(false);
      setR2FolderImportProgress('');
    }
  };

  // 3. Import R2 Folder Photos directly into Link Gallery
  const handleImportR2FolderToLinkGallery = async () => {
    if (!linkGalleryR2Input.trim()) {
      setLinkGalleryR2Error('Please enter a Cloudflare R2 folder link or prefix.');
      return;
    }
    setLinkGalleryR2Error('');
    setLinkGalleryR2Scanning(true);
    try {
      const res = await scanR2Folder(linkGalleryR2Input.trim());
      if (res.photos.length === 0) {
        setLinkGalleryR2Error(`No photos found in folder "${res.folderPrefix || linkGalleryR2Input}".`);
        return;
      }
      const uploadBaseTime = Date.now();
      const newItems: LinkGalleryPhoto[] = res.photos.map((p, idx) => ({
        id: `lgp-${uploadBaseTime}-${idx}-${Math.random().toString(36).substring(2, 6)}`,
        url: p.url,
        thumbnailUrl: p.thumbnailUrl || p.url,
        title: p.title || p.fileName.replace(/\.[^/.]+$/, ''),
        originalFileName: p.fileName,
        fileFingerprint: `${p.fileName}_${p.size || 0}`,
        storageKey: p.key,
        createdAt: new Date(uploadBaseTime + idx * 25).toISOString(),
      }));
      setGalleryFormPhotos(prev => {
        const copy = [...prev];
        for (const item of newItems) {
          const existingIdx = copy.findIndex(
            existing =>
              (existing.storageKey && existing.storageKey === item.storageKey) ||
              (existing.originalFileName && existing.originalFileName.toLowerCase() === item.originalFileName?.toLowerCase()) ||
              (existing.title && existing.title.toLowerCase() === item.title.toLowerCase())
          );
          if (existingIdx >= 0) {
            copy[existingIdx] = { ...copy[existingIdx], ...item, id: copy[existingIdx].id };
          } else {
            copy.push(item);
          }
        }
        return copy;
      });
      showNotificationToast(`Imported ${newItems.length} photos from R2 folder into Link Gallery!`, 'success');
      setShowLinkGalleryR2Modal(false);
      setLinkGalleryR2Input('');
    } catch (err: any) {
      setLinkGalleryR2Error(err?.message || 'Failed to scan R2 folder.');
    } finally {
      setLinkGalleryR2Scanning(false);
    }
  };

  // Update existing photo (with URL versioning for instant Cloudflare CDN cache invalidation)
  const handleUpdatePhoto = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPhoto) return;

    try {
      const now = new Date().toISOString();
      const updatedPhoto: PhotoItem = {
        ...editingPhoto,
        updatedAt: now,
        // If not a local data: URI, append fresh cache-busting timestamp
        url: editingPhoto.url.startsWith('data:')
          ? editingPhoto.url
          : getVersionedImageUrl(editingPhoto.url, Date.now()),
        thumbnailUrl: (editingPhoto.thumbnailUrl && !editingPhoto.thumbnailUrl.startsWith('data:'))
          ? getVersionedImageUrl(editingPhoto.thumbnailUrl, Date.now())
          : editingPhoto.thumbnailUrl,
      };

      await savePhoto(updatedPhoto);
      setEditingPhoto(null);
      onPhotosChange();
      showNotificationToast('Photo updated with instant CDN cache refresh!', 'success');
    } catch (err: any) {
      showNotificationToast(`Update error: ${err?.message}`, 'error');
    }
  };

  // Save About Us
  const handleSaveAbout = async (e: React.FormEvent) => {
    e.preventDefault();
    setAboutSaving(true);
    setAboutSuccess(false);

    try {
      await saveAbout(aboutForm);
      setAboutSuccess(true);
      onAboutChange();
      setTimeout(() => setAboutSuccess(false), 4000);
    } catch (err: any) {
      alert(`About save error: ${err?.message}`);
    } finally {
      setAboutSaving(false);
    }
  };

  // Render Photo Upload Section (Used both by Master Admin in Upload tab and by Staff Uploader in their portal)
  const renderPhotoUploadContent = (isUploaderPortal: boolean = false) => (
    <div className={`liquid-glass-card rounded-3xl p-6 sm:p-8 space-y-6 ${isUploaderPortal ? 'max-w-3xl mx-auto shadow-xl border border-white' : 'max-w-2xl mx-auto'}`}>
      <div className="space-y-1">
        <h2 className="text-xl font-display font-bold text-slate-900 flex items-center gap-2">
          <Upload className="w-5 h-5 text-sky-600" />
          <span>Upload Photos to Event</span>
        </h2>
        <p className="text-xs text-slate-500">
          Select an event album, choose your photos, and upload high-resolution files directly.
        </p>
      </div>

      {/* Turbo Speed Engine Notice */}
      <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-300/60 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-500/20 text-amber-900 flex items-center justify-center shrink-0">
            <Zap className="w-5 h-5 text-amber-600" />
          </div>
          <div>
            <h4 className="text-xs font-bold text-slate-900 flex items-center gap-2">
              <span>Client-Side Turbo Optimization</span>
              <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-800 text-[10px] font-extrabold uppercase">
                Active & Fast
              </span>
            </h4>
            <p className="text-[11px] text-slate-600">
              Resizes & compresses camera raw files in memory down to 4K WebP/JPEG, speeding up uploads by up to 30x with no visible quality loss.
            </p>
          </div>
        </div>
      </div>

      {uploadSuccessMsg && (
        <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-start gap-2">
          <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          <span>{uploadSuccessMsg}</span>
        </div>
      )}

      {uploadErrorMsg && (
        <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          <span>{uploadErrorMsg}</span>
        </div>
      )}

      <form noValidate onSubmit={handlePhotoUpload} autoComplete="off" className="space-y-6">
        {/* 1. Target Event Selector with Dual Category: Normal vs Album */}
        <div className="space-y-3">
          <label className="text-xs font-bold text-slate-800 flex items-center justify-between">
            <span>Where are you uploading photos? <span className="text-rose-500">*</span></span>
          </label>

          {/* Category Toggle: Normal Website Events vs Album Events */}
          <div className="flex items-center gap-2 p-1.5 rounded-2xl bg-slate-100/90 border border-slate-200/80">
            <button
              type="button"
              onClick={() => {
                setUploadCategoryType('standard');
                const standardEvs = sortEventsNewestFirst(events.filter(e => !e.albumId || e.showOnMainSite));
                if (standardEvs.length > 0 && !standardEvs.some(e => e.id === uploadEventId)) {
                  setUploadEventId(standardEvs[0].id);
                }
              }}
              className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                uploadCategoryType === 'standard'
                  ? 'bg-white text-slate-900 shadow-sm border border-slate-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Calendar className="w-3.5 h-3.5 text-blue-600" />
              <span>Normal Website Events ({events.filter(e => !e.albumId || e.showOnMainSite).length})</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setUploadCategoryType('album');
                if (albums.length > 0) {
                  const targetAlbId = uploadAlbumId || albums[0].id;
                  setUploadAlbumId(targetAlbId);
                  const albEvents = sortEventsNewestFirst(events.filter(e => e.albumId === targetAlbId || albums.find(a => a.id === targetAlbId)?.eventIds?.includes(e.id)));
                  if (albEvents.length > 0 && !albEvents.some(e => e.id === uploadEventId)) {
                    setUploadEventId(albEvents[0].id);
                  }
                }
              }}
              className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                uploadCategoryType === 'album'
                  ? 'bg-violet-600 text-white shadow-sm border border-violet-500'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <BookOpen className={`w-3.5 h-3.5 ${uploadCategoryType === 'album' ? 'text-white' : 'text-violet-600'}`} />
              <span>Album Events ({albums.length} Albums)</span>
            </button>
          </div>

          {/* STANDARD WEBSITE EVENT SELECTOR */}
          {uploadCategoryType === 'standard' && (
            <div className="space-y-1.5">
              <label htmlFor={`upload-event-select-${isUploaderPortal ? 'portal' : 'admin'}`} className="text-[11px] font-semibold text-slate-600 block">
                Select Website Event Album
              </label>
              {events.filter(e => !e.albumId || e.showOnMainSite).length === 0 ? (
                <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs">
                  No standard website events found. Please create one in Manage Events first.
                </div>
              ) : (
                <select
                  id={`upload-event-select-${isUploaderPortal ? 'portal' : 'admin'}`}
                  value={uploadEventId}
                  onChange={e => setUploadEventId(e.target.value)}
                  className="w-full px-4 py-3 text-sm font-medium rounded-2xl liquid-glass-input text-slate-900 bg-white/90 shadow-xs border border-white focus:ring-2 focus:ring-sky-500"
                >
                  {sortEventsNewestFirst(events.filter(e => !e.albumId || e.showOnMainSite))
                    .map(ev => (
                      <option key={ev.id} value={ev.id}>
                        {ev.title} {ev.date ? `(${ev.date})` : ''} {ev.location ? `· ${ev.location}` : ''}
                      </option>
                    ))}
                </select>
              )}
            </div>
          )}

          {/* ALBUM EVENT SELECTOR: STEP 1 (SELECT ALBUM) -> STEP 2 (SELECT EVENT) */}
          {uploadCategoryType === 'album' && (
            <div className="p-4 rounded-2xl bg-violet-50/70 border border-violet-200 space-y-3">
              {albums.length === 0 ? (
                <div className="text-center py-3 space-y-2 text-xs text-violet-900">
                  <p className="font-semibold">No Albums found yet.</p>
                  <button
                    type="button"
                    onClick={() => setActiveAdminTab('albums')}
                    className="px-3.5 py-1.5 rounded-xl bg-violet-600 text-white font-bold text-xs cursor-pointer"
                  >
                    Go to Albums Tab & Create Album
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {/* Step 1: Pick Album */}
                  <div>
                    <label className="text-[11px] font-bold text-violet-900 block mb-1">
                      Step 1: Select Album
                    </label>
                    <select
                      value={uploadAlbumId}
                      onChange={e => {
                        const newAlbId = e.target.value;
                        setUploadAlbumId(newAlbId);
                        const matchedEvents = sortEventsNewestFirst(events.filter(ev => ev.albumId === newAlbId || albums.find(a => a.id === newAlbId)?.eventIds?.includes(ev.id)));
                        if (matchedEvents.length > 0) {
                          setUploadEventId(matchedEvents[0].id);
                        } else {
                          setUploadEventId('');
                        }
                      }}
                      className="w-full px-3 py-2.5 rounded-xl bg-white border border-violet-300 text-slate-900 text-xs font-semibold shadow-xs focus:ring-2 focus:ring-violet-400"
                    >
                      {albums.map(alb => (
                        <option key={alb.id} value={alb.id}>
                          📁 {alb.title} ({events.filter(ev => ev.albumId === alb.id || alb.eventIds?.includes(ev.id)).length} events)
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Step 2: Pick Event inside this Album */}
                  <div>
                    <label className="text-[11px] font-bold text-violet-900 block mb-1">
                      Step 2: Select Event of this Album
                    </label>
                    {(() => {
                      const curAlb = albums.find(a => a.id === uploadAlbumId) || albums[0];
                      const matchedEvents = sortEventsNewestFirst(events.filter(ev => ev.albumId === curAlb?.id || curAlb?.eventIds?.includes(ev.id)));

                      if (matchedEvents.length === 0) {
                        return (
                          <div className="p-2 rounded-xl bg-white border border-dashed border-violet-300 text-[11px] text-violet-800 text-center">
                            <span>No events in this album yet.</span>
                            <button
                              type="button"
                              onClick={() => {
                                if (curAlb) openCreateAlbumEventModal(curAlb);
                              }}
                              className="ml-2 font-bold underline cursor-pointer"
                            >
                              + Create Event
                            </button>
                          </div>
                        );
                      }

                      return (
                        <select
                          value={uploadEventId}
                          onChange={e => setUploadEventId(e.target.value)}
                          className="w-full px-3 py-2.5 rounded-xl bg-white border border-violet-300 text-slate-900 text-xs font-semibold shadow-xs focus:ring-2 focus:ring-violet-400"
                        >
                          {matchedEvents.map(ev => {
                            const count = photos.filter(p => p.eventId === ev.id).length;
                            return (
                              <option key={ev.id} value={ev.id}>
                                {ev.title} ({count} photos) {ev.date ? `· ${ev.date}` : ''}
                              </option>
                            );
                          })}
                        </select>
                      );
                    })()}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* 2. Photo Upload Method Selector */}
        <div className="space-y-3">
          <label className="text-xs font-bold text-slate-800 block">
            Choose Upload Method <span className="text-rose-500">*</span>
          </label>
          <div className="flex flex-wrap items-center gap-2 p-1.5 rounded-2xl bg-white/60 border border-white max-w-xl">
            <button
              type="button"
              onClick={() => setPhotoUploadMethod('device')}
              className={`flex-1 min-w-[130px] py-2 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                photoUploadMethod === 'device'
                  ? 'bg-white text-slate-900 shadow-xs border border-slate-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Upload className="w-3.5 h-3.5 text-sky-600" />
              <span>From Device</span>
            </button>
            <button
              type="button"
              onClick={() => setPhotoUploadMethod('r2_folder')}
              className={`flex-1 min-w-[170px] py-2 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                photoUploadMethod === 'r2_folder'
                  ? 'bg-amber-500 text-white shadow-xs border border-amber-600 font-bold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FolderPlus className="w-3.5 h-3.5" />
              <span>Import from R2 Folder Link</span>
            </button>
            <button
              type="button"
              onClick={() => setPhotoUploadMethod('url')}
              className={`flex-1 min-w-[120px] py-2 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                photoUploadMethod === 'url'
                  ? 'bg-white text-slate-900 shadow-xs border border-slate-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ImageIcon className="w-3.5 h-3.5 text-indigo-600" />
              <span>By Image URL</span>
            </button>
          </div>
        </div>

        {/* METHOD A: DIRECT FILE UPLOAD FROM DEVICE */}
        {photoUploadMethod === 'device' && (
          <>
            <div className="space-y-2">
              <label className="text-xs font-bold text-slate-800 flex items-center justify-between flex-wrap gap-1">
                <span>Select Photos from Computer / Phone <span className="text-rose-500">*</span></span>
                {selectedFiles.length > 0 && (
                  <span className="text-[11px] font-semibold text-sky-700 bg-sky-50 border border-sky-200 px-2.5 py-0.5 rounded-full">
                    {selectedFiles.length} photo{selectedFiles.length === 1 ? '' : 's'} ({formatBytes(selectedFiles.reduce((acc, f) => acc + f.size, 0))}) · 100% Original Quality
                  </span>
                )}
              </label>

              <div className="relative border-2 border-dashed border-sky-200 hover:border-sky-400 rounded-3xl p-6 sm:p-8 text-center bg-white/50 hover:bg-white/70 transition-all flex flex-col items-center justify-center min-h-[220px]">
                {selectedFiles.length > 0 ? (
                  <div className="space-y-4 w-full">
                    {/* Previews grid (Optimized: capped at 16 visual thumbnails to prevent DOM & RAM exhaustion) */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 max-h-56 overflow-y-auto p-1">
                      {selectedFiles.slice(0, 16).map((file, idx) => (
                        <div key={idx} className="relative group rounded-xl overflow-hidden border border-white shadow-xs aspect-square bg-slate-100">
                          {previewUrls[idx] ? (
                            <img
                              src={previewUrls[idx]}
                              alt={file.name}
                              loading="eager"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center bg-slate-200 text-slate-400 text-xs">
                              {file.name}
                            </div>
                          )}
                          <button
                            type="button"
                            onClick={() => handleRemoveFile(idx)}
                            className="absolute top-1 right-1 p-1 bg-slate-900/70 hover:bg-rose-600 text-white rounded-full transition-colors opacity-90 hover:opacity-100 cursor-pointer"
                            title="Remove"
                          >
                            <X className="w-3 h-3" />
                          </button>
                          <div className="absolute bottom-0 inset-x-0 bg-slate-950/60 p-1 text-[10px] text-white truncate text-center">
                            {(file.size / (1024 * 1024)).toFixed(1)} MB
                          </div>
                        </div>
                      ))}

                      {selectedFiles.length > 16 && (
                        <div className="rounded-xl border border-sky-200 bg-sky-50/90 flex flex-col items-center justify-center p-3 text-center aspect-square shadow-2xs">
                          <span className="font-bold text-sky-800 text-sm">+{selectedFiles.length - 16} more</span>
                          <span className="text-[10px] text-sky-600 font-medium mt-0.5">photos queued</span>
                          <span className="text-[10px] text-slate-500 font-mono mt-1">
                            {formatBytes(selectedFiles.slice(16).reduce((acc, f) => acc + f.size, 0))}
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center justify-center gap-3 pt-2">
                      <label
                        htmlFor={`photo-file-input-${isUploaderPortal ? 'portal' : 'admin'}`}
                        className="cursor-pointer text-xs font-semibold text-sky-700 hover:text-sky-900 hover:underline"
                      >
                        + Add more photos
                      </label>
                      <span className="text-slate-300">·</span>
                      <button
                        type="button"
                        onClick={() => {
                          previewUrls.forEach(url => {
                            try { URL.revokeObjectURL(url); } catch {}
                          });
                          setSelectedFiles([]);
                          setPreviewUrls([]);
                        }}
                        className="text-xs text-rose-600 font-semibold hover:underline cursor-pointer"
                      >
                        Clear selection
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3 py-4">
                    <div className="w-14 h-14 rounded-2xl bg-sky-50 text-sky-600 flex items-center justify-center mx-auto shadow-sm border border-sky-100">
                      <Upload className="w-6 h-6" />
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-slate-800">
                        Drag photos here or click to browse
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        High-resolution camera exports, WebP, JPEG, or PNG
                      </p>
                    </div>
                    <span className="inline-block px-4 py-2 rounded-xl text-xs font-semibold bg-white/90 text-slate-700 border border-slate-200 shadow-xs">
                      Choose Photos
                    </span>
                  </div>
                )}

                <input
                  id={`photo-file-input-${isUploaderPortal ? 'portal' : 'admin'}`}
                  type="file"
                  multiple
                  accept="image/*"
                  onChange={handleFileChange}
                  className="absolute inset-0 opacity-0 cursor-pointer"
                />
              </div>
            </div>

            {/* Real-Time Zero-Lag Upload Progress Tracker */}
            {uploadProgressItems.length > 0 && (
              <div className="p-4 rounded-2xl bg-white/70 border border-white/80 space-y-3">
                <div className="flex items-center justify-between text-xs font-bold text-slate-800 flex-wrap gap-2">
                  <span className="flex items-center gap-1.5">
                    <Zap className="w-3.5 h-3.5 text-amber-500" />
                    <span>
                      Upload Progress ({uploadProgressItems.filter(i => i.done).length} / {selectedFiles.length || uploadProgressItems.length})
                    </span>
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-semibold text-sky-700 bg-sky-50 px-2.5 py-0.5 rounded-full border border-sky-200">
                      100% Original DSLR Quality
                    </span>
                    {(uploading || isCancellingUpload) && (
                      <button
                        type="button"
                        onClick={handleCancelPhotoUpload}
                        disabled={isCancellingUpload}
                        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs shadow-xs transition-all cursor-pointer disabled:opacity-50"
                        title="Cancel upload and delete uploaded photos from Cloudflare R2"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>{isCancellingUpload ? 'Cancelling...' : 'Cancel Upload'}</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Animated Smooth Progress Bar */}
                <div className="w-full bg-slate-200/80 rounded-full h-2.5 overflow-hidden shadow-inner">
                  <div
                    className="bg-gradient-to-r from-sky-500 via-blue-600 to-indigo-600 h-full transition-all duration-200 rounded-full"
                    style={{
                      width: `${Math.round(
                        (uploadProgressItems.filter(i => i.done).length /
                          Math.max(1, selectedFiles.length || uploadProgressItems.length)) *
                          100
                      )}%`,
                    }}
                  />
                </div>

                <div className="space-y-1.5 max-h-36 overflow-y-auto">
                  {uploadProgressItems.slice(0, 16).map((item, idx) => (
                    <div key={idx} className="flex items-center justify-between text-[11px] p-1.5 rounded-lg bg-white/80 border border-slate-100">
                      <span className="truncate max-w-[200px] text-slate-700 font-medium">
                        {item.name}
                      </span>
                      <span className="font-semibold text-slate-500">
                        {item.done ? (
                          <span className="text-emerald-600 flex items-center gap-1 font-bold">
                            <CheckCircle className="w-3 h-3" />
                            <span>Original Quality Preserved</span>
                          </span>
                        ) : (
                          item.status
                        )}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="p-3 rounded-2xl bg-sky-50/80 border border-sky-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 text-sky-900 font-semibold">
                <ScanFace className="w-4 h-4 text-sky-600 shrink-0" />
                <span>Auto-Index Faces at Upload Time (for Search by Face)</span>
              </div>
              <button
                type="button"
                disabled={uploading}
                onClick={() => setAutoIndexFacesOnUpload(prev => !prev)}
                className={`px-3 py-1 rounded-xl border text-xs font-bold cursor-pointer transition-colors shrink-0 disabled:opacity-50 ${
                  autoIndexFacesOnUpload
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-800 shadow-2xs'
                    : 'bg-white border-slate-200 text-slate-600'
                }`}
              >
                {autoIndexFacesOnUpload ? 'ON (Auto-Index)' : 'OFF'}
              </button>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
              <button
                id={`upload-submit-btn-${isUploaderPortal ? 'portal' : 'admin'}`}
                type="submit"
                disabled={uploading || isCancellingUpload || selectedFiles.length === 0 || events.length === 0 || !uploadEventId}
                className="flex-1 py-3.5 px-6 rounded-2xl liquid-glass-button text-sm font-bold text-slate-900 shadow-md flex items-center justify-center gap-2 disabled:opacity-50 transition-all hover:scale-[1.01] cursor-pointer"
              >
                {uploading ? (
                  <>
                    <span className="w-4 h-4 border-2 border-slate-800 border-t-transparent rounded-full animate-spin" />
                    <span>{uploadStatusText || 'Uploading high-resolution photos...'}</span>
                  </>
                ) : (
                  <>
                    <Upload className="w-5 h-5 text-sky-700" />
                    <span>
                      {selectedFiles.length > 1
                        ? `Upload ${selectedFiles.length} Photos to Event`
                        : 'Upload Photo to Event'}
                    </span>
                  </>
                )}
              </button>

              {(uploading || isCancellingUpload) && (
                <button
                  type="button"
                  onClick={handleCancelPhotoUpload}
                  disabled={isCancellingUpload}
                  className="py-3.5 px-6 rounded-2xl bg-rose-600 hover:bg-rose-700 active:bg-rose-800 text-white font-bold text-sm shadow-md flex items-center justify-center gap-2 transition-all hover:scale-[1.02] cursor-pointer shrink-0 disabled:opacity-60"
                  title="Cancel ongoing upload and delete uploaded photos from Cloudflare R2"
                >
                  <XCircle className="w-4 h-4 text-white" />
                  <span>{isCancellingUpload ? 'Cancelling & Cleaning R2...' : 'Cancel Upload'}</span>
                </button>
              )}
            </div>
          </>
        )}

        {/* METHOD B: IMPORT DIRECTLY FROM CLOUDFLARE R2 FOLDER LINK */}
        {photoUploadMethod === 'r2_folder' && (
          <div className="space-y-5 p-5 sm:p-6 rounded-3xl bg-amber-50/60 border border-amber-200 shadow-xs">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="p-1.5 rounded-lg bg-amber-500/20 text-amber-900 font-bold text-xs flex items-center gap-1.5">
                  <Cloud className="w-4 h-4 text-amber-600" />
                  <span>Cloudflare R2 Folder Sync</span>
                </span>
                <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-100 border border-emerald-300 px-2 py-0.5 rounded-full">
                  100% Original DSLR Quality
                </span>
              </div>
              <h3 className="text-base font-bold text-slate-900 pt-1">
                Import Photos from Cloudflare R2 Folder Link
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                Cloudflare R2 se folder ka link copy karke yaha paste karein. Us folder ki sabhi original high-resolution photos scan hokar aapke select kiye huye event album me direct add ho jayengi.
              </p>
            </div>

            {/* Folder Input Bar */}
            <div className="space-y-2">
              <label className="text-xs font-bold text-slate-800 flex items-center justify-between">
                <span>R2 Folder Link ya Prefix <span className="text-rose-500">*</span></span>
                <span className="text-[11px] text-slate-500 font-normal">
                  e.g. https://pub-xxx.r2.dev/weddings/haldi/ or weddings/haldi/
                </span>
              </label>

              <div className="flex flex-col sm:flex-row gap-2">
                <div className="relative flex-1">
                  <input
                    type="text"
                    placeholder="https://pub-xxx.r2.dev/weddings/haldi/ ya weddings/haldi/"
                    value={r2FolderInput}
                    onChange={e => {
                      setR2FolderInput(e.target.value);
                      if (r2FolderError) setR2FolderError('');
                    }}
                    onKeyDown={e => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleScanR2Folder();
                      }
                    }}
                    className="w-full pl-3.5 pr-20 py-3 rounded-2xl liquid-glass-input text-slate-900 text-xs font-mono bg-white shadow-xs border border-amber-200 focus:ring-2 focus:ring-amber-500"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        const clip = await navigator.clipboard.readText();
                        if (clip) setR2FolderInput(clip.trim());
                      } catch {}
                    }}
                    className="absolute right-2 top-1/2 -translate-y-1/2 px-2.5 py-1 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold cursor-pointer"
                  >
                    Paste
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleScanR2Folder}
                  disabled={r2FolderScanning || !r2FolderInput.trim()}
                  className="py-3 px-5 rounded-2xl bg-amber-600 hover:bg-amber-700 active:bg-amber-800 text-white font-bold text-xs shadow-md flex items-center justify-center gap-2 cursor-pointer transition-all hover:scale-[1.02] disabled:opacity-50 shrink-0"
                >
                  {r2FolderScanning ? (
                    <>
                      <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      <span>Scanning R2 Folder...</span>
                    </>
                  ) : (
                    <>
                      <Search className="w-3.5 h-3.5 text-white" />
                      <span>Scan R2 Folder</span>
                    </>
                  )}
                </button>
              </div>

              {/* Supported examples helper */}
              <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[11px] text-slate-500">
                <span className="font-semibold text-slate-700">Supported Formats:</span>
                <span className="px-2 py-0.5 rounded-md bg-white border border-slate-200 font-mono text-[10px]">https://pub-xxx.r2.dev/folder/</span>
                <span className="px-2 py-0.5 rounded-md bg-white border border-slate-200 font-mono text-[10px]">folder/subfolder/</span>
                <span className="px-2 py-0.5 rounded-md bg-white border border-slate-200 font-mono text-[10px]">Cloudflare Dash URL</span>
              </div>
            </div>

            {/* Error Message */}
            {r2FolderError && (
              <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{r2FolderError}</span>
              </div>
            )}

            {/* Scanning Indicator */}
            {r2FolderScanning && (
              <div className="p-4 rounded-2xl bg-white/80 border border-amber-200 flex items-center gap-3 animate-pulse">
                <div className="w-8 h-8 rounded-xl bg-amber-100 flex items-center justify-center shrink-0">
                  <RefreshCw className="w-4 h-4 text-amber-600 animate-spin" />
                </div>
                <div className="text-xs text-slate-700">
                  <p className="font-bold text-slate-900">Connecting to Cloudflare R2...</p>
                  <p className="text-[11px] text-slate-500">Scanning folder contents and reading original DSLR camera files.</p>
                </div>
              </div>
            )}

            {/* Scanned Results Panel */}
            {r2FolderScanResult && r2FolderScanResult.photos.length > 0 && (
              <div className="space-y-4 p-4 rounded-2xl bg-white border border-amber-300 shadow-sm animate-fade-in">
                {/* Header Stats */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <CheckCircle className="w-4 h-4 text-emerald-600" />
                      <span className="text-sm font-bold text-slate-900">
                        {r2FolderScanResult.totalCount} Original Photos Found
                      </span>
                      <span className="text-xs font-semibold px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-mono">
                        {formatBytes(r2FolderScanResult.totalSize)}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 font-mono mt-0.5 truncate max-w-md">
                      Folder: {r2FolderScanResult.folderPrefix || '(bucket root)'}
                    </p>
                  </div>

                  <div className="text-xs font-semibold text-violet-800 bg-violet-50 border border-violet-200 px-3 py-1.5 rounded-xl shrink-0">
                    Target Event: <strong className="text-violet-900">{events.find(e => e.id === uploadEventId)?.title || 'Selected Event'}</strong>
                  </div>
                </div>

                {/* Thumbnail Preview Grid */}
                <div className="space-y-1.5">
                  <span className="text-[11px] font-bold text-slate-600 block">
                    Scanned Photo Previews ({Math.min(16, r2FolderScanResult.photos.length)} of {r2FolderScanResult.photos.length} shown):
                  </span>
                  <div className="grid grid-cols-4 sm:grid-cols-8 gap-2 max-h-48 overflow-y-auto p-1 bg-slate-50 rounded-xl border border-slate-200/80">
                    {r2FolderScanResult.photos.slice(0, 16).map((p, idx) => (
                      <div key={idx} className="relative aspect-square rounded-lg overflow-hidden border border-slate-200 shadow-2xs group bg-slate-200">
                        <img
                          src={p.thumbnailUrl || p.url}
                          alt={p.fileName}
                          loading="eager"
                          className="w-full h-full object-cover"
                          onError={(e) => {
                            (e.target as HTMLElement).style.display = 'none';
                          }}
                        />
                        <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-end p-1">
                          <span className="text-[9px] text-white font-mono truncate">{p.fileName}</span>
                        </div>
                      </div>
                    ))}
                    {r2FolderScanResult.photos.length > 16 && (
                      <div className="aspect-square rounded-lg bg-amber-100 border border-amber-200 flex flex-col items-center justify-center text-center p-1">
                        <span className="text-xs font-bold text-amber-900">+{r2FolderScanResult.photos.length - 16}</span>
                        <span className="text-[9px] text-amber-700">more</span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Import Action Buttons */}
                <div className="pt-2 flex flex-col sm:flex-row gap-2.5">
                  <button
                    type="button"
                    onClick={handleImportR2FolderPhotos}
                    disabled={r2FolderImporting || !uploadEventId}
                    className="flex-1 py-3.5 px-6 rounded-2xl bg-gradient-to-r from-amber-600 to-amber-700 hover:from-amber-700 hover:to-amber-800 active:scale-[0.99] text-white font-bold text-sm shadow-lg flex items-center justify-center gap-2 cursor-pointer transition-all disabled:opacity-50"
                  >
                    {r2FolderImporting ? (
                      <>
                        <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                        <span>{r2FolderImportProgress || 'Importing Photos in Original Quality...'}</span>
                      </>
                    ) : (
                      <>
                        <FolderPlus className="w-4 h-4 text-white" />
                        <span>Import All {r2FolderScanResult.totalCount} Photos to Event</span>
                      </>
                    )}
                  </button>
                  {r2FolderImporting && (
                    <button
                      type="button"
                      onClick={handleCancelR2FolderImport}
                      disabled={r2FolderImportCancelling}
                      className="py-3.5 px-5 rounded-2xl bg-rose-600 hover:bg-rose-700 active:scale-[0.99] text-white font-bold text-sm shadow-lg flex items-center justify-center gap-2 cursor-pointer transition-all disabled:opacity-50 shrink-0"
                      title="Cancel import and delete photos from event (R2 files remain untouched)"
                    >
                      <XCircle className="w-4 h-4 text-white" />
                      <span>{r2FolderImportCancelling ? 'Cancelling...' : (r2ImportingPhase === 'indexing' ? 'Cancel Indexing' : 'Cancel Import')}</span>
                    </button>
                  )}
                </div>
                <p className="text-[11px] text-center text-slate-500 mt-2">
                  Photos will load in 100% original camera quality and users will download them directly without any quality loss. Cancelling or deleting will never touch files in R2 storage.
                </p>
              </div>
            )}
          </div>
        )}

        {/* METHOD C: ADD PHOTO VIA IMAGE URL */}
        {photoUploadMethod === 'url' && (
          <div className="space-y-4 p-5 rounded-3xl bg-white/50 border border-white/80">
            <div className="space-y-1">
              <h3 className="text-sm font-bold text-slate-900">
                Add Photo via Image URL
              </h3>
              <p className="text-xs text-slate-500">
                Paste an image URL or multiple URLs (separated by new line).
              </p>
            </div>

            <div className="space-y-3">
              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  Image URL(s) <span className="text-rose-500">*</span>
                </label>
                <textarea
                  rows={3}
                  placeholder="https://images.unsplash.com/...&#10;https://example.com/photo2.jpg"
                  value={urlPhotoInput}
                  onChange={e => setUrlPhotoInput(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl liquid-glass-input text-slate-800 text-xs font-mono"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">
                    Photo Title / Caption (Optional)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Sunset Ceremony"
                    value={urlPhotoTitle}
                    onChange={e => setUrlPhotoTitle(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl liquid-glass-input text-slate-800 text-xs"
                  />
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">
                    Aspect Ratio
                  </label>
                  <select
                    value={urlPhotoAspect}
                    onChange={e => setUrlPhotoAspect(e.target.value as any)}
                    className="w-full px-3.5 py-2.5 rounded-xl liquid-glass-input text-slate-800 text-xs bg-white"
                  >
                    <option value="wide">Landscape / Wide (16:9 / 3:2)</option>
                    <option value="tall">Portrait / Vertical (4:5 / 2:3)</option>
                    <option value="square">Square (1:1)</option>
                  </select>
                </div>
              </div>

              {/* Live Preview if single URL is entered */}
              {urlPhotoInput.trim().startsWith('http') && !urlPhotoInput.includes('\n') && (
                <div className="p-3 rounded-2xl bg-white/70 border border-white flex items-center gap-3">
                  <img
                    src={urlPhotoInput.trim()}
                    alt="Preview"
                    className="w-16 h-16 rounded-xl object-cover border border-slate-200 shadow-2xs shrink-0"
                    onError={(e) => {
                      (e.target as HTMLElement).style.display = 'none';
                    }}
                  />
                  <div className="text-xs text-slate-600 truncate">
                    <span className="font-semibold text-slate-800 block truncate">
                      {urlPhotoTitle || 'URL Photo Preview'}
                    </span>
                    <span className="text-[11px] text-slate-400 truncate block">
                      {urlPhotoInput.trim()}
                    </span>
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={handleAddPhotoByUrl}
                disabled={urlPhotoSubmitting || !urlPhotoInput.trim() || !uploadEventId}
                className="w-full py-3.5 px-6 rounded-2xl liquid-glass-button text-sm font-bold text-slate-900 shadow-md flex items-center justify-center gap-2 disabled:opacity-50 transition-all hover:scale-[1.01] cursor-pointer"
              >
                {urlPhotoSubmitting ? (
                  <>
                    <span className="w-4 h-4 border-2 border-slate-800 border-t-transparent rounded-full animate-spin" />
                    <span>Saving Photo to Event...</span>
                  </>
                ) : (
                  <>
                    <Plus className="w-4 h-4 text-indigo-700" />
                    <span>Save Photo(s) to Event Album</span>
                  </>
                )}
              </button>
            </div>
          </div>
        )}
      </form>
    </div>
  );

  // VIEW 1: RESTRICTED UPLOADER PORTAL (Only Event Selection & Photo Upload)
  if (activeUploader && !isAdminLoggedIn) {
    return (
      <div className="w-full max-w-4xl mx-auto px-4 sm:px-8 py-8 space-y-6 animate-fade-in">
        {/* Top Uploader Header Bar */}
        <section className="liquid-glass-card rounded-3xl p-5 sm:p-6 flex flex-col sm:flex-row items-center justify-between gap-4 border border-violet-200/80 bg-white/90 shadow-md">
          <div className="flex items-center gap-3.5 text-center sm:text-left">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-violet-600 to-indigo-600 text-white flex items-center justify-center shadow-md shrink-0">
              <Upload className="w-6 h-6 text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2 justify-center sm:justify-start flex-wrap">
                <h1 className="text-lg sm:text-xl font-display font-bold text-slate-900">
                  {siteSettings.siteName || 'Studio'} · Photo Uploader Portal
                </h1>
                <span className="px-2 py-0.5 rounded-full bg-violet-100 border border-violet-300 text-violet-800 text-[10px] font-extrabold uppercase tracking-wider">
                  Restricted Access
                </span>
              </div>
              <p className="text-xs text-slate-600 mt-0.5">
                Logged in as <strong className="text-slate-900 font-semibold">{activeUploader.displayName}</strong> (<span className="font-mono text-slate-500">@{activeUploader.username}</span>). Select an event album below to upload photos.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              id="uploader-logout-btn"
              onClick={handleUploaderLogout}
              className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center gap-1.5 shadow-sm transition-all cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Log Out</span>
            </button>
          </div>
        </section>

        {/* Restricted Photo Upload Interface */}
        {renderPhotoUploadContent(true)}
      </div>
    );
  }

  // VIEW 2: DUAL LOGIN GATEWAY (Master Admin Passcode OR Staff Uploader Username/Password)
  if (!isAdminLoggedIn) {
    return (
      <div className="w-full max-w-md mx-auto px-4 py-16 animate-fade-in">
        <div className="liquid-glass-card rounded-3xl p-8 sm:p-10 space-y-6">
          <div className="w-14 h-14 rounded-2xl bg-white/80 border border-white flex items-center justify-center mx-auto shadow-md text-slate-800">
            {loginMode === 'admin' ? (
              <Lock className="w-6 h-6 text-slate-800" />
            ) : (
              <Users className="w-6 h-6 text-violet-600" />
            )}
          </div>

          <div className="space-y-1.5 text-center">
            <h2 className="text-2xl font-display font-bold text-slate-900">
              Studio Portal Access
            </h2>
            <p className="text-xs text-slate-500">
              Sign in to manage studio albums, branding, or upload event photos.
            </p>
          </div>

          {/* Login Type Switcher */}
          <div className="flex items-center gap-1 p-1 rounded-2xl bg-slate-100/90 border border-white">
            <button
              type="button"
              id="login-mode-admin-btn"
              onClick={() => {
                setLoginMode('admin');
                setLoginError('');
              }}
              className={`flex-1 py-2 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                loginMode === 'admin'
                  ? 'bg-white text-slate-900 shadow-xs border border-slate-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Shield className="w-3.5 h-3.5 text-sky-600" />
              <span>Master Admin</span>
            </button>
            <button
              type="button"
              id="login-mode-uploader-btn"
              onClick={() => {
                setLoginMode('uploader');
                setLoginError('');
              }}
              className={`flex-1 py-2 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                loginMode === 'uploader'
                  ? 'bg-white text-slate-900 shadow-xs border border-slate-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Users className="w-3.5 h-3.5 text-violet-600" />
              <span>Staff Uploader</span>
            </button>
          </div>

          {/* Master Admin Login Form */}
          {loginMode === 'admin' && (
            <form noValidate onSubmit={handleLogin} autoComplete="off" className="space-y-4">
              <div className="space-y-1 text-left">
                <label className="text-xs font-semibold text-slate-700">
                  Security Passcode
                </label>
                <input
                  id="admin-passcode-input"
                  name="admin_passcode_private"
                  type="password"
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  data-form-type="other"
                  data-lpignore="true"
                  data-1p-ignore="true"
                  placeholder="Enter security passcode"
                  value={passcode}
                  onChange={e => setPasscode(e.target.value)}
                  className="w-full px-4 py-2.5 text-sm rounded-xl liquid-glass-input text-slate-800 text-center tracking-widest font-mono"
                />
              </div>

              {loginError && (
                <p className="text-xs text-rose-600 font-medium text-center">{loginError}</p>
              )}

              <button
                id="admin-login-submit-btn"
                type="submit"
                disabled={loginChecking}
                className="w-full py-3 rounded-xl liquid-glass-button text-sm font-semibold text-slate-900 shadow-md flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
              >
                {loginChecking ? (
                  <>
                    <div className="w-4 h-4 border-2 border-slate-900 border-t-transparent rounded-full animate-spin" />
                    <span>Verifying Access...</span>
                  </>
                ) : (
                  <>
                    <Unlock className="w-4 h-4" />
                    <span>Authorize Master Access</span>
                  </>
                )}
              </button>
            </form>
          )}

          {/* Staff Uploader Login Form */}
          {loginMode === 'uploader' && (
            <form noValidate onSubmit={handleUploaderLogin} autoComplete="off" className="space-y-4">
              <div className="space-y-3 text-left">
                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">
                    Username
                  </label>
                  <input
                    id="uploader-username-input"
                    name="uploader_username_private"
                    type="text"
                    autoComplete="off"
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    data-form-type="other"
                    data-lpignore="true"
                    data-1p-ignore="true"
                    placeholder="Enter assigned username"
                    value={uploaderUsernameInput}
                    onChange={e => setUploaderUsernameInput(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl liquid-glass-input text-slate-800"
                  />
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">
                    Password
                  </label>
                  <div className="relative">
                    <input
                      id="uploader-password-input"
                      name="uploader_password_private"
                      type={showUploaderPasswordInput ? 'text' : 'password'}
                      autoComplete="off"
                      autoCorrect="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      data-form-type="other"
                      data-lpignore="true"
                      data-1p-ignore="true"
                      placeholder="Enter assigned password"
                      value={uploaderPasswordInput}
                      onChange={e => setUploaderPasswordInput(e.target.value)}
                      className="w-full pl-3.5 pr-10 py-2.5 text-sm rounded-xl liquid-glass-input text-slate-800"
                    />
                    <button
                      type="button"
                      onClick={() => setShowUploaderPasswordInput(!showUploaderPasswordInput)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      {showUploaderPasswordInput ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              </div>

              {loginError && (
                <p className="text-xs text-rose-600 font-medium text-center">{loginError}</p>
              )}

              <button
                id="uploader-login-submit-btn"
                type="submit"
                disabled={loginChecking}
                className="w-full py-3 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-sm font-semibold shadow-md flex items-center justify-center gap-2 disabled:opacity-50 transition-colors cursor-pointer"
              >
                {loginChecking ? (
                  <>
                    <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    <span>Signing In...</span>
                  </>
                ) : (
                  <>
                    <Users className="w-4 h-4" />
                    <span>Login as Photo Uploader</span>
                  </>
                )}
              </button>
            </form>
          )}

          <div className="pt-4 border-t border-white/70 text-[11px] text-slate-400 text-center">
            {loginMode === 'admin' ? (
              <p>Master Admin has full access to albums, branding, passwords, and users.</p>
            ) : (
              <p>Staff uploaders can only select event albums and upload photographs.</p>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full max-w-7xl mx-auto px-2 sm:px-4 py-4 animate-fade-in">
      <div className="flex flex-col lg:flex-row gap-6 items-start">
        {/* ======================================================== */}
        {/* LEFT SIDEBAR NAVIGATION */}
        {/* ======================================================== */}
        <aside className="w-full lg:w-64 shrink-0 space-y-3 lg:sticky lg:top-20 z-30">
          {/* Quick Action: Direct Upload CTA Button */}
          <button
            id="admin-sidebar-upload-cta"
            type="button"
            onClick={() => setActiveAdminTab('upload')}
            className={`w-full py-3.5 px-4 rounded-2xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2.5 shadow-sm transition-all cursor-pointer ${
              activeAdminTab === 'upload'
                ? 'bg-gradient-to-r from-sky-500 to-blue-600 text-white shadow-md shadow-sky-500/25 ring-2 ring-sky-400'
                : 'bg-white hover:bg-sky-50 text-slate-800 hover:text-sky-900 border border-slate-200/80'
            }`}
          >
            <Zap className={`w-4 h-4 ${activeAdminTab === 'upload' ? 'text-amber-300' : 'text-amber-500'}`} />
            <span>Upload Photos</span>
          </button>

          {/* Navigation Groups Container */}
          <div className="liquid-glass-card rounded-2xl p-2.5 border border-slate-200/80 bg-white/85 shadow-xs space-y-3">
            {/* GROUP 1: MEDIA & GALLERIES */}
            <div className="space-y-0.5">
              <span className="px-3 py-1 text-[10px] font-extrabold uppercase tracking-wider text-slate-400 block">
                Media & Galleries
              </span>
              
              <button
                type="button"
                onClick={() => setActiveAdminTab('events')}
                className={`w-full px-3 py-2 rounded-xl text-xs font-semibold flex items-center justify-between transition-all cursor-pointer ${
                  activeAdminTab === 'events'
                    ? 'bg-sky-500 text-white shadow-xs font-bold'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/70'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <Calendar className={`w-4 h-4 shrink-0 ${activeAdminTab === 'events' ? 'text-white' : 'text-blue-500'}`} />
                  <span>Events</span>
                </div>
                <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-bold ${
                  activeAdminTab === 'events' ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                }`}>
                  {events.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveAdminTab('albums')}
                className={`w-full px-3 py-2 rounded-xl text-xs font-semibold flex items-center justify-between transition-all cursor-pointer ${
                  activeAdminTab === 'albums'
                    ? 'bg-violet-600 text-white shadow-xs font-bold'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/70'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <BookOpen className={`w-4 h-4 shrink-0 ${activeAdminTab === 'albums' ? 'text-white' : 'text-violet-500'}`} />
                  <span>Master Albums</span>
                </div>
                <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-bold ${
                  activeAdminTab === 'albums' ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                }`}>
                  {albums.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveAdminTab('link_galleries')}
                className={`w-full px-3 py-2 rounded-xl text-xs font-semibold flex items-center justify-between transition-all cursor-pointer ${
                  activeAdminTab === 'link_galleries'
                    ? 'bg-sky-500 text-white shadow-xs font-bold'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/70'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <Share2 className={`w-4 h-4 shrink-0 ${activeAdminTab === 'link_galleries' ? 'text-white' : 'text-sky-500'}`} />
                  <span>Client Link Galleries</span>
                </div>
                <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-bold ${
                  activeAdminTab === 'link_galleries' ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                }`}>
                  {linkGalleries.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveAdminTab('photos')}
                className={`w-full px-3 py-2 rounded-xl text-xs font-semibold flex items-center justify-between transition-all cursor-pointer ${
                  activeAdminTab === 'photos'
                    ? 'bg-sky-500 text-white shadow-xs font-bold'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/70'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <ImageIcon className={`w-4 h-4 shrink-0 ${activeAdminTab === 'photos' ? 'text-white' : 'text-indigo-500'}`} />
                  <span>All Photos</span>
                </div>
                <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-bold ${
                  activeAdminTab === 'photos' ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                }`}>
                  {photos.length > 0 ? photos.length : events.reduce((sum, ev) => sum + (Number(ev.photoCount) || 0), 0)}
                </span>
              </button>
            </div>

            {/* GROUP 2: STUDIO & PAGES */}
            <div className="space-y-0.5 pt-2 border-t border-slate-100">
              <span className="px-3 py-1 text-[10px] font-extrabold uppercase tracking-wider text-slate-400 block">
                Studio & Pages
              </span>

              <button
                type="button"
                onClick={() => setActiveAdminTab('messages')}
                className={`w-full px-3 py-2 rounded-xl text-xs font-semibold flex items-center justify-between transition-all cursor-pointer ${
                  activeAdminTab === 'messages'
                    ? 'bg-emerald-600 text-white shadow-xs font-bold'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/70'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <Mail className={`w-4 h-4 shrink-0 ${activeAdminTab === 'messages' ? 'text-white' : 'text-emerald-500'}`} />
                  <span>Client Messages</span>
                </div>
                {messages.filter(m => !m.read).length > 0 ? (
                  <span className="text-[10px] px-1.5 py-0.5 rounded-full font-bold bg-rose-500 text-white animate-pulse">
                    {messages.filter(m => !m.read).length} new
                  </span>
                ) : (
                  <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-bold ${
                    activeAdminTab === 'messages' ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                  }`}>
                    {messages.length}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setActiveAdminTab('branding')}
                className={`w-full px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-2.5 transition-all cursor-pointer ${
                  activeAdminTab === 'branding'
                    ? 'bg-sky-500 text-white shadow-xs font-bold'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/70'
                }`}
              >
                <Sliders className={`w-4 h-4 shrink-0 ${activeAdminTab === 'branding' ? 'text-white' : 'text-sky-500'}`} />
                <span>Site Branding</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveAdminTab('about')}
                className={`w-full px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-2.5 transition-all cursor-pointer ${
                  activeAdminTab === 'about'
                    ? 'bg-sky-500 text-white shadow-xs font-bold'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/70'
                }`}
              >
                <User className={`w-4 h-4 shrink-0 ${activeAdminTab === 'about' ? 'text-white' : 'text-slate-500'}`} />
                <span>About & Bio</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveAdminTab('contact')}
                className={`w-full px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-2.5 transition-all cursor-pointer ${
                  activeAdminTab === 'contact'
                    ? 'bg-sky-500 text-white shadow-xs font-bold'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/70'
                }`}
              >
                <Phone className={`w-4 h-4 shrink-0 ${activeAdminTab === 'contact' ? 'text-white' : 'text-emerald-500'}`} />
                <span>Contact Details</span>
              </button>
            </div>

            {/* GROUP 3: SYSTEM & ACCESS */}
            <div className="space-y-0.5 pt-2 border-t border-slate-100">
              <span className="px-3 py-1 text-[10px] font-extrabold uppercase tracking-wider text-slate-400 block">
                System & Settings
              </span>

              <button
                type="button"
                onClick={() => setActiveAdminTab('security')}
                className={`w-full px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-2.5 transition-all cursor-pointer ${
                  activeAdminTab === 'security'
                    ? 'bg-sky-500 text-white shadow-xs font-bold'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/70'
                }`}
              >
                <KeyRound className={`w-4 h-4 shrink-0 ${activeAdminTab === 'security' ? 'text-white' : 'text-emerald-500'}`} />
                <span>Passwords & Security</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveAdminTab('users')}
                className={`w-full px-3 py-2 rounded-xl text-xs font-semibold flex items-center justify-between transition-all cursor-pointer ${
                  activeAdminTab === 'users'
                    ? 'bg-sky-500 text-white shadow-xs font-bold'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/70'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <Users className={`w-4 h-4 shrink-0 ${activeAdminTab === 'users' ? 'text-white' : 'text-violet-500'}`} />
                  <span>Team Accounts</span>
                </div>
                <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-bold ${
                  activeAdminTab === 'users' ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                }`}>
                  {users.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveAdminTab('setup')}
                className={`w-full px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-2.5 transition-all cursor-pointer ${
                  activeAdminTab === 'setup'
                    ? 'bg-sky-500 text-white shadow-xs font-bold'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/70'
                }`}
              >
                <FileCode className={`w-4 h-4 shrink-0 ${activeAdminTab === 'setup' ? 'text-white' : 'text-slate-500'}`} />
                <span>Cloud Setup & Info</span>
              </button>
            </div>
          </div>

          {/* SYSTEM HEALTH STATUS BADGE */}
          <div className="liquid-glass-card rounded-2xl p-3 border border-slate-200/80 bg-white/70 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-slate-600 font-medium">
                <span className={`w-2 h-2 rounded-full ${r2Status.configured ? 'bg-emerald-500 animate-pulse' : 'bg-amber-400'}`} />
                Cloudflare R2
              </span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                {r2Status.configured ? 'Active' : 'Offline'}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-slate-600 font-medium">
                <span className={`w-2 h-2 rounded-full ${isCloudflareConfigured() ? 'bg-sky-500' : 'bg-amber-400'}`} />
                Cloudflare D1
              </span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-50 text-sky-700 border border-sky-200">
                Active
              </span>
            </div>
          </div>
        </aside>

        {/* ======================================================== */}
        {/* RIGHT MAIN WORKSPACE */}
        {/* ======================================================== */}
        <div className="flex-1 min-w-0 w-full space-y-6">
          {/* Main Workspace Header Bar */}
          <div className="liquid-glass-card rounded-2xl p-4 sm:p-5 flex items-center justify-between gap-4 border border-slate-200/80 bg-white/80 shadow-xs">
            <div>
              <h1 className="text-lg sm:text-xl font-display font-bold text-slate-900 tracking-tight flex items-center gap-2">
                {activeAdminTab === 'upload' && <><Zap className="w-5 h-5 text-amber-500" /><span>Upload Photos to Event</span></>}
                {activeAdminTab === 'events' && <><Calendar className="w-5 h-5 text-blue-600" /><span>Event Albums & Covers</span></>}
                {activeAdminTab === 'albums' && <><BookOpen className="w-5 h-5 text-violet-600" /><span>Master Collections & Albums</span></>}
                {activeAdminTab === 'link_galleries' && <><Share2 className="w-5 h-5 text-sky-600" /><span>Client Private Galleries</span></>}
                {activeAdminTab === 'photos' && <><ImageIcon className="w-5 h-5 text-indigo-600" /><span>Photo Vault (All Media)</span></>}
                {activeAdminTab === 'messages' && <><Mail className="w-5 h-5 text-emerald-600" /><span>Client Messages & Inquiries</span></>}
                {activeAdminTab === 'branding' && <><Sliders className="w-5 h-5 text-sky-600" /><span>Studio Branding & Colors</span></>}
                {activeAdminTab === 'about' && <><User className="w-5 h-5 text-slate-600" /><span>About Story & Team</span></>}
                {activeAdminTab === 'contact' && <><Phone className="w-5 h-5 text-emerald-600" /><span>Contact Information</span></>}
                {activeAdminTab === 'security' && <><KeyRound className="w-5 h-5 text-emerald-600" /><span>Security & Master Passcode</span></>}
                {activeAdminTab === 'users' && <><Users className="w-5 h-5 text-violet-600" /><span>Staff Uploader Accounts</span></>}
                {activeAdminTab === 'setup' && <><FileCode className="w-5 h-5 text-slate-600" /><span>Storage & System Setup</span></>}
              </h1>
              <p className="text-xs text-slate-500 mt-0.5">
                {activeAdminTab === 'upload' && 'Upload high-resolution camera original photos directly to Cloudflare R2.'}
                {activeAdminTab === 'events' && 'Create and edit showcase events with custom dates, locations, and cover photos.'}
                {activeAdminTab === 'albums' && 'Organize weddings, corporate shoots, and multi-day celebrations into collections.'}
                {activeAdminTab === 'link_galleries' && 'Generate secure private links and QR standees for your clients.'}
                {activeAdminTab === 'photos' && 'Browse, search, and manage all photographs stored in the studio cloud.'}
                {activeAdminTab === 'messages' && 'Read inquiries sent by potential clients from your website contact form.'}
                {activeAdminTab === 'branding' && 'Customize studio name, logo, typography, hero layout, and accent colors.'}
                {activeAdminTab === 'about' && 'Update the about profile, lead photographer story, awards, and team members.'}
                {activeAdminTab === 'contact' && 'Set public phone number, email address, physical address, and social links.'}
                {activeAdminTab === 'security' && 'Update master admin passcode and manage security settings.'}
                {activeAdminTab === 'users' && 'Add staff uploader accounts for assistants and field photographers.'}
                {activeAdminTab === 'setup' && 'Cloudflare D1 and Cloudflare R2 configuration guide and credentials.'}
              </p>
            </div>

            <div className="flex items-center gap-2">
              {activeAdminTab !== 'upload' && (
                <button
                  type="button"
                  onClick={() => setActiveAdminTab('upload')}
                  className="px-3.5 py-1.5 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-700 text-xs font-bold border border-sky-200 shadow-2xs transition-all cursor-pointer flex items-center gap-1.5"
                >
                  <Zap className="w-3.5 h-3.5 text-amber-500" />
                  <span className="hidden sm:inline">Upload Photos</span>
                </button>
              )}
              {activeAdminTab !== 'events' && (
                <button
                  type="button"
                  onClick={() => setActiveAdminTab('events')}
                  className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold shadow-2xs transition-all cursor-pointer hidden md:flex items-center gap-1.5"
                >
                  <Calendar className="w-3.5 h-3.5 text-blue-600" />
                  <span>Events</span>
                </button>
              )}
            </div>
          </div>
      {/* ============================================================ */}
      {/* TAB 0: SITE BRANDING & GLOBAL NAME (SITE NAME, LOGO, FOOTER) */}
      {/* ============================================================ */}
      {activeAdminTab === 'branding' && (
        <div className="space-y-8 animate-fade-in">
          {/* Header & Description */}
          <div className="liquid-glass-card rounded-3xl p-6 sm:p-8 space-y-4">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div>
                <h2 className="text-xl sm:text-2xl font-display font-bold text-slate-900 flex items-center gap-2">
                  <Sliders className="w-6 h-6 text-sky-600" />
                  <span>Site Name, Logo & Global Branding</span>
                </h2>
                <p className="text-xs text-slate-600 mt-1">
                  Yahan se aap site ka name, logo aur branding poori site ke liye edit kar sakte hain. Header, Footer, Gallery Hero, Browser Tab, aur Contact Page par instant update hoga.
                </p>
              </div>

              <span className="px-3 py-1 rounded-full bg-sky-500/10 border border-sky-300 text-sky-800 text-xs font-semibold shrink-0">
                Global Live Synchronization
              </span>
            </div>

            {/* Live Interactive Preview Card */}
            <div className="mt-4 p-5 rounded-2xl bg-white/40 border border-white/80 space-y-4 shadow-inner">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Live Preview: Header Brand Look
                </span>
                <span className="text-[10px] text-emerald-700 bg-emerald-100/80 px-2 py-0.5 rounded-md font-medium">
                  Realtime Preview
                </span>
              </div>

              {/* Header Preview */}
              <div className="liquid-glass-nav rounded-2xl p-4 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  {settingsForm.logoUrl ? (
                    <div className="w-10 h-10 rounded-xl overflow-hidden bg-white/90 border border-white flex items-center justify-center shadow-md shrink-0">
                      <img
                        src={settingsForm.logoUrl}
                        alt={settingsForm.siteName}
                        className="w-full h-full object-cover"
                      />
                    </div>
                  ) : (
                    <div className="w-10 h-10 rounded-xl bg-white/90 border border-white flex items-center justify-center shadow-md text-slate-800 shrink-0">
                      {settingsForm.logoIcon === 'sparkles' ? (
                        <Sparkles className="w-5 h-5" />
                      ) : settingsForm.logoIcon === 'aperture' ? (
                        <Aperture className="w-5 h-5" />
                      ) : settingsForm.logoIcon === 'image' ? (
                        <ImageIcon className="w-5 h-5" />
                      ) : settingsForm.logoIcon === 'gem' ? (
                        <Gem className="w-5 h-5" />
                      ) : (
                        <Camera className="w-5 h-5" />
                      )}
                    </div>
                  )}
                  <div>
                    <span className="font-display font-bold text-lg text-slate-900 tracking-tight">
                      {settingsForm.siteName || 'Studio Branding'}
                    </span>
                    <p className="text-[11px] text-slate-500 font-medium">
                      {settingsForm.tagline || 'Fine Art & Event Photography Studio'}
                    </p>
                  </div>
                </div>
                <div className="text-xs text-slate-400 font-mono hidden md:block">
                  Document Title: {settingsForm.siteName || 'Studio'} — {settingsForm.tagline || 'Photography'}
                </div>
              </div>
            </div>
          </div>

          {/* Settings Form */}
          <form noValidate onSubmit={handleSaveSettings} autoComplete="off" className="liquid-glass-card rounded-3xl p-6 sm:p-8 space-y-6">
            {settingsSuccessMsg && (
              <div className="p-4 rounded-2xl bg-emerald-500/15 border border-emerald-400 text-emerald-900 text-xs sm:text-sm font-semibold flex items-center gap-2 animate-fade-in">
                <CheckCircle className="w-5 h-5 text-emerald-600 shrink-0" />
                <span>{settingsSuccessMsg}</span>
              </div>
            )}
            {settingsErrorMsg && (
              <div className="p-4 rounded-2xl bg-rose-500/15 border border-rose-400 text-rose-900 text-xs sm:text-sm font-semibold flex items-center gap-2 animate-fade-in">
                <AlertCircle className="w-5 h-5 text-rose-600 shrink-0" />
                <span>{settingsErrorMsg}</span>
              </div>
            )}

            {/* Section 1: Brand Identity */}
            <div className="space-y-4">
              <h3 className="text-sm font-bold uppercase tracking-wider text-slate-800 border-b border-white/80 pb-2">
                1. Site Name & Tagline
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700">
                    Site Brand Name <span className="text-slate-400 font-normal">(Optional)</span>
                  </label>
                  <input
                    id="setting-site-name-input"
                    type="text"
                    placeholder="e.g. Zeno Gallery Photography (leave blank to use default)"
                    value={settingsForm.siteName}
                    onChange={e => {
                      settingsDirtyRef.current = true;
                      setSettingsForm({ ...settingsForm, siteName: e.target.value });
                    }}
                    className="w-full px-4 py-2.5 rounded-xl liquid-glass-input text-sm text-slate-900 font-semibold"
                  />
                  <p className="text-[11px] text-slate-500">
                    Yeh name Navbar, Footer, Hero poster aur browser tab me show hoga.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700">
                    Studio Tagline / Subtitle
                  </label>
                  <input
                    id="setting-tagline-input"
                    type="text"
                    placeholder="e.g. Fine Art & Event Photography Studio"
                    value={settingsForm.tagline}
                    onChange={e => setSettingsForm({ ...settingsForm, tagline: e.target.value })}
                    className="w-full px-4 py-2.5 rounded-xl liquid-glass-input text-sm text-slate-900"
                  />
                  <p className="text-[11px] text-slate-500">
                    Brand name ke niche subtitle ki tarah display hota hai.
                  </p>
                </div>

                {/* Public Client Website URL (Cloudflare Pages / Custom Domain) */}
                <div className="sm:col-span-2 space-y-1.5 pt-2">
                  <label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                    <Globe className="w-3.5 h-3.5 text-sky-600" />
                    <span>Public Website URL (Cloudflare Pages / Custom Domain)</span>
                  </label>
                  <input
                    id="setting-public-gallery-url-input"
                    type="url"
                    placeholder="e.g. https://zenogallery.in"
                    value={settingsForm.publicGalleryUrl || ''}
                    onChange={e => setSettingsForm({ ...settingsForm, publicGalleryUrl: e.target.value })}
                    className="w-full px-4 py-2.5 rounded-xl liquid-glass-input text-sm text-slate-900 font-mono"
                  />
                  <p className="text-[11px] text-slate-500">
                    Admin Panel me banaye gaye sabhi <strong>Album Links</strong>, <strong>Client Selection Gallery Links</strong> aur <strong>QR Codes</strong> isi domain ke banenge (kabhi bhi Vercel ka admin link nahi banega).
                  </p>
                </div>
              </div>
            </div>

            {/* Section 2: Logo Customization (Upload or Icon) */}
            <div className="space-y-4 pt-2">
              <h3 className="text-sm font-bold uppercase tracking-wider text-slate-800 border-b border-white/80 pb-2">
                2. Site Logo (Custom Image or Modern Icon)
              </h3>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
                {/* Custom Image Logo Upload */}
                <div className="p-5 rounded-2xl bg-white/40 border border-white/80 space-y-4">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-slate-800">
                      Upload Custom Logo Image
                    </label>
                    {settingsForm.logoUrl && (
                      <button
                        type="button"
                        onClick={() => setSettingsForm({ ...settingsForm, logoUrl: '' })}
                        className="text-[11px] text-rose-600 hover:text-rose-800 font-medium"
                      >
                        Remove Logo Image
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-4">
                    {/* Logo Preview */}
                    <div className="w-16 h-16 rounded-2xl bg-white border border-white/90 shadow-md flex items-center justify-center overflow-hidden shrink-0">
                      {settingsForm.logoUrl ? (
                        <img
                          src={settingsForm.logoUrl}
                          alt="Logo Preview"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Camera className="w-7 h-7 text-slate-400" />
                      )}
                    </div>

                    <div className="flex-1 space-y-2">
                      <label className="liquid-glass-button px-4 py-2 rounded-xl text-xs font-semibold text-slate-800 cursor-pointer inline-flex items-center gap-2">
                        <Upload className="w-3.5 h-3.5 text-sky-600" />
                        <span>{logoUploading ? 'Uploading Logo...' : 'Choose Logo File'}</span>
                        <input
                          type="file"
                          accept="image/*"
                          disabled={logoUploading}
                          onChange={handleLogoUpload}
                          className="hidden"
                        />
                      </label>
                      {logoUploadError && (
                        <p className="text-[11px] text-rose-600">{logoUploadError}</p>
                      )}
                      <p className="text-[10px] text-slate-500">
                        PNG, SVG, JPG, WebP supported. Transparent background recommended.
                      </p>
                    </div>
                  </div>

                  <div className="pt-2">
                    <label className="text-xs font-semibold text-slate-700">Or Paste Image URL</label>
                    <input
                      type="text"
                      placeholder="https://example.com/logo.png"
                      value={settingsForm.logoUrl || ''}
                      onChange={e => setSettingsForm({ ...settingsForm, logoUrl: e.target.value })}
                      className="mt-1 w-full px-4 py-2 rounded-xl liquid-glass-input text-xs text-slate-900"
                    />
                  </div>
                </div>

                {/* Home Page Poster Image Selector */}
                <div className="p-5 rounded-2xl bg-white/40 border border-white/80 space-y-4 mt-6 mb-6">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-slate-800">
                      Home Page Hero Poster (Background Image)
                    </label>
                    {settingsForm.heroPosterUrl && (
                      <button
                        type="button"
                        onClick={() => setSettingsForm({ ...settingsForm, heroPosterUrl: '' })}
                        className="text-[11px] text-rose-600 hover:text-rose-800 font-medium"
                      >
                        Remove Poster
                      </button>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500">
                    Select a high-resolution background photograph for the main event exploration hero banner across desktop and mobile views.
                  </p>

                  <div className="flex flex-col sm:flex-row items-center gap-4">
                    <div className="w-full sm:w-48 aspect-video rounded-xl bg-slate-100 border border-slate-300 shadow-sm flex items-center justify-center overflow-hidden shrink-0">
                      {settingsForm.heroPosterUrl ? (
                        <img
                          src={settingsForm.heroPosterUrl}
                          alt="Poster Preview"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="text-center space-y-1 p-2">
                          <ImageIcon className="w-6 h-6 mx-auto text-slate-400" />
                          <span className="text-[9px] text-slate-400 block">Using Default Unsplash Image</span>
                        </div>
                      )}
                    </div>

                    <div className="flex-1 space-y-2 w-full">
                      <label className="liquid-glass-button px-4 py-2.5 rounded-xl text-xs font-semibold text-slate-800 cursor-pointer inline-flex items-center justify-center sm:justify-start w-full sm:w-auto gap-2">
                        <Upload className="w-3.5 h-3.5 text-sky-600" />
                        <span>{posterUploading ? 'Uploading Poster...' : 'Upload Poster Image'}</span>
                        <input
                          type="file"
                          accept="image/*"
                          disabled={posterUploading}
                          onChange={handlePosterUpload}
                          className="hidden"
                        />
                      </label>
                      {posterUploadError && (
                        <p className="text-[11px] text-rose-600">{posterUploadError}</p>
                      )}
                      <p className="text-[10px] text-slate-500">
                        Landscape (16:9) image recommended. Max size 15MB.
                      </p>
                    </div>
                  </div>
                </div>

                {/* Vector Brand Icon Selector */}
                <div className="p-5 rounded-2xl bg-white/40 border border-white/80 space-y-3">
                  <label className="text-xs font-semibold text-slate-800">
                    Default Vector Brand Mark (Used if no image logo is uploaded)
                  </label>
                  <p className="text-[11px] text-slate-500">
                    If no custom image logo is uploaded, this selected emblem will serve as your brand icon:
                  </p>

                  <div className="grid grid-cols-5 gap-2 pt-1">
                    {[
                      { key: 'camera', label: 'Camera', icon: Camera },
                      { key: 'sparkles', label: 'Sparkles', icon: Sparkles },
                      { key: 'aperture', label: 'Aperture', icon: Aperture },
                      { key: 'image', label: 'Gallery', icon: ImageIcon },
                      { key: 'gem', label: 'Luxury', icon: Gem },
                    ].map(item => {
                      const IconComp = item.icon;
                      const isSelected = (!settingsForm.logoIcon && item.key === 'camera') || settingsForm.logoIcon === item.key;
                      return (
                        <button
                          key={item.key}
                          type="button"
                          onClick={() => setSettingsForm({ ...settingsForm, logoIcon: item.key as any })}
                          className={`p-3 rounded-xl flex flex-col items-center gap-1.5 transition-all text-xs ${
                            isSelected
                              ? 'bg-slate-900 text-white shadow-md'
                              : 'bg-white/70 hover:bg-white text-slate-700 border border-white'
                          }`}
                        >
                          <IconComp className="w-5 h-5" />
                          <span className="text-[10px] font-medium">{item.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>

            {/* Section 3: Studio Coordinates & Footer Copyright */}
            <div className="space-y-4 pt-2">
              <h3 className="text-sm font-bold uppercase tracking-wider text-slate-800 border-b border-white/80 pb-2">
                3. Studio Coordinates & Footer
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700">Studio Inquiries Email</label>
                  <input
                    type="email"
                    placeholder="contact@lumina-studio.com"
                    value={settingsForm.contactEmail || ''}
                    onChange={e => setSettingsForm({ ...settingsForm, contactEmail: e.target.value })}
                    className="w-full px-4 py-2.5 rounded-xl liquid-glass-input text-xs sm:text-sm text-slate-900"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700">Studio Phone / WhatsApp</label>
                  <input
                    type="tel"
                    placeholder="+1 (555) 234-5678"
                    value={settingsForm.contactPhone || ''}
                    onChange={e => setSettingsForm({ ...settingsForm, contactPhone: e.target.value })}
                    className="w-full px-4 py-2.5 rounded-xl liquid-glass-input text-xs sm:text-sm text-slate-900"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700">Atelier / City Location</label>
                  <input
                    type="text"
                    placeholder="e.g. Gurugram, Delhi NCR"
                    value={settingsForm.atelierLocation || ''}
                    onChange={e => setSettingsForm({ ...settingsForm, atelierLocation: e.target.value })}
                    className="w-full px-4 py-2.5 rounded-xl liquid-glass-input text-xs sm:text-sm text-slate-900"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700">Footer Copyright Name</label>
                  <input
                    type="text"
                    placeholder="e.g. Lumina Studio"
                    value={settingsForm.copyrightName || ''}
                    onChange={e => setSettingsForm({ ...settingsForm, copyrightName: e.target.value })}
                    className="w-full px-4 py-2.5 rounded-xl liquid-glass-input text-xs sm:text-sm text-slate-900"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700">Footer Subtitle</label>
                  <input
                    type="text"
                    placeholder="e.g. Fine Art Photography Studio"
                    value={settingsForm.footerText || ''}
                    onChange={e => setSettingsForm({ ...settingsForm, footerText: e.target.value })}
                    className="w-full px-4 py-2.5 rounded-xl liquid-glass-input text-xs sm:text-sm text-slate-900"
                  />
                </div>
              </div>
            </div>

            {/* Save Button */}
            <div className="pt-4 border-t border-white/80 flex items-center justify-end">
              <button
                id="save-site-branding-btn"
                type="submit"
                disabled={settingsSaving || logoUploading || posterUploading}
                className="px-8 py-3 rounded-xl liquid-glass-button text-xs sm:text-sm font-bold text-slate-900 shadow-md flex items-center gap-2 transition-all disabled:opacity-50 cursor-pointer"
              >
                {settingsSaving ? (
                  <div className="w-4 h-4 border-2 border-slate-800 border-t-transparent rounded-full animate-spin" />
                ) : (
                  <>
                    <CheckCircle className="w-4 h-4 text-emerald-600" />
                    <span>Save Site Name & Logo Across Site</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ============================================================ */}
      {/* TAB: MANAGE MASTER ALBUMS (CREATE, EDIT, GROUP EVENTS, SHARE) */}
      {/* ============================================================ */}
      {activeAdminTab === 'albums' && (
        <div className="space-y-8">
          {/* Create or Edit Album Form */}
          <div className="liquid-glass-card rounded-3xl p-6 sm:p-8 space-y-6">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-xl font-display font-bold text-slate-900 flex items-center gap-2">
                  <BookOpen className="w-5 h-5 text-violet-600" />
                  <span>{editingAlbum ? 'Edit Master Album' : 'Create New Master Album'}</span>
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Create an album with a custom poster & title. You can add multiple events inside it and share a standalone public link.
                </p>
              </div>
              {editingAlbum && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingAlbum(null);
                    setAlbumTitle('');
                    setAlbumPosterUrl('');
                    setAlbumDescription('');
                    setAlbumDate('');
                    setAlbumPosterUploadError('');
                    setAlbumMainPersonName('');
                    setAlbumMainPersonPhoto('');
                    setAlbumMainPersonTitle('');
                    setAlbumAboutStory('');
                    setAlbumTeamMembers([]);
                    setIsAlbumAboutExpanded(false);
                    setIsAlbumLeadPersonOpen(false);
                    setAlbumPhotographerName('');
                    setAlbumPhotographerTitle('');
                    setAlbumPhotographerPhoto('');
                    setAlbumPhotographerBio('');
                    setAlbumPhotographerInstagram('');
                    setAlbumPhotographerPhone('');
                    setIsAlbumPhotographerExpanded(false);
                  }}
                  className="text-xs text-rose-600 font-semibold hover:underline cursor-pointer"
                >
                  Cancel Edit
                </button>
              )}
            </div>

            {albumPosterUploadError && (
              <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>{albumPosterUploadError}</span>
              </div>
            )}

            <form noValidate onSubmit={handleSaveAlbum} autoComplete="off" className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="font-semibold text-slate-700">
                    Album Name / Title <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Royal Rajasthan Weddings 2026"
                    value={albumTitle}
                    onChange={e => setAlbumTitle(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl liquid-glass-input text-slate-800 text-xs mt-1"
                  />
                </div>

                <div>
                  <label className="font-semibold text-slate-700">Album Date / Season / Label</label>
                  <input
                    type="text"
                    placeholder="e.g. Spring / Summer 2026"
                    value={albumDate}
                    onChange={e => setAlbumDate(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl liquid-glass-input text-slate-800 text-xs mt-1"
                  />
                </div>
              </div>

              <div>
                <label className="font-semibold text-slate-700">Album Description / Overview</label>
                <textarea
                  rows={2}
                  placeholder="Describe this collection of events (e.g. Grand wedding celebration covering Mehendi, Sangeet, and Reception)..."
                  value={albumDescription}
                  onChange={e => setAlbumDescription(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl liquid-glass-input text-slate-800 text-xs mt-1 resize-none"
                />
              </div>

              {/* Album Poster Image - File Upload or URL */}
              <div className="p-4 rounded-2xl bg-white/40 border border-white/80 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <label className="font-semibold text-slate-800 text-xs block">
                      Album Poster / Cover Image <span className="text-rose-500">*</span>
                    </label>
                    <p className="text-[11px] text-slate-500">
                      Upload poster directly from your phone/computer or paste an image URL.
                    </p>
                  </div>
                  {albumPosterUrl && (
                    <button
                      type="button"
                      onClick={() => setAlbumPosterUrl('')}
                      className="text-[11px] text-rose-600 hover:text-rose-800 font-semibold cursor-pointer"
                    >
                      Remove poster
                    </button>
                  )}
                </div>

                <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
                  {/* Poster Preview */}
                  <div className="w-28 h-20 rounded-xl overflow-hidden bg-slate-100 border border-slate-200 shrink-0 flex items-center justify-center relative group shadow-xs">
                    {albumPosterUrl ? (
                      <img
                        src={albumPosterUrl}
                        alt="Poster Preview"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="text-center p-2">
                        <ImageIcon className="w-6 h-6 text-slate-300 mx-auto" />
                        <span className="text-[9px] text-slate-400 block mt-0.5">No Poster</span>
                      </div>
                    )}
                  </div>

                  {/* Upload Controls */}
                  <div className="flex-1 w-full space-y-2">
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                      <label className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white font-semibold cursor-pointer flex items-center justify-center gap-2 transition-all shadow-xs shrink-0">
                        {albumPosterUploading ? (
                          <>
                            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                            <span>Uploading Poster...</span>
                          </>
                        ) : (
                          <>
                            <Upload className="w-3.5 h-3.5" />
                            <span>Upload Poster from Device</span>
                          </>
                        )}
                        <input
                          type="file"
                          accept="image/*"
                          disabled={albumPosterUploading}
                          onChange={handleAlbumPosterUpload}
                          className="hidden"
                        />
                      </label>
                      <span className="text-slate-400 text-center font-medium">or</span>
                      <input
                        type="text"
                        placeholder="Paste web link (optional, only if not choosing from device)"
                        value={albumPosterUrl}
                        onChange={e => setAlbumPosterUrl(e.target.value)}
                        className="flex-1 px-3 py-2 rounded-xl liquid-glass-input text-slate-800 text-xs"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Album About Story, Lead Person & Team Configuration (1 Main Person + 4 Team Members + Story) */}
              <div className="pt-2 border-t border-slate-100">
                <div className="w-full flex items-center justify-between p-3.5 rounded-2xl bg-gradient-to-r from-violet-50/80 via-purple-50/40 to-white border border-violet-100/90 text-xs font-bold text-violet-900 shadow-2xs">
                  <div className="flex items-center gap-2">
                    <User className="w-4 h-4 text-violet-600" />
                    <span>Album Story, Lead Person &amp; Team Page</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsAlbumAboutExpanded(!isAlbumAboutExpanded)}
                    className={`px-3 py-1 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
                      isAlbumAboutExpanded
                        ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                        : 'bg-slate-100 border-slate-200 text-slate-600'
                    }`}
                  >
                    {isAlbumAboutExpanded ? 'ON (Enabled)' : 'OFF'}
                  </button>
                </div>

                {isAlbumAboutExpanded && (
                  <div className="p-4 rounded-2xl bg-white/70 border border-violet-100/80 mt-2 space-y-4 shadow-2xs">
                    <div className="text-xs text-slate-600">
                      Configure the album story, main lead person (e.g. Groom/Bride, Host, or Key Person), and up to 4 core team members. This appears on the Album's About page just like on the main site.
                    </div>

                    {/* 1. Story / Description (Entered ONCE for entire album) */}
                    <div className="space-y-1.5 p-3.5 rounded-2xl bg-white/80 border border-slate-200/80 shadow-2xs">
                      <div className="flex items-center justify-between">
                        <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                          <Award className="w-3.5 h-3.5 text-violet-600" />
                          <span>1. Album Story / Notes (Applied once for this album)</span>
                        </h4>
                        <span className="text-[10px] text-slate-500 font-medium">Entered once, not per person</span>
                      </div>
                      <textarea
                        rows={3}
                        placeholder="Write about the album story, production notes, welcoming words, or guest message..."
                        value={albumAboutStory}
                        onChange={e => setAlbumAboutStory(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl liquid-glass-input text-slate-800 text-xs resize-none"
                      />
                    </div>

                    {/* 2. Lead Person & Team (Optional) */}
                    <div className="space-y-3 pt-2 border-t border-slate-100">
                      <div className="flex items-center justify-between">
                        <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                          <User className="w-3.5 h-3.5 text-violet-600" />
                          <span>2. Lead Person & Team (Optional)</span>
                        </h4>
                      </div>

                      {/* A) Lead / Main Person */}
                      {(!isAlbumLeadPersonOpen && !albumMainPersonName && !albumMainPersonPhoto) ? (
                        <button
                          type="button"
                          onClick={() => setIsAlbumLeadPersonOpen(true)}
                          className="w-full py-2.5 px-3 rounded-xl border border-dashed border-violet-300 bg-violet-50/50 hover:bg-violet-100/60 text-violet-800 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer transition-all shadow-2xs"
                        >
                          <Plus className="w-4 h-4 text-violet-600" />
                          <span>Add Lead / Main Person (e.g. Groom & Bride, Host, or Key Person)</span>
                        </button>
                      ) : (
                        <div className="p-3.5 rounded-2xl bg-white/90 border border-violet-200/80 shadow-2xs space-y-2.5">
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-1.5">
                              <Sparkles className="w-3.5 h-3.5 text-violet-600" />
                              <span className="text-xs font-bold text-slate-800">Lead / Main Person</span>
                              <span className="text-[10px] text-slate-400">(Top of Album About)</span>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setAlbumMainPersonName('');
                                setAlbumMainPersonPhoto('');
                                setAlbumMainPersonTitle('');
                                setIsAlbumLeadPersonOpen(false);
                              }}
                              className="text-[11px] font-semibold text-rose-600 hover:text-rose-700 flex items-center gap-1 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>Remove Lead Person</span>
                            </button>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            <div>
                              <label className="text-[11px] font-semibold text-slate-700">Name</label>
                              <input
                                type="text"
                                placeholder="e.g. Rahul & Pooja or Lead Host"
                                value={albumMainPersonName}
                                onChange={e => setAlbumMainPersonName(e.target.value)}
                                className="w-full px-3 py-1.5 rounded-lg liquid-glass-input text-slate-800 text-xs mt-0.5"
                              />
                            </div>
                            <div>
                              <label className="text-[11px] font-semibold text-slate-700">Role / Title</label>
                              <input
                                type="text"
                                placeholder="e.g. The Couple / Key Person"
                                value={albumMainPersonTitle}
                                onChange={e => setAlbumMainPersonTitle(e.target.value)}
                                className="w-full px-3 py-1.5 rounded-lg liquid-glass-input text-slate-800 text-xs mt-0.5"
                              />
                            </div>
                          </div>

                          <div>
                            <label className="text-[11px] font-semibold text-slate-700">Portrait Photo URL / Upload</label>
                            <div className="flex items-center gap-1.5 mt-0.5">
                              <input
                                type="text"
                                placeholder="https://..."
                                value={albumMainPersonPhoto}
                                onChange={e => setAlbumMainPersonPhoto(e.target.value)}
                                className="flex-1 px-3 py-1.5 rounded-lg liquid-glass-input text-slate-800 text-xs"
                              />
                              <label className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-50 text-slate-800 border border-slate-200 text-xs font-semibold cursor-pointer shrink-0 shadow-2xs">
                                <span>{albumMainPersonUploading ? '...' : 'Upload'}</span>
                                <input
                                  type="file"
                                  accept="image/*"
                                  disabled={albumMainPersonUploading}
                                  onChange={handleAlbumMainPersonUpload}
                                  className="hidden"
                                />
                              </label>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* B) Team Members */}
                      <div className="space-y-2 pt-1 border-t border-slate-100">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                              <Users className="w-3.5 h-3.5 text-violet-600" />
                              <span>Core Team Members ({albumTeamMembers.length}/4)</span>
                            </h4>
                            <button
                              type="button"
                              onClick={() => setAlbumTeamEnabled(prev => !prev)}
                              className={`px-2.5 py-0.5 rounded-lg border text-[11px] font-bold cursor-pointer transition-colors ${
                                albumTeamEnabled
                                  ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
                                  : 'bg-slate-100 border-slate-200 text-slate-500'
                              }`}
                            >
                              {albumTeamEnabled ? 'ON' : 'OFF'}
                            </button>
                          </div>
                          {albumTeamEnabled && (
                          <div className="flex flex-wrap items-center gap-2">
                            {editingAlbum && (
                              <button
                                type="button"
                                disabled={isSyncingAlbumTeam === editingAlbum.id}
                                onClick={() => {
                                  handleSyncAlbumTeamToAllEvents(
                                    editingAlbum,
                                    albumTeamMembers,
                                    {
                                      name: albumMainPersonName,
                                      title: albumMainPersonTitle,
                                      photo: albumMainPersonPhoto,
                                    },
                                    albumAboutStory
                                  );
                                }}
                                className="px-3 py-1 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-all shadow-2xs disabled:opacity-50"
                                title="Apply this team to all events inside this album"
                              >
                                <Check className="w-3 h-3" />
                                <span>{isSyncingAlbumTeam === editingAlbum.id ? 'Applying...' : '⚡ Apply Team to All Events in Album'}</span>
                              </button>
                            )}
                            {albumTeamMembers.length < 4 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setAlbumTeamMembers(prev => [
                                    ...prev,
                                    { id: `team-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`, name: '', role: '', photoUrl: '' },
                                  ])
                                }
                                className="px-2.5 py-1 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors shadow-2xs"
                              >
                                <Plus className="w-3.5 h-3.5" />
                                <span>Add Member ({albumTeamMembers.length}/4)</span>
                              </button>
                            )}
                          </div>
                          )}
                        </div>

                        {albumTeamEnabled && (
                        albumTeamMembers.length === 0 ? (
                          <div className="p-3.5 rounded-xl border border-dashed border-slate-200 bg-slate-50/50 text-center">
                            <p className="text-xs text-slate-400 mb-2">No team members added yet (optional, up to 4).</p>
                            <button
                              type="button"
                              onClick={() =>
                                setAlbumTeamMembers([
                                  { id: `team-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`, name: '', role: '', photoUrl: '' },
                                ])
                              }
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-violet-100 hover:bg-violet-200 text-violet-800 text-xs font-semibold cursor-pointer transition-colors shadow-2xs"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>+ Add Team Member</span>
                            </button>
                          </div>
                        ) : (
                          <div className="space-y-2.5">
                            {albumTeamMembers.map((member, idx) => (
                              <div
                                key={member.id || idx}
                                className="p-3 rounded-xl bg-white/80 border border-slate-200/70 flex flex-col sm:flex-row items-center gap-2.5 shadow-2xs"
                              >
                                <div className="w-10 h-10 rounded-full overflow-hidden shrink-0 bg-slate-100 border border-slate-200 shadow-xs">
                                  {member.photoUrl ? (
                                    <img src={member.photoUrl} alt="Team" className="w-full h-full object-cover" />
                                  ) : (
                                    <Users className="w-4 h-4 text-slate-400 m-auto mt-3" />
                                  )}
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 flex-1 w-full">
                                  <input
                                    type="text"
                                    placeholder="Name"
                                    value={member.name}
                                    onChange={e => {
                                      const updated = [...albumTeamMembers];
                                      updated[idx].name = e.target.value;
                                      setAlbumTeamMembers(updated);
                                    }}
                                    className="px-2.5 py-1.5 rounded-lg liquid-glass-input text-xs text-slate-800"
                                  />
                                  <input
                                    type="text"
                                    placeholder="Role / Title (e.g. Lead Cinematographer)"
                                    value={member.role}
                                    onChange={e => {
                                      const updated = [...albumTeamMembers];
                                      updated[idx].role = e.target.value;
                                      setAlbumTeamMembers(updated);
                                    }}
                                    className="px-2.5 py-1.5 rounded-lg liquid-glass-input text-xs text-slate-800"
                                  />
                                  <div className="flex items-center gap-1.5">
                                    <input
                                      type="text"
                                      placeholder="Photo URL"
                                      value={member.photoUrl}
                                      onChange={e => {
                                        const updated = [...albumTeamMembers];
                                        updated[idx].photoUrl = e.target.value;
                                        setAlbumTeamMembers(updated);
                                      }}
                                      className="flex-1 px-2.5 py-1.5 rounded-lg liquid-glass-input text-xs text-slate-800"
                                    />
                                    <label className="px-2 py-1.5 rounded-lg bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-[11px] font-semibold cursor-pointer shrink-0">
                                      <span>{albumTeamUploadingIndex === idx ? '...' : 'Upload'}</span>
                                      <input
                                        type="file"
                                        accept="image/*"
                                        disabled={albumTeamUploadingIndex === idx}
                                        onChange={e => handleAlbumTeamMemberUpload(idx, e)}
                                        className="hidden"
                                      />
                                    </label>
                                  </div>
                                </div>

                                <button
                                  type="button"
                                  onClick={() => setAlbumTeamMembers(prev => prev.filter((_, i) => i !== idx))}
                                  className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 cursor-pointer shrink-0"
                                  title="Remove team member"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ))}
                          </div>
                        )
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Album Photographer Profile (Featured on Poster Button) */}
              <div className="rounded-2xl border border-purple-200/80 bg-white/80 overflow-hidden shadow-2xs">
                <div
                  className="flex items-center justify-between p-4 cursor-pointer hover:bg-purple-50/40 transition-colors"
                  onClick={() => setIsAlbumPhotographerExpanded(prev => !prev)}
                >
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-purple-100 text-purple-700 flex items-center justify-center shadow-2xs">
                      <Camera className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-sm text-slate-900">Album Photographer Profile</span>
                        <span className="px-2 py-0.5 rounded-full bg-purple-100 text-purple-800 text-[10px] font-bold">
                          Poster Button Feature
                        </span>
                        {albumPhotographerName && (
                          <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" title="Photographer profile active" />
                        )}
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Display photographer's name, large portrait photo, bio, and social links on the album poster via "About Photographer"
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleCopyStudioPhotographerToAlbum();
                      }}
                      className="px-3 py-1.5 rounded-lg bg-purple-50 hover:bg-purple-100 border border-purple-200 text-purple-700 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                      title="Copy photographer details from website Studio About profile"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-purple-600" />
                      <span className="hidden sm:inline">Copy from Studio Profile</span>
                      <span className="sm:hidden">Studio Profile</span>
                    </button>
                    {(albumPhotographerName || editingAlbum?.photographer) && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setAlbumPhotographerName('');
                          setAlbumPhotographerPhoto('');
                          setAlbumPhotographerTitle('');
                          setAlbumPhotographerBio('');
                          setAlbumPhotographerInstagram('');
                          setAlbumPhotographerPhone('');
                          setIsAlbumPhotographerExplicitlyRemoved(true);
                          showNotificationToast('Photographer profile cleared (will be removed when you click Save).', 'info');
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-semibold cursor-pointer"
                        title="Remove photographer profile from this album"
                      >
                        Remove
                      </button>
                    )}
                    <ChevronDown className={`w-5 h-5 text-slate-400 transition-transform duration-200 ${isAlbumPhotographerExpanded ? 'rotate-180' : ''}`} />
                  </div>
                </div>

                {isAlbumPhotographerExpanded && (
                  <div className="p-4 pt-0 border-t border-purple-100/80 bg-gradient-to-b from-purple-50/20 to-white/40 space-y-4 mt-2">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Photographer Name <span className="text-rose-500">*</span>
                        </label>
                        <input
                          type="text"
                          placeholder="e.g. Rahul Sharma"
                          value={albumPhotographerName}
                          onChange={e => setAlbumPhotographerName(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl liquid-glass-input text-xs text-slate-900"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Designation / Title
                        </label>
                        <input
                          type="text"
                          placeholder="e.g. Lead Wedding Photographer & Visual Artist"
                          value={albumPhotographerTitle}
                          onChange={e => setAlbumPhotographerTitle(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl liquid-glass-input text-xs text-slate-900"
                        />
                      </div>
                    </div>

                    {/* Large Portrait Photo */}
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Photographer Portrait Photo (High Resolution / Large)
                      </label>
                      <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3">
                        {albumPhotographerPhoto ? (
                          <div className="relative group w-20 h-24 rounded-xl overflow-hidden border-2 border-purple-300 shadow-sm shrink-0 bg-slate-100">
                            <img
                              src={albumPhotographerPhoto}
                              alt="Photographer preview"
                              className="w-full h-full object-cover"
                            />
                            <button
                              type="button"
                              onClick={() => setAlbumPhotographerPhoto('')}
                              className="absolute inset-0 bg-black/60 text-white opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity text-[10px] font-bold cursor-pointer"
                            >
                              Remove
                            </button>
                          </div>
                        ) : (
                          <div className="w-20 h-24 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 flex flex-col items-center justify-center text-slate-400 shrink-0">
                            <Camera className="w-6 h-6 mb-1 text-slate-300" />
                            <span className="text-[10px]">No Photo</span>
                          </div>
                        )}

                        <div className="flex-1 w-full space-y-2">
                          <div className="flex items-center gap-2">
                            <input
                              type="text"
                              placeholder="Paste Photo URL or upload from device"
                              value={albumPhotographerPhoto}
                              onChange={e => setAlbumPhotographerPhoto(e.target.value)}
                              className="flex-1 px-3 py-2 rounded-xl liquid-glass-input text-xs text-slate-900"
                            />
                            <label className="px-3 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-2xs shrink-0 transition-colors">
                              <Upload className="w-3.5 h-3.5" />
                              <span>{albumPhotographerUploading ? 'Uploading...' : 'Choose File'}</span>
                              <input
                                type="file"
                                accept="image/*"
                                disabled={albumPhotographerUploading}
                                onChange={handleAlbumPhotographerUpload}
                                className="hidden"
                              />
                            </label>
                          </div>
                          <p className="text-[11px] text-slate-500">
                            💡 Tip: Upload high quality portrait (3:4 or 4:5 vertical orientation) photo. Automatically optimized for fast loading and crisp display.
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Bio / Statement */}
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Photographer Bio / Artist Statement
                      </label>
                      <textarea
                        rows={3}
                        placeholder="Brief introduction, photography style, passion or note to the clients..."
                        value={albumPhotographerBio}
                        onChange={e => setAlbumPhotographerBio(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl liquid-glass-input text-xs text-slate-900 leading-relaxed"
                      />
                    </div>

                    {/* Social / Contact */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Instagram Handle / Link
                        </label>
                        <div className="relative">
                          <input
                            type="text"
                            placeholder="@username or https://instagram.com/..."
                            value={albumPhotographerInstagram}
                            onChange={e => setAlbumPhotographerInstagram(e.target.value)}
                            className="w-full pl-8 pr-3 py-2 rounded-xl liquid-glass-input text-xs text-slate-900"
                          />
                          <Instagram className="w-3.5 h-3.5 text-pink-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Phone / WhatsApp Number
                        </label>
                        <div className="relative">
                          <input
                            type="text"
                            placeholder="+91 98765 43210"
                            value={albumPhotographerPhone}
                            onChange={e => setAlbumPhotographerPhone(e.target.value)}
                            className="w-full pl-8 pr-3 py-2 rounded-xl liquid-glass-input text-xs text-slate-900"
                          />
                          <Phone className="w-3.5 h-3.5 text-emerald-600 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Search by Face Toggle for Master Album */}
              <div className="p-3.5 rounded-2xl bg-sky-50/70 border border-sky-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <ScanFace className="w-4 h-4 text-sky-600 mt-0.5 shrink-0" />
                  <div>
                    <p className="text-xs font-bold text-slate-900">
                      Enable AI &quot;Search by Face&quot; on this Album
                    </p>
                    <p className="text-[11px] text-slate-600">
                      When ON, guests opening this album can upload a selfie to find their photos with zero extra site load.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setAlbumFaceSearchEnabled(prev => !prev)}
                  className={`px-3.5 py-1.5 rounded-xl border text-xs font-bold cursor-pointer select-none shrink-0 transition-colors ${
                    albumFaceSearchEnabled
                      ? 'bg-emerald-50 border-emerald-300 text-emerald-800 shadow-2xs'
                      : 'bg-white border-sky-200 text-slate-600'
                  }`}
                >
                  {albumFaceSearchEnabled ? 'ON (Enabled)' : 'OFF'}
                </button>
              </div>

              {/* Permanent Link Info Banner */}
              <div className="p-3 rounded-2xl bg-violet-50/70 border border-violet-200/70 flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <Share2 className="w-4 h-4 text-violet-600 shrink-0" />
                  <div className="min-w-0 flex-1">
                    {editingAlbum ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-slate-800">Permanent Link &amp; QR:</span>
                        <code className="text-[11px] font-mono text-violet-800 bg-white px-2 py-0.5 rounded-lg border border-violet-200 truncate">
                          {getAlbumShareUrl(editingAlbum.id)}
                        </code>
                        <span className="text-[10px] text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200 font-semibold">
                          ✓ 100% Immutable (Link &amp; QR Code will never change)
                        </span>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-slate-800">Link Preview:</span>
                        <code className="text-[11px] font-mono text-violet-800 bg-white px-2 py-0.5 rounded-lg border border-violet-200 truncate">
                          {`${getPublicGalleryBaseUrl(siteSettings?.publicGalleryUrl)}/#album-${generateAlbumSlug(albumTitle) || 'name'}-[timestamp]`}
                        </code>
                        <span className="text-[10px] text-slate-500">
                          (Name automatically included before the number)
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-3 pt-2">
                <button
                  type="submit"
                  disabled={albumPosterUploading}
                  className="py-3 px-6 rounded-xl bg-gradient-to-r from-violet-600 to-purple-600 hover:from-violet-700 hover:to-purple-700 text-white text-xs font-bold shadow-md shadow-violet-500/20 flex items-center gap-2 cursor-pointer transition-all disabled:opacity-50"
                >
                  <Plus className="w-4 h-4" />
                  <span>{editingAlbum ? 'Update Album' : 'Create Album'}</span>
                </button>
                {(editingAlbum || albumTitle || albumPosterUrl) && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingAlbum(null);
                      setAlbumTitle('');
                      setAlbumPosterUrl('');
                      setAlbumDescription('');
                      setAlbumDate('');
                      setAlbumPosterUploadError('');
                      setAlbumMainPersonName('');
                      setAlbumMainPersonPhoto('');
                      setAlbumMainPersonTitle('');
                      setAlbumAboutStory('');
                      setAlbumTeamMembers([]);
                      setIsAlbumAboutExpanded(false);
                      setIsAlbumLeadPersonOpen(false);
                      setAlbumPhotographerName('');
                      setAlbumPhotographerPhoto('');
                      setAlbumPhotographerTitle('');
                      setAlbumPhotographerBio('');
                      setAlbumPhotographerInstagram('');
                      setAlbumPhotographerPhone('');
                      setIsAlbumPhotographerExpanded(false);
                      setAlbumFaceSearchEnabled(false);
                      setAlbumTeamEnabled(false);
                      showNotificationToast('Album creation cancelled. No data or photos saved.', 'info');
                    }}
                    className="py-3 px-4 rounded-xl border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-100 cursor-pointer"
                  >
                    Cancel / Clear
                  </button>
                )}
              </div>
            </form>
          </div>

          {/* Configured Albums List */}
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <h3 className="font-display font-bold text-lg text-slate-900 flex items-center gap-2">
                  <BookOpen className="w-5 h-5 text-violet-600" />
                  <span>Configured Albums ({albums.length})</span>
                </h3>
                <span className="px-2.5 py-1 rounded-full bg-violet-100 border border-violet-300 text-violet-800 text-[11px] font-semibold flex items-center gap-1.5 shadow-2xs">
                  <span className="w-2 h-2 rounded-full bg-violet-500 animate-pulse" />
                  Live Sync
                </span>
              </div>

              {/* Search Albums */}
              {albums.length > 2 && (
                <div className="relative w-full sm:w-64">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Search albums..."
                    value={adminAlbumSearch}
                    onChange={e => setAdminAlbumSearch(e.target.value)}
                    className="w-full pl-8 pr-3 py-1.5 rounded-xl liquid-glass-input text-xs text-slate-800"
                  />
                </div>
              )}
            </div>

            {albums.length === 0 ? (
              <div className="liquid-glass-card rounded-2xl p-10 text-center space-y-3">
                <div className="w-12 h-12 rounded-2xl bg-violet-50 text-violet-600 flex items-center justify-center mx-auto">
                  <BookOpen className="w-6 h-6" />
                </div>
                <h4 className="font-bold text-slate-800 text-sm">No Albums Created Yet</h4>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  Create your first master album above by entering a name and uploading a cover poster. You can then add multiple events inside it and share a dedicated link with clients!
                </p>
              </div>
            ) : (
              <div className="space-y-6">
                {albums
                  .filter(alb => !adminAlbumSearch || alb.title.toLowerCase().includes(adminAlbumSearch.toLowerCase()) || alb.description?.toLowerCase().includes(adminAlbumSearch.toLowerCase()))
                  .map(alb => {
                    const albumEvents = sortEventsNewestFirst(events.filter(e => e.albumId === alb.id || alb.eventIds?.includes(e.id)));
                    const isCopied = copiedAlbumId === alb.id;

                    return (
                      <div
                        key={alb.id}
                        className="liquid-glass-card rounded-3xl p-5 sm:p-6 space-y-5 border border-violet-100/80 shadow-md"
                      >
                        {/* Album Main Header Card */}
                        <div className="flex flex-col md:flex-row gap-5 items-start">
                          {/* Album Poster */}
                          <div className="w-full md:w-56 h-36 md:h-36 rounded-2xl overflow-hidden bg-slate-100 border border-slate-200/80 shrink-0 relative shadow-sm group">
                            <img
                              src={alb.coverImage}
                              alt={alb.title}
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                              onError={e => {
                                (e.currentTarget as HTMLImageElement).src = 'https://images.unsplash.com/photo-1519741497674-611481863552?auto=format&fit=crop&w=600&q=80';
                              }}
                            />
                            <div className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-slate-900/80 backdrop-blur-md text-white text-[10px] font-bold flex items-center gap-1">
                              <BookOpen className="w-2.5 h-2.5 text-violet-300" />
                              <span>Album</span>
                            </div>
                          </div>

                          {/* Album Details & Actions */}
                          <div className="flex-1 w-full space-y-3">
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div>
                                <h3 className="font-display font-bold text-lg sm:text-xl text-slate-900">
                                  {alb.title}
                                </h3>
                                {alb.date && (
                                  <p className="text-xs text-slate-500 flex items-center gap-1.5 mt-0.5">
                                    <Calendar className="w-3.5 h-3.5 text-violet-600" />
                                    <span>{alb.date}</span>
                                  </p>
                                )}
                              </div>

                              <span className="px-3 py-1 rounded-full bg-violet-100 text-violet-900 text-xs font-bold border border-violet-200">
                                {albumEvents.length} {albumEvents.length === 1 ? 'Event' : 'Events'} Inside
                              </span>
                            </div>

                            {alb.description && (
                              <p className="text-xs text-slate-600 leading-relaxed line-clamp-2">
                                {alb.description}
                              </p>
                            )}

                            {/* Share Link Banner */}
                            <div className="p-3 rounded-2xl bg-white/70 border border-violet-200/70 flex flex-wrap items-center justify-between gap-2 text-xs">
                              <div className="flex items-center gap-2 min-w-0 flex-1">
                                <Share2 className="w-4 h-4 text-violet-600 shrink-0" />
                                <span className="text-[11px] font-mono text-slate-600 truncate">
                                  {getAlbumShareUrl(alb.id)}
                                </span>
                              </div>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => handleCopyAlbumShareLink(alb)}
                                  className={`px-3 py-1.5 rounded-xl font-bold text-xs flex items-center gap-1.5 transition-all cursor-pointer ${
                                    isCopied
                                      ? 'bg-emerald-600 text-white shadow-xs'
                                      : 'bg-violet-600 hover:bg-violet-700 text-white shadow-xs'
                                  }`}
                                >
                                  {isCopied ? (
                                    <>
                                      <Check className="w-3.5 h-3.5" />
                                      <span>Link Copied!</span>
                                    </>
                                  ) : (
                                    <>
                                      <Copy className="w-3.5 h-3.5" />
                                      <span>Copy Share Link</span>
                                    </>
                                  )}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const fullUrl = getAlbumShareUrl(alb.id);
                                    setQrModalData({
                                      isOpen: true,
                                      title: alb.title,
                                      subtitle: alb.date ? `${alb.date} • Album Gallery` : 'Album Gallery',
                                      shareUrl: fullUrl,
                                      categoryName: 'Album',
                                      coverImageUrl: alb.coverImage,
                                    });
                                  }}
                                  className="px-3 py-1.5 rounded-xl bg-violet-50 hover:bg-violet-100 text-violet-800 border border-violet-200 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                                  title="View & Download QR Standee Card"
                                >
                                  <QrCode className="w-3.5 h-3.5 text-violet-700" />
                                  <span>QR Code</span>
                                </button>
                                <a
                                  href={getAlbumShareUrl(alb.id)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="p-1.5 rounded-xl border border-slate-200 hover:bg-white text-slate-600 hover:text-slate-900 transition-colors cursor-pointer"
                                  title="Preview Public Album View in new tab"
                                >
                                  <ExternalLink className="w-3.5 h-3.5" />
                                </a>
                              </div>
                            </div>

                            {/* Action Buttons Toolbar */}
                            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-100">
                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => openCreateAlbumEventModal(alb)}
                                  className="px-3.5 py-1.5 rounded-xl bg-violet-50 hover:bg-violet-100 border border-violet-200 text-violet-800 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
                                >
                                  <Plus className="w-3.5 h-3.5 text-violet-700" />
                                  <span>+ Create Event in this Album</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={isSyncingAlbumTeam === alb.id}
                                  onClick={() => handleSyncAlbumTeamToAllEvents(alb)}
                                  className="px-3.5 py-1.5 rounded-xl bg-sky-50 hover:bg-sky-100 border border-sky-200 text-sky-800 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50"
                                  title={`Apply this album's team members and lead person to all ${albumEvents.length} events`}
                                >
                                  <Users className="w-3.5 h-3.5 text-sky-600" />
                                  <span>{isSyncingAlbumTeam === alb.id ? 'Syncing...' : `⚡ Apply Team to All (${albumEvents.length}) Events`}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleToggleAlbumFaceSearch(alb)}
                                  className={`px-3 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                                    alb.faceSearchEnabled
                                      ? 'bg-emerald-50 hover:bg-emerald-100 border-emerald-300 text-emerald-800'
                                      : 'bg-slate-100 hover:bg-slate-200 border-slate-200 text-slate-600'
                                  }`}
                                  title="Toggle Search by Face ON/OFF for this Master Album"
                                >
                                  <ScanFace className="w-3.5 h-3.5" />
                                  <span>Face Search: {alb.faceSearchEnabled ? 'ON' : 'OFF'}</span>
                                </button>
                                {albumEvents.length > 0 && (
                                  <div className="inline-flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      disabled={Boolean(scanningFaceTargetId)}
                                      onClick={() => handleScanFacesForEvents(alb.id, alb.title, albumEvents)}
                                      className="px-3 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-800 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50"
                                      title="Scan & index faces in all photos inside this Master Album"
                                    >
                                      <ScanFace className="w-3.5 h-3.5 text-indigo-600" />
                                      <span>
                                        {scanningFaceTargetId === alb.id
                                          ? (faceScanProgressText || 'Indexing Faces...')
                                          : 'Index Faces'}
                                      </span>
                                    </button>
                                    {scanningFaceTargetId === alb.id && (
                                      <button
                                        type="button"
                                        disabled={faceScanCancelling}
                                        onClick={handleCancelFaceScan}
                                        className="px-2.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-1 cursor-pointer shadow-xs disabled:opacity-50"
                                        title="Cancel face indexing (already scanned photos stay saved)"
                                      >
                                        <XCircle className="w-3.5 h-3.5" />
                                        <span>{faceScanCancelling ? 'Stopping...' : 'Cancel'}</span>
                                      </button>
                                    )}
                                  </div>
                                )}
                              </div>

                              <div className="flex items-center gap-3">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingAlbum(alb);
                                    setAlbumTitle(alb.title);
                                    setAlbumPosterUrl(alb.coverImage);
                                    setAlbumDescription(alb.description || '');
                                    setAlbumDate(alb.date || '');
                                    setAlbumFaceSearchEnabled(Boolean(alb.faceSearchEnabled));
                                    setIsAlbumPhotographerExplicitlyRemoved(false);
                                    const masterAbout = getAlbumMasterAbout(alb);
                                    if (masterAbout && (masterAbout.mainPersonName || (masterAbout.teamMembers && masterAbout.teamMembers.length > 0) || masterAbout.description)) {
                                      setAlbumMainPersonName(masterAbout.mainPersonName || '');
                                      setAlbumMainPersonTitle(masterAbout.mainPersonTitle || '');
                                      setAlbumMainPersonPhoto(masterAbout.mainPersonPhoto || '');
                                      setAlbumAboutStory(masterAbout.description || '');
                                      const albTeam = masterAbout.teamMembers ? masterAbout.teamMembers.map(t => ({ ...t, role: t.role || '' })) : [];
                                      setAlbumTeamMembers(albTeam);
                                      setAlbumTeamEnabled(albTeam.length > 0);
                                      setIsAlbumLeadPersonOpen(Boolean(masterAbout.mainPersonName || masterAbout.mainPersonPhoto));
                                      setIsAlbumAboutExpanded(true);
                                    } else {
                                      setAlbumMainPersonName('');
                                      setAlbumMainPersonTitle('');
                                      setAlbumMainPersonPhoto('');
                                      setAlbumAboutStory('');
                                      setAlbumTeamMembers([]);
                                      setAlbumTeamEnabled(false);
                                      setIsAlbumLeadPersonOpen(false);
                                      setIsAlbumAboutExpanded(false);
                                    }
                                    if (alb.photographer) {
                                      setAlbumPhotographerName(alb.photographer.name || '');
                                      setAlbumPhotographerTitle(alb.photographer.title || '');
                                      setAlbumPhotographerPhoto(alb.photographer.photoUrl || '');
                                      setAlbumPhotographerBio(alb.photographer.bio || '');
                                      setAlbumPhotographerInstagram(alb.photographer.instagram || '');
                                      setAlbumPhotographerPhone(alb.photographer.phone || '');
                                      setIsAlbumPhotographerExpanded(true);
                                    } else {
                                      setAlbumPhotographerName('');
                                      setAlbumPhotographerTitle('');
                                      setAlbumPhotographerPhoto('');
                                      setAlbumPhotographerBio('');
                                      setAlbumPhotographerInstagram('');
                                      setAlbumPhotographerPhone('');
                                      setIsAlbumPhotographerExpanded(false);
                                    }
                                    window.scrollTo({ top: 300, behavior: 'smooth' });
                                  }}
                                  className="text-slate-600 hover:text-slate-900 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                  <span>Edit Album</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeleteTarget({ type: 'album', id: alb.id, title: alb.title })}
                                  className="text-rose-600 hover:text-rose-800 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                                  title="Delete this album container"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span>Delete Album</span>
                                </button>
                              </div>
                            </div>
                          </div>
                        </div>

                        {/* Events Inside This Album Section */}
                        <div className="pt-4 border-t border-slate-200/70 space-y-3">
                          <div className="flex items-center justify-between">
                            <h4 className="font-display font-bold text-xs uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                              <Calendar className="w-3.5 h-3.5 text-violet-600" />
                              <span>Events in this Album ({albumEvents.length})</span>
                            </h4>
                            <button
                              type="button"
                              onClick={() => openCreateAlbumEventModal(alb)}
                              className="text-xs font-bold text-violet-700 hover:text-violet-900 cursor-pointer flex items-center gap-1"
                            >
                              <Plus className="w-3 h-3" />
                              <span>Add Another Event</span>
                            </button>
                          </div>

                          {albumEvents.length === 0 ? (
                            <div className="p-5 rounded-2xl bg-white/40 border border-dashed border-violet-200 text-center space-y-2">
                              <p className="text-xs text-slate-500 font-medium">
                                No events have been added to this album yet.
                              </p>
                              <button
                                type="button"
                                onClick={() => openCreateAlbumEventModal(alb)}
                                className="px-3.5 py-1.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-2xs"
                              >
                                <Plus className="w-3.5 h-3.5" />
                                <span>Create First Event in &quot;{alb.title}&quot;</span>
                              </button>
                            </div>
                          ) : (
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                              {albumEvents.map(ev => {
                                const evPhotos = photos.filter(p => p.eventId === ev.id);
                                return (
                                  <div
                                    key={ev.id}
                                    className="p-3 rounded-2xl bg-white/70 border border-slate-200/80 space-y-2.5 flex flex-col justify-between shadow-2xs"
                                  >
                                    <div className="flex gap-2.5">
                                      <img
                                        src={ev.coverImage}
                                        alt={ev.title}
                                        className="w-14 h-14 rounded-xl object-cover shrink-0 border border-slate-100 shadow-2xs"
                                      />
                                      <div className="min-w-0 flex-1">
                                        <h5 className="font-bold text-xs text-slate-900 truncate">
                                          {ev.title}
                                        </h5>
                                        <p className="text-[10px] text-slate-500 flex items-center gap-1 mt-0.5 truncate">
                                          <Calendar className="w-3 h-3 text-sky-600 shrink-0" />
                                          <span>{ev.date}</span>
                                        </p>
                                        <p className="text-[10px] text-slate-400 font-mono mt-0.5">
                                          {Math.max(Number(ev.photoCount) || 0, evPhotos.length)} {Math.max(Number(ev.photoCount) || 0, evPhotos.length) === 1 ? 'photo' : 'photos'}
                                          {(alb.faceSearchEnabled || (ev.indexedFacesCount ?? 0) > 0) && (
                                            <span className="ml-1.5 text-indigo-600 font-semibold">
                                              · {ev.indexedFacesCount || 0} indexed
                                            </span>
                                          )}
                                        </p>
                                      </div>
                                    </div>

                                    <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                                      <div className="flex flex-wrap items-center gap-2">
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setUploadCategoryType('album');
                                            setUploadAlbumId(alb.id);
                                            setUploadEventId(ev.id);
                                            setPhotoUploadMethod('device');
                                            setActiveAdminTab('upload');
                                            window.scrollTo({ top: 200, behavior: 'smooth' });
                                            showNotificationToast(`Uploading photos for "${ev.title}" in album "${alb.title}"`, 'info');
                                          }}
                                          className="text-emerald-700 hover:text-emerald-900 font-bold inline-flex items-center gap-1 cursor-pointer"
                                        >
                                          <Upload className="w-3 h-3" />
                                          <span>Upload</span>
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setUploadCategoryType('album');
                                            setUploadAlbumId(alb.id);
                                            setUploadEventId(ev.id);
                                            setPhotoUploadMethod('r2_folder');
                                            setActiveAdminTab('upload');
                                            window.scrollTo({ top: 200, behavior: 'smooth' });
                                            showNotificationToast(`Import R2 folder for "${ev.title}"`, 'info');
                                          }}
                                          className="text-amber-700 hover:text-amber-900 font-bold inline-flex items-center gap-1 cursor-pointer"
                                        >
                                          <FolderPlus className="w-3 h-3" />
                                          <span>R2 Folder</span>
                                        </button>
                                        <button
                                          type="button"
                                          disabled={Boolean(scanningFaceTargetId)}
                                          onClick={() => handleScanFacesForEvents(ev.id, ev.title, [ev])}
                                          className="px-1.5 py-0.5 rounded-md bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-700 font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                          title="Scan & index faces for this event"
                                        >
                                          <ScanFace className="w-3 h-3" />
                                          <span>{scanningFaceTargetId === ev.id ? 'Indexing...' : 'Index Faces'}</span>
                                        </button>
                                        {scanningFaceTargetId === ev.id && (
                                          <button
                                            type="button"
                                            disabled={faceScanCancelling}
                                            onClick={handleCancelFaceScan}
                                            className="px-1.5 py-0.5 rounded-md bg-rose-600 hover:bg-rose-700 text-white font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                            title="Cancel face indexing"
                                          >
                                            <XCircle className="w-3 h-3" />
                                            <span>{faceScanCancelling ? 'Stopping...' : 'Cancel'}</span>
                                          </button>
                                        )}
                                      </div>

                                      <div className="flex items-center gap-2">
                                        <button
                                          type="button"
                                          onClick={() => openEditAlbumEventModal(alb, ev)}
                                          className="text-sky-700 hover:text-sky-900 font-semibold cursor-pointer"
                                        >
                                          Edit
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setDeleteTarget({
                                              type: 'album_event',
                                              id: ev.id,
                                              title: ev.title,
                                              extra: { albumId: alb.id, albumTitle: alb.title },
                                            })
                                          }
                                          className="text-rose-600 hover:text-rose-800 font-semibold cursor-pointer inline-flex items-center gap-1"
                                          title="Permanently delete only this event from album and database"
                                        >
                                          <Trash2 className="w-3 h-3" />
                                          <span>Delete Event</span>
                                        </button>
                                      </div>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* TAB 1: MANAGE EVENTS (CREATE, EDIT, DELETE)                  */}
      {/* ============================================================ */}
      {activeAdminTab === 'events' && (
        <div className="space-y-8">
          {/* Create or Edit Event Form */}
          <div className="liquid-glass-card rounded-3xl p-6 sm:p-8 space-y-6">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-xl font-display font-bold text-slate-900">
                  {editingEvent ? 'Edit Event Album' : 'Create New Event Album'}
                </h2>
                <p className="text-xs text-slate-500">
                  Each event album has its own dedicated card, gallery view, and bulk download.
                </p>
              </div>
              {editingEvent && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingEvent(null);
                    setEventTitle('');
                    setEventDate('');
                    setEventLocation('');
                    setEventDescription('');
                    setEventCoverUrl('');
                    setAboutMainPersonName('');
                    setAboutMainPersonPhoto('');
                    setAboutMainPersonTitle('');
                    setAboutDescription('');
                    setAboutTeamMembers([]);
                    setEventAboutEnabled(false);
                    setEventTeamEnabled(false);
                    setEventFaceSearchEnabled(false);
                    setEventErrorMsg('');
                  }}
                  className="text-xs text-rose-600 font-semibold hover:underline"
                >
                  Cancel Edit
                </button>
              )}
            </div>

            {eventSuccessMsg && (
              <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-2">
                <CheckCircle className="w-4 h-4 text-emerald-600" />
                <span>{eventSuccessMsg}</span>
              </div>
            )}

            {eventErrorMsg && (
              <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>{eventErrorMsg}</span>
              </div>
            )}

            <form noValidate onSubmit={handleSaveEvent} autoComplete="off" className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="font-semibold text-slate-700">
                    Event Title <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Royal Palace Wedding Ceremony"
                    value={eventTitle}
                    onChange={e => setEventTitle(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl liquid-glass-input text-slate-800 text-xs mt-1"
                  />
                </div>

                <div>
                  <label className="font-semibold text-slate-700">Date of Event</label>
                  <input
                    type="text"
                    placeholder="e.g. March 14, 2026"
                    value={eventDate}
                    onChange={e => setEventDate(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl liquid-glass-input text-slate-800 text-xs mt-1"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="font-semibold text-slate-700">Event Location / Venue</label>
                  <input
                    type="text"
                    placeholder="e.g. The Oberoi Udaivilas, Udaipur"
                    value={eventLocation}
                    onChange={e => setEventLocation(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl liquid-glass-input text-slate-800 text-xs mt-1"
                  />
                </div>

                <div>
                  <label className="font-semibold text-slate-700">Event Description</label>
                  <input
                    type="text"
                    placeholder="Describe celebration, aesthetic, theme..."
                    value={eventDescription}
                    onChange={e => setEventDescription(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl liquid-glass-input text-slate-800 text-xs mt-1"
                  />
                </div>
              </div>

              {/* Search by Face Toggle for Event */}
              <div className="p-3.5 rounded-2xl bg-sky-50/70 border border-sky-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <ScanFace className="w-4 h-4 text-sky-600 mt-0.5 shrink-0" />
                  <div>
                    <p className="text-xs font-bold text-slate-900">
                      Enable AI &quot;Search by Face&quot; on this Event
                    </p>
                    <p className="text-[11px] text-slate-600">
                      When ON, guests opening this event can upload/take a selfie to filter their photos with zero site load.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setEventFaceSearchEnabled(prev => !prev)}
                  className={`px-3.5 py-1.5 rounded-xl border text-xs font-bold cursor-pointer transition-colors shrink-0 ${
                    eventFaceSearchEnabled
                      ? 'bg-emerald-50 border-emerald-300 text-emerald-800 shadow-2xs'
                      : 'bg-white border-slate-200 text-slate-600'
                  }`}
                >
                  {eventFaceSearchEnabled ? 'ON (Enabled)' : 'OFF'}
                </button>
              </div>

              {/* Event Cover Photo - Dual Option: File Upload from Device OR Paste URL */}
              <div className="p-4 rounded-2xl bg-white/40 border border-white/80 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <label className="font-semibold text-slate-800 text-xs block">
                      Event Album Cover Photo
                    </label>
                    <p className="text-[11px] text-slate-500">
                      Upload directly from your device/computer or paste an image URL.
                    </p>
                  </div>
                  {eventCoverUrl && (
                    <button
                      type="button"
                      onClick={() => setEventCoverUrl('')}
                      className="text-[11px] text-rose-600 hover:text-rose-800 font-semibold cursor-pointer"
                    >
                      Remove cover
                    </button>
                  )}
                </div>

                <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
                  {/* Thumbnail Preview */}
                  <div className="w-24 h-20 rounded-xl overflow-hidden bg-slate-100 border border-slate-200 shrink-0 flex items-center justify-center relative group shadow-xs">
                    {eventCoverUrl ? (
                      <>
                        <img
                          src={eventCoverUrl}
                          alt="Cover Preview"
                          className="w-full h-full object-cover"
                        />
                        <button
                          type="button"
                          onClick={() => setEventCoverUrl('')}
                          className="absolute inset-0 bg-black/50 text-white opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity"
                          title="Remove cover photo"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </>
                    ) : (
                      <ImageIcon className="w-8 h-8 text-slate-300" />
                    )}
                  </div>

                  <div className="flex-1 w-full space-y-2">
                    {/* Device Upload Button */}
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="liquid-glass-button px-4 py-2 rounded-xl text-xs font-semibold text-slate-800 cursor-pointer inline-flex items-center gap-2 shadow-2xs hover:scale-[1.01] transition-transform">
                        <Upload className="w-3.5 h-3.5 text-sky-600" />
                        <span>{eventCoverUploading ? 'Uploading Cover Photo...' : 'Choose Cover Photo from Device'}</span>
                        <input
                          type="file"
                          accept="image/*"
                          disabled={eventCoverUploading}
                          onChange={handleEventCoverUpload}
                          className="hidden"
                        />
                      </label>
                    </div>

                    {eventCoverUploadError && (
                      <p className="text-[11px] text-rose-600 font-medium">{eventCoverUploadError}</p>
                    )}

                    {/* Or enter image URL */}
                    <div>
                      <span className="text-[11px] text-slate-500 font-medium">Or paste image web link (optional, only if not choosing from device):</span>
                      <input
                        type="text"
                        placeholder="Paste web link (optional)"
                        value={eventCoverUrl}
                        onChange={e => setEventCoverUrl(e.target.value)}
                        className="w-full px-3.5 py-2 rounded-xl liquid-glass-input text-slate-800 text-xs mt-1"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* ABOUT EVENT & TEAM CONFIGURATION SECTION (ON/OFF TOGGLE) */}
              <div className="p-5 rounded-2xl bg-white/50 border border-white/90 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="font-display font-bold text-sm text-slate-900">
                      About Event &amp; Production Team Page
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      {eventAboutEnabled
                        ? 'Configure lead photographer at the top, event description story, and up to 5 core team members.'
                        : 'Turn ON to add Event Story, Lead Photographer & Core Team Members for this event.'}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {eventAboutEnabled && events.filter(ev => ev.aboutEvent && (ev.aboutEvent.mainPersonName || (ev.aboutEvent.teamMembers && ev.aboutEvent.teamMembers.length > 0))).length > 0 && (
                      <div className="w-56">
                        <select
                          onChange={e => {
                            const targetEvId = e.target.value;
                            const sourceEv = events.find(ev => ev.id === targetEvId);
                            if (sourceEv && sourceEv.aboutEvent) {
                              setAboutMainPersonName(sourceEv.aboutEvent.mainPersonName || '');
                              setAboutMainPersonPhoto(sourceEv.aboutEvent.mainPersonPhoto || '');
                              setAboutMainPersonTitle(sourceEv.aboutEvent.mainPersonTitle || '');
                              setAboutDescription(sourceEv.aboutEvent.description || '');
                              const loadedTeam = sourceEv.aboutEvent.teamMembers ? sourceEv.aboutEvent.teamMembers.map(t => ({ ...t, role: t.role || '' })) : [];
                              setAboutTeamMembers(loadedTeam);
                              setEventTeamEnabled(loadedTeam.length > 0);
                              showNotificationToast(`Loaded About Event template from "${sourceEv.title}".`, 'success');
                            }
                          }}
                          defaultValue=""
                          className="w-full px-3 py-2 rounded-xl bg-white/90 border border-sky-200 text-slate-800 text-xs shadow-2xs"
                        >
                          <option value="" disabled>-- Load Saved About Template --</option>
                          {events
                            .filter(ev => ev.aboutEvent && (ev.aboutEvent.mainPersonName || (ev.aboutEvent.teamMembers && ev.aboutEvent.teamMembers.length > 0)))
                            .map(ev => (
                              <option key={ev.id} value={ev.id}>
                                {ev.title} ({ev.aboutEvent?.mainPersonName || 'Lead'})
                              </option>
                            ))}
                        </select>
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => setEventAboutEnabled(prev => !prev)}
                      className={`px-3.5 py-1.5 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
                        eventAboutEnabled
                          ? 'bg-emerald-50 border-emerald-300 text-emerald-800 shadow-2xs'
                          : 'bg-slate-100 border-slate-200 text-slate-600'
                      }`}
                    >
                      {eventAboutEnabled ? 'ON (Enabled)' : 'OFF'}
                    </button>
                  </div>
                </div>

                {eventAboutEnabled && (
                <div className="space-y-5 pt-3 border-t border-white/60">

                {/* 1. Event About / Production Story (Entered ONCE for entire event) */}
                <div className="space-y-1.5 p-3.5 rounded-2xl bg-white/80 border border-slate-200/80 shadow-2xs">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                      <Award className="w-3.5 h-3.5 text-sky-600" />
                      <span>1. Event Story / Production Description (Applied once for this event)</span>
                    </h4>
                    <span className="text-[10px] text-slate-500 font-medium">Entered once, not per person</span>
                  </div>
                  <textarea
                    rows={3}
                    placeholder="Write about the aesthetic, production notes, conceptual approach, or story for this event..."
                    value={aboutDescription}
                    onChange={e => setAboutDescription(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl liquid-glass-input text-slate-800 text-xs resize-none"
                  />
                </div>

                {/* 2. Lead Person & Team (Optional) */}
                <div className="space-y-3 pt-2 border-t border-slate-100">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                      <User className="w-3.5 h-3.5 text-sky-600" />
                      <span>2. Lead Person & Team (Optional)</span>
                    </h4>
                  </div>

                  {/* A) Lead / Main Person */}
                  {(!isEventLeadPersonOpen && !aboutMainPersonName && !aboutMainPersonPhoto) ? (
                    <button
                      type="button"
                      onClick={() => setIsEventLeadPersonOpen(true)}
                      className="w-full py-2.5 px-3 rounded-xl border border-dashed border-sky-300 bg-sky-50/50 hover:bg-sky-100/60 text-sky-800 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer transition-all shadow-2xs"
                    >
                      <Plus className="w-4 h-4 text-sky-600" />
                      <span>Add Lead / Main Person (e.g. Lead Photographer, Host, Groom/Bride)</span>
                    </button>
                  ) : (
                    <div className="p-3.5 rounded-2xl bg-white/90 border border-sky-200/80 shadow-2xs space-y-2.5">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1.5">
                          <Sparkles className="w-3.5 h-3.5 text-sky-600" />
                          <span className="text-xs font-bold text-slate-800">Lead / Main Person</span>
                          <span className="text-[10px] text-slate-400">(Top of About Event)</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setAboutMainPersonName('');
                            setAboutMainPersonPhoto('');
                            setAboutMainPersonTitle('');
                            setIsEventLeadPersonOpen(false);
                          }}
                          className="text-[11px] font-semibold text-rose-600 hover:text-rose-700 flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Remove Lead Person</span>
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <label className="text-[11px] font-semibold text-slate-700">Lead Name</label>
                          <input
                            type="text"
                            placeholder="e.g. Inderjeet Rao"
                            value={aboutMainPersonName}
                            onChange={e => setAboutMainPersonName(e.target.value)}
                            className="w-full px-3 py-1.5 rounded-lg liquid-glass-input text-slate-800 text-xs mt-0.5"
                          />
                        </div>
                        <div>
                          <label className="text-[11px] font-semibold text-slate-700">Lead Title / Role</label>
                          <input
                            type="text"
                            placeholder="e.g. Principal Architectural Photographer"
                            value={aboutMainPersonTitle}
                            onChange={e => setAboutMainPersonTitle(e.target.value)}
                            className="w-full px-3 py-1.5 rounded-lg liquid-glass-input text-slate-800 text-xs mt-0.5"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="text-[11px] font-semibold text-slate-700">Lead Portrait Photo URL / Upload</label>
                        <div className="flex items-center gap-1.5 mt-0.5">
                          <input
                            type="text"
                            placeholder="https://..."
                            value={aboutMainPersonPhoto}
                            onChange={e => setAboutMainPersonPhoto(e.target.value)}
                            className="flex-1 px-3 py-1.5 rounded-lg liquid-glass-input text-slate-800 text-xs"
                          />
                          <label className="px-2.5 py-1.5 rounded-lg bg-white/95 hover:bg-white text-slate-800 border border-slate-200 text-xs font-semibold cursor-pointer shrink-0 shadow-2xs">
                            <span>{aboutMainPersonUploading ? '...' : 'Upload'}</span>
                            <input
                              type="file"
                              accept="image/*"
                              disabled={aboutMainPersonUploading}
                              onChange={handleMainPersonPhotoUpload}
                              className="hidden"
                            />
                          </label>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* B) Team Members (Max 5) */}
                  <div className="space-y-2 pt-1 border-t border-slate-100">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                          <Users className="w-3.5 h-3.5 text-sky-600" />
                          <span>Core Team Members ({aboutTeamMembers.length}/5)</span>
                        </h4>
                        <button
                          type="button"
                          onClick={() => setEventTeamEnabled(prev => !prev)}
                          className={`px-2.5 py-0.5 rounded-lg border text-[11px] font-bold cursor-pointer transition-colors ${
                            eventTeamEnabled
                              ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
                              : 'bg-slate-100 border-slate-200 text-slate-500'
                          }`}
                        >
                          {eventTeamEnabled ? 'ON' : 'OFF'}
                        </button>
                      </div>
                      {eventTeamEnabled && aboutTeamMembers.length < 5 && (
                        <button
                          type="button"
                          onClick={() => setAboutTeamMembers([...aboutTeamMembers, { id: `team-${Date.now()}`, name: '', role: '', photoUrl: '' }])}
                          className="px-2.5 py-1 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-[11px] font-semibold shadow-xs flex items-center gap-1 cursor-pointer transition-colors"
                        >
                          <Plus className="w-3 h-3" />
                          <span>Add Team Member ({aboutTeamMembers.length}/5)</span>
                        </button>
                      )}
                    </div>

                    {eventTeamEnabled && (
                    aboutTeamMembers.length === 0 ? (
                      <div className="p-3.5 rounded-xl border border-dashed border-slate-200 bg-slate-50/50 text-center">
                        <p className="text-xs text-slate-400 mb-2">No team members added for this event yet (optional, max 5).</p>
                        <button
                          type="button"
                          onClick={() =>
                            setAboutTeamMembers([
                              { id: `team-${Date.now()}`, name: '', role: '', photoUrl: '' },
                            ])
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-100 hover:bg-sky-200 text-sky-800 text-xs font-semibold cursor-pointer transition-colors shadow-2xs"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>+ Add Team Member</span>
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {aboutTeamMembers.map((member, idx) => (
                          <div key={member.id || idx} className="p-3 rounded-xl bg-white/70 border border-white/90 flex flex-col sm:flex-row items-center gap-2.5 shadow-2xs">
                            <div className="w-10 h-10 rounded-full overflow-hidden shrink-0 bg-slate-200 border border-white shadow-xs">
                              {member.photoUrl ? (
                                <img src={member.photoUrl} alt="Team" className="w-full h-full object-cover" />
                              ) : (
                                <Users className="w-4 h-4 text-slate-400 m-auto mt-3" />
                              )}
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 flex-1 w-full">
                              <input
                                type="text"
                                placeholder="Name"
                                value={member.name}
                                onChange={e => {
                                  const updated = [...aboutTeamMembers];
                                  updated[idx].name = e.target.value;
                                  setAboutTeamMembers(updated);
                                }}
                                className="px-2.5 py-1.5 rounded-lg liquid-glass-input text-xs text-slate-800"
                              />
                              <input
                                type="text"
                                placeholder="Role / Title (e.g. Lighting Lead)"
                                value={member.role}
                                onChange={e => {
                                  const updated = [...aboutTeamMembers];
                                  updated[idx].role = e.target.value;
                                  setAboutTeamMembers(updated);
                                }}
                                className="px-2.5 py-1.5 rounded-lg liquid-glass-input text-xs text-slate-800"
                              />
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="text"
                                  placeholder="Photo URL"
                                  value={member.photoUrl}
                                  onChange={e => {
                                    const updated = [...aboutTeamMembers];
                                    updated[idx].photoUrl = e.target.value;
                                    setAboutTeamMembers(updated);
                                  }}
                                  className="flex-1 px-2.5 py-1.5 rounded-lg liquid-glass-input text-xs text-slate-800"
                                />
                                <label className="px-2 py-1.5 rounded-lg bg-white/95 hover:bg-white text-slate-700 border border-slate-200 text-[11px] font-semibold cursor-pointer shrink-0">
                                  <span>{teamMemberUploadingIndex === idx ? '...' : 'Upload'}</span>
                                  <input
                                    type="file"
                                    accept="image/*"
                                    disabled={teamMemberUploadingIndex === idx}
                                    onChange={e => handleTeamMemberPhotoUpload(idx, e)}
                                    className="hidden"
                                  />
                                </label>
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={() => {
                                const updated = aboutTeamMembers.filter((_, i) => i !== idx);
                                setAboutTeamMembers(updated);
                              }}
                              className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 cursor-pointer shrink-0"
                              title="Remove team member"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )
                    )}
                  </div>
                </div>
                </div>
                )}
              </div>

              <div className="flex items-center gap-3 pt-2">
                <button
                  type="submit"
                  disabled={eventCoverUploading || eventSaving}
                  className="py-3 px-6 rounded-xl liquid-glass-button text-xs font-semibold text-slate-900 shadow-md flex items-center gap-2 disabled:opacity-50 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>
                    {eventCoverUploading
                      ? 'Uploading Cover Photo...'
                      : eventSaving
                        ? 'Saving Event...'
                        : editingEvent
                          ? 'Update Event Album'
                          : 'Create Event Album'}
                  </span>
                </button>
                {(editingEvent || eventTitle || eventCoverUrl) && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingEvent(null);
                      setEventTitle('');
                      setEventDate('');
                      setEventLocation('');
                      setEventDescription('');
                      setEventCoverUrl('');
                      setEventCoverUploadError('');
                      setAboutMainPersonName('');
                      setAboutMainPersonPhoto('');
                      setAboutMainPersonTitle('');
                      setAboutDescription('');
                      setAboutTeamMembers([]);
                      setEventAboutEnabled(false);
                      setEventTeamEnabled(false);
                      setIsAboutSectionExpanded(false);
                      setIsEventLeadPersonOpen(false);
                      setEventAlbumId('');
                      setEventShowOnMainSite(true);
                      setEventFaceSearchEnabled(false);
                      setEventErrorMsg('');
                      showNotificationToast('Event cancelled. No data or photos saved.', 'info');
                    }}
                    className="py-3 px-4 rounded-xl border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-100 cursor-pointer"
                  >
                    Cancel / Clear
                  </button>
                )}
              </div>
            </form>
          </div>

          {/* Existing Events List with Cloudflare D1 Cache Sync indicator */}
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <h3 className="font-display font-bold text-lg text-slate-900">
                  Configured Events ({events.length})
                </h3>
                <span className="px-2.5 py-1 rounded-full bg-emerald-100/80 border border-emerald-300 text-emerald-800 text-[11px] font-semibold flex items-center gap-1.5 shadow-2xs">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  Cloudflare D1 Active
                </span>
              </div>

              <button
                type="button"
                onClick={async () => {
                  invalidateAdminCache('all');
                  onEventsChange();
                  onPhotosChange();
                  showNotificationToast('Refreshed events & photos from Cloudflare D1!', 'success');
                }}
                className="px-3 py-1.5 rounded-xl liquid-glass-button text-[11px] font-medium text-slate-700 hover:text-slate-900 flex items-center gap-1.5 shadow-2xs cursor-pointer"
                title="Clear local cache and refresh from Cloudflare D1"
              >
                <RefreshCw className="w-3.5 h-3.5 text-sky-600" />
                <span>Refresh from D1</span>
              </button>
            </div>

            {events.length > 0 && (
              <div className="relative max-w-sm">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                <input
                  type="text"
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  data-form-type="other"
                  data-lpignore="true"
                  placeholder="Search events by title or location..."
                  value={adminEventSearch}
                  onChange={e => setAdminEventSearch(e.target.value)}
                  className="w-full pl-9 pr-8 py-2 rounded-xl text-xs liquid-glass-input text-slate-800 placeholder:text-slate-400 bg-white/80 focus:bg-white border border-white shadow-2xs"
                />
                {adminEventSearch && (
                  <button
                    type="button"
                    onClick={() => setAdminEventSearch('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                    title="Clear filter"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}

            {events.length === 0 ? (
              <div className="p-8 sm:p-10 rounded-3xl liquid-glass-card text-center space-y-3 border border-white/90 shadow-md">
                <div className="w-12 h-12 rounded-2xl bg-sky-50 border border-sky-200 text-sky-600 flex items-center justify-center mx-auto">
                  <Calendar className="w-6 h-6" />
                </div>
                <h4 className="font-display font-bold text-base text-slate-900">
                  No Events in Cloudflare D1 Database
                </h4>
                <p className="text-xs text-slate-600 max-w-md mx-auto leading-relaxed">
                  All dummy events have been permanently removed. Your site is fully connected and ready for your real data! Use the form above to create your first event album.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {sortEventsNewestFirst(events)
                  .filter(ev => {
                    if (!adminEventSearch.trim()) return true;
                    const q = adminEventSearch.toLowerCase().trim();
                    return (
                      ev.title.toLowerCase().includes(q) ||
                      (ev.location && ev.location.toLowerCase().includes(q)) ||
                      ev.date.toLowerCase().includes(q)
                    );
                  })
                  .map(ev => {
                  const count = photos.filter(p => p.eventId === ev.id).length;

                  return (
                    <div
                      key={ev.id}
                      className="liquid-glass-card rounded-2xl p-4 flex flex-col justify-between space-y-3"
                    >
                      <div className="flex gap-3">
                        <img
                          src={ev.coverImage}
                          alt={ev.title}
                          className="w-16 h-16 rounded-xl object-cover shrink-0 shadow-xs"
                        />
                        <div className="min-w-0 flex-1">
                          <h4 className="font-semibold text-xs text-slate-900 truncate">
                            {ev.title}
                          </h4>
                          <p className="text-[11px] text-slate-500 truncate flex items-center gap-1 mt-0.5">
                            <Calendar className="w-3 h-3 text-sky-600" />
                            <span>{ev.date}</span>
                          </p>
                          <p className="text-[11px] text-slate-400 font-mono mt-0.5">
                            {count} {count === 1 ? 'photo' : 'photos'}
                            {(ev.faceSearchEnabled || (ev.indexedFacesCount ?? 0) > 0) && (
                              <span className="ml-1.5 text-indigo-600 font-semibold">
                                · {ev.indexedFacesCount || 0} indexed
                              </span>
                            )}
                          </p>
                          {ev.albumId && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-violet-100 text-violet-800 text-[10px] font-semibold mt-1">
                              <BookOpen className="w-2.5 h-2.5" />
                              <span>Album: {albums.find(a => a.id === ev.albumId)?.title || 'Linked'}</span>
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="pt-2 border-t border-white/70 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            onClick={() => {
                              setUploadCategoryType('standard');
                              setUploadEventId(ev.id);
                              setPhotoUploadMethod('device');
                              setActiveAdminTab('upload');
                              window.scrollTo({ top: 200, behavior: 'smooth' });
                            }}
                            className="text-emerald-700 hover:text-emerald-900 font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Upload className="w-3.5 h-3.5" />
                            <span>Upload</span>
                          </button>
                          <button
                            onClick={() => {
                              setUploadCategoryType('standard');
                              setUploadEventId(ev.id);
                              setPhotoUploadMethod('r2_folder');
                              setActiveAdminTab('upload');
                              window.scrollTo({ top: 200, behavior: 'smooth' });
                            }}
                            className="text-amber-700 hover:text-amber-900 font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <FolderPlus className="w-3.5 h-3.5" />
                            <span>R2 Folder</span>
                          </button>
                          {!ev.albumId && (
                            <button
                              type="button"
                              onClick={() => handleToggleEventFaceSearch(ev)}
                              className={`px-2 py-0.5 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                                ev.faceSearchEnabled
                                  ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
                                  : 'bg-slate-100 border-slate-200 text-slate-600'
                              }`}
                              title="Toggle Search by Face ON/OFF"
                            >
                              <ScanFace className="w-3 h-3" />
                              <span>Face: {ev.faceSearchEnabled ? 'ON' : 'OFF'}</span>
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={Boolean(scanningFaceTargetId)}
                            onClick={() => handleScanFacesForEvents(ev.id, ev.title, [ev])}
                            className="px-2 py-0.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-700 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                            title="Scan & index faces in this event's photos"
                          >
                            <ScanFace className="w-3 h-3" />
                            <span>{scanningFaceTargetId === ev.id ? (faceScanProgressText || 'Indexing...') : 'Index Faces'}</span>
                          </button>
                          {scanningFaceTargetId === ev.id && (
                            <button
                              type="button"
                              disabled={faceScanCancelling}
                              onClick={handleCancelFaceScan}
                              className="px-2 py-0.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                              title="Cancel face indexing"
                            >
                              <XCircle className="w-3 h-3" />
                              <span>{faceScanCancelling ? 'Stopping...' : 'Cancel'}</span>
                            </button>
                          )}
                        </div>

                        <div className="flex items-center gap-3">
                          <button
                            onClick={() => {
                              setEditingEvent(ev);
                              setEventTitle(ev.title);
                              setEventDate(ev.date);
                              setEventLocation(ev.location || '');
                              setEventDescription(ev.description);
                              setEventCoverUrl(ev.coverImage);
                              setAboutMainPersonName(ev.aboutEvent?.mainPersonName || '');
                              setAboutMainPersonPhoto(ev.aboutEvent?.mainPersonPhoto || '');
                              setAboutMainPersonTitle(ev.aboutEvent?.mainPersonTitle || '');
                              setAboutDescription(ev.aboutEvent?.description || '');
                              const evTeam = ev.aboutEvent?.teamMembers ? ev.aboutEvent.teamMembers.map(t => ({ ...t, role: t.role || '' })) : [];
                              setAboutTeamMembers(evTeam);
                              const hasAbout = Boolean(ev.aboutEvent?.mainPersonName || ev.aboutEvent?.mainPersonPhoto || ev.aboutEvent?.description || evTeam.length > 0);
                              setEventAboutEnabled(hasAbout);
                              setEventTeamEnabled(evTeam.length > 0);
                              setIsEventLeadPersonOpen(Boolean(ev.aboutEvent?.mainPersonName || ev.aboutEvent?.mainPersonPhoto));
                              setEventAlbumId(ev.albumId || '');
                              setEventShowOnMainSite(ev.showOnMainSite ?? true);
                              setEventFaceSearchEnabled(Boolean(ev.faceSearchEnabled));
                              setEventErrorMsg('');
                              window.scrollTo({ top: 200, behavior: 'smooth' });
                            }}
                            className="text-sky-700 hover:text-sky-900 font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>Edit</span>
                          </button>

                          <button
                            onClick={() => handleDeleteEvent(ev.id, ev.title)}
                            className="text-rose-600 hover:text-rose-800 font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Delete</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* TAB 2: UPLOAD PHOTO TO AN EVENT                             */}
      {/* ============================================================ */}
      {activeAdminTab === 'upload' && renderPhotoUploadContent(false)}

      {/* ============================================================ */}
      {/* TAB 3: ALL PHOTOS — COUNTS ONLY SUMMARY (ZERO IMAGE READS)   */}
      {/* ============================================================ */}
      {activeAdminTab === 'photos' && (() => {
        const getEventPhotoCount = (ev: EventItem) => {
          const loadedCount = photos.filter(p => p.eventId === ev.id).length;
          return loadedCount > 0 ? loadedCount : (Number(ev.photoCount) || 0);
        };
        const unassignedCount = photos.filter(p => !p.eventId).length;
        const totalPhotosCount = photos.length > 0
          ? photos.length
          : events.reduce((sum, ev) => sum + (Number(ev.photoCount) || 0), 0);

        const filteredEventsForCount = sortEventsNewestFirst(events).filter(ev => {
          if (adminPhotoEventFilter !== 'all' && adminPhotoEventFilter !== 'unassigned' && ev.id !== adminPhotoEventFilter) {
            return false;
          }
          if (!adminPhotoSearch.trim()) return true;
          const q = adminPhotoSearch.toLowerCase().trim();
          return (
            (ev.title && ev.title.toLowerCase().includes(q)) ||
            (ev.location && ev.location.toLowerCase().includes(q)) ||
            (ev.date && ev.date.toLowerCase().includes(q))
          );
        });

        return (
          <div className="space-y-6">
            {/* Top Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-xl font-display font-bold text-slate-900 flex items-center gap-2">
                  <ImageIcon className="w-5 h-5 text-sky-600" />
                  <span>All Photos Count ({totalPhotosCount})</span>
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Sirf photo count dikhaya ja raha hai taaki Cloudflare R2 aur D1 read load bilkul zero rahe.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                {events.length > 0 && (
                  <div className="relative w-48 sm:w-60">
                    <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                    <input
                      type="text"
                      autoComplete="off"
                      placeholder="Filter events by name..."
                      value={adminPhotoSearch}
                      onChange={e => setAdminPhotoSearch(e.target.value)}
                      className="w-full pl-8 pr-7 py-2 rounded-xl text-xs liquid-glass-input text-slate-800 placeholder:text-slate-400"
                    />
                    {adminPhotoSearch && (
                      <button
                        type="button"
                        onClick={() => setAdminPhotoSearch('')}
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                        title="Clear filter"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => setActiveAdminTab('upload')}
                  className="px-3.5 py-2 rounded-xl text-xs font-bold bg-sky-500 hover:bg-sky-600 text-white shadow-xs flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Upload Photos</span>
                </button>
              </div>
            </div>

            {/* Summary KPI Cards (Counts Only — No Photo Previews) */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="liquid-glass-card rounded-2xl p-5 flex items-center justify-between">
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block">
                    Total Photos
                  </span>
                  <span className="text-3xl font-display font-black text-slate-900 mt-1 block">
                    {totalPhotosCount.toLocaleString()}
                  </span>
                </div>
                <div className="w-12 h-12 rounded-2xl liquid-glass-button flex items-center justify-center text-sky-600">
                  <ImageIcon className="w-6 h-6" />
                </div>
              </div>

              <div className="liquid-glass-card rounded-2xl p-5 flex items-center justify-between">
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block">
                    Total Events
                  </span>
                  <span className="text-3xl font-display font-black text-slate-900 mt-1 block">
                    {events.length.toLocaleString()}
                  </span>
                </div>
                <div className="w-12 h-12 rounded-2xl liquid-glass-button flex items-center justify-center text-indigo-600">
                  <Calendar className="w-6 h-6" />
                </div>
              </div>

              <div className="liquid-glass-card rounded-2xl p-5 flex items-center justify-between">
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block">
                    Unassigned Photos
                  </span>
                  <span className="text-3xl font-display font-black text-slate-900 mt-1 block">
                    {unassignedCount.toLocaleString()}
                  </span>
                </div>
                <div className="w-12 h-12 rounded-2xl liquid-glass-button flex items-center justify-center text-emerald-600">
                  <Sparkles className="w-6 h-6" />
                </div>
              </div>
            </div>

            {/* Event-Wise Count Breakdown (Zero Thumbnails Rendered) */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-display font-bold text-slate-800">
                  Event-wise Photo Counts ({filteredEventsForCount.length})
                </h3>
                <span className="text-[11px] text-slate-500 font-medium">
                  No images loaded · Ultra-low D1 &amp; R2 usage
                </span>
              </div>

              {filteredEventsForCount.length === 0 ? (
                <div className="liquid-glass-card rounded-2xl p-8 text-center space-y-2">
                  <p className="text-sm font-bold text-slate-800">No matching events found</p>
                  <p className="text-xs text-slate-500">Create an event or upload photos to see counts here.</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {filteredEventsForCount.map(ev => {
                    const count = getEventPhotoCount(ev);
                    return (
                      <div
                        key={ev.id}
                        className="liquid-glass-card rounded-2xl p-4 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0 flex-1">
                          <h4 className="text-sm font-bold text-slate-900 truncate">{ev.title}</h4>
                          <p className="text-[11px] text-slate-500 truncate mt-0.5">
                            {[ev.date, ev.location].filter(Boolean).join(' · ') || 'Event Album'}
                          </p>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span className="px-3 py-1.5 rounded-xl liquid-glass-input text-xs font-extrabold text-sky-700 font-mono">
                            {count} {count === 1 ? 'photo' : 'photos'}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setUploadEventId(ev.id);
                              setActiveAdminTab('upload');
                            }}
                            className="p-2 rounded-xl liquid-glass-button text-slate-700 hover:text-sky-600 cursor-pointer"
                            title="Upload more photos to this event"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* REASSIGN EVENT / EDIT PHOTO MODAL */}
      {editingPhoto && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/30 backdrop-blur-md">
          <div className="liquid-glass-card rounded-3xl p-6 sm:p-8 max-w-lg w-full space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-lg text-slate-900">
                Edit Photo & Assignment
              </h3>
              <button
                type="button"
                onClick={() => setEditingPhoto(null)}
                className="p-1 rounded-full text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Current photo preview with replace option */}
            <div className="p-3.5 rounded-2xl bg-white/60 border border-white space-y-3">
              <div className="flex items-center gap-3">
                <img
                  src={editingPhoto.url}
                  alt={editingPhoto.title}
                  className="w-16 h-16 rounded-xl object-cover object-top shrink-0 shadow-xs border border-white"
                />
                <div className="text-xs text-slate-600 flex-1 min-w-0">
                  <span className="font-semibold text-slate-800 block truncate">{editingPhoto.title}</span>
                  <span className="text-[11px] text-slate-400 block">Added: {editingPhoto.dateAdded}</span>
                  <label className="mt-1.5 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-sky-50 text-sky-700 hover:bg-sky-100 cursor-pointer font-semibold text-[11px] transition-colors border border-sky-200">
                    <Upload className="w-3 h-3" />
                    <span>{replacePhotoUploading ? 'Uploading New Photo...' : 'Replace Photo from Device'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      disabled={replacePhotoUploading}
                      onChange={handleReplacePhotoUpload}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>
              {replacePhotoError && (
                <p className="text-[11px] text-rose-600">{replacePhotoError}</p>
              )}
            </div>

            <form noValidate onSubmit={handleUpdatePhoto} autoComplete="off" className="space-y-4 text-xs">
              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  Photo Title / Caption
                </label>
                <input
                  type="text"
                  value={editingPhoto.title}
                  onChange={e => setEditingPhoto({ ...editingPhoto, title: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl liquid-glass-input text-slate-800 text-xs bg-white/80"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  Photo Image URL
                </label>
                <input
                  type="text"
                  value={editingPhoto.url}
                  onChange={e => setEditingPhoto({ ...editingPhoto, url: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl liquid-glass-input text-slate-800 text-xs bg-white/80"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">
                    Assign to Event Album
                  </label>
                  <select
                    value={editingPhoto.eventId}
                    onChange={e => setEditingPhoto({ ...editingPhoto, eventId: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl liquid-glass-input text-slate-800 text-xs bg-white/80"
                  >
                    {events.map(ev => (
                      <option key={ev.id} value={ev.id}>
                        {ev.title} ({ev.date})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">
                    Display Aspect Ratio
                  </label>
                  <select
                    value={editingPhoto.aspectRatio || 'wide'}
                    onChange={e => setEditingPhoto({ ...editingPhoto, aspectRatio: e.target.value as any })}
                    className="w-full px-3.5 py-2.5 rounded-xl liquid-glass-input text-slate-800 text-xs bg-white/80"
                  >
                    <option value="wide">Landscape / Wide</option>
                    <option value="tall">Portrait / Vertical</option>
                    <option value="square">Square</option>
                  </select>
                </div>
              </div>

              <div className="pt-2 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setDeleteTarget({ type: 'photo', id: editingPhoto.id, title: editingPhoto.title || 'Untitled Photo', extra: editingPhoto })}
                  className="px-3.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete Photo</span>
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingPhoto(null)}
                    className="px-4 py-2 rounded-xl bg-white/70 text-slate-700 border border-white font-medium cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-xl liquid-glass-button text-slate-900 font-semibold shadow-sm cursor-pointer"
                  >
                    Save Photo Changes
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* TAB: TEAM USERS MANAGEMENT (UPLOADER ACCOUNTS & PASSWORDS)   */}
      {/* ============================================================ */}
      {activeAdminTab === 'users' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="space-y-1">
              <h2 className="text-xl font-display font-bold text-slate-900 flex items-center gap-2">
                <Users className="w-5 h-5 text-violet-600" />
                <span>Team Uploader Accounts ({users.length})</span>
              </h2>
              <p className="text-xs text-slate-500 max-w-xl">
                Create user accounts and set their passwords. Team members with uploader access can only select an event and upload photos. They have no permission to modify settings or delete content.
              </p>
            </div>

            <div className="flex items-center gap-2 self-start sm:self-auto">
              <button
                type="button"
                id="admin-add-user-btn"
                onClick={handleOpenAddUser}
                className="px-4 py-2.5 rounded-xl liquid-glass-button text-xs font-bold text-slate-900 shadow-sm flex items-center gap-1.5 cursor-pointer hover:scale-[1.02] transition-all"
              >
                <UserPlus className="w-4 h-4 text-violet-600" />
                <span>Add New Uploader User</span>
              </button>
            </div>
          </div>

          {/* Quick Info Box */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="p-4 rounded-2xl liquid-glass-card flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-violet-100 text-violet-700 flex items-center justify-center shrink-0">
                <Users className="w-5 h-5" />
              </div>
              <div>
                <p className="text-[11px] text-slate-500 font-medium">Total Uploader Accounts</p>
                <p className="text-base font-bold text-slate-900">{users.length}</p>
              </div>
            </div>

            <div className="p-4 rounded-2xl liquid-glass-card flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                <UserCheck className="w-5 h-5" />
              </div>
              <div>
                <p className="text-[11px] text-slate-500 font-medium">Active Accounts</p>
                <p className="text-base font-bold text-slate-900">{users.filter(u => u.isActive).length}</p>
              </div>
            </div>

            <div className="p-4 rounded-2xl liquid-glass-card flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-sky-100 text-sky-700 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <p className="text-[11px] text-slate-500 font-medium">Access Restriction</p>
                <p className="text-xs font-bold text-slate-900">Event Select & Upload Only</p>
              </div>
            </div>
          </div>

          {/* Users List */}
          {usersLoading ? (
            <div className="p-10 rounded-3xl liquid-glass-card text-center space-y-3">
              <div className="w-8 h-8 border-2 border-violet-600 border-t-transparent rounded-full animate-spin mx-auto" />
              <p className="text-xs text-slate-500">Loading uploader accounts...</p>
            </div>
          ) : users.length === 0 ? (
            <div className="p-10 rounded-3xl liquid-glass-card text-center space-y-4 border border-white">
              <div className="w-14 h-14 rounded-2xl bg-violet-50 border border-violet-200 text-violet-600 flex items-center justify-center mx-auto shadow-xs">
                <UserPlus className="w-7 h-7" />
              </div>
              <div className="space-y-1">
                <h3 className="font-display font-bold text-base text-slate-900">
                  No Team Uploaders Added Yet
                </h3>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  Click the button below to add your first team user. You can set their username and password so they can log in and upload event photos directly.
                </p>
              </div>
              <button
                type="button"
                onClick={handleOpenAddUser}
                className="px-5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white font-semibold text-xs shadow-md transition-colors inline-flex items-center gap-2 cursor-pointer"
              >
                <UserPlus className="w-4 h-4" />
                <span>Create First Uploader Account</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {users.map(u => {
                const isPassRevealed = !!revealedPasswords[u.id];

                return (
                  <div
                    key={u.id}
                    className="liquid-glass-card rounded-2xl p-4 flex flex-col justify-between space-y-4 border border-white/90 shadow-xs hover:shadow-md transition-shadow"
                  >
                    <div className="space-y-3">
                      {/* User Header */}
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-3">
                          <div className="w-11 h-11 rounded-xl bg-gradient-to-tr from-violet-600 to-indigo-600 text-white flex items-center justify-center font-bold text-base shadow-xs shrink-0">
                            {u.displayName.charAt(0).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <h4 className="font-bold text-sm text-slate-900 truncate">
                              {u.displayName}
                            </h4>
                            <p className="text-xs text-violet-700 font-mono font-medium truncate">
                              @{u.username}
                            </p>
                          </div>
                        </div>

                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase shrink-0 ${
                            u.isActive
                              ? 'bg-emerald-100 border border-emerald-300 text-emerald-800'
                              : 'bg-slate-200 border border-slate-300 text-slate-600'
                          }`}
                        >
                          {u.isActive ? 'Active' : 'Suspended'}
                        </span>
                      </div>

                      {/* Password Display Box with Reveal Toggle */}
                      <div className="p-2.5 rounded-xl bg-slate-50/90 border border-slate-200/80 space-y-1">
                        <div className="flex items-center justify-between text-[11px] text-slate-500 font-medium">
                          <span>Configured Password</span>
                          <button
                            type="button"
                            onClick={() =>
                              setRevealedPasswords(prev => ({ ...prev, [u.id]: !prev[u.id] }))
                            }
                            className="text-violet-700 hover:text-violet-900 flex items-center gap-1 font-semibold cursor-pointer"
                          >
                            {isPassRevealed ? (
                              <>
                                <EyeOff className="w-3 h-3" />
                                <span>Hide</span>
                              </>
                            ) : (
                              <>
                                <Eye className="w-3 h-3" />
                                <span>Reveal</span>
                              </>
                            )}
                          </button>
                        </div>
                        <div className="font-mono text-xs text-slate-900 tracking-wider">
                          {isPassRevealed ? u.password : '••••••••••••'}
                        </div>
                      </div>

                      {/* Role & Notes */}
                      <div className="text-[11px] text-slate-500 space-y-0.5">
                        <p className="flex items-center gap-1 text-slate-700 font-medium">
                          <ShieldCheck className="w-3.5 h-3.5 text-sky-600" />
                          <span>Role: Restricted Uploader</span>
                        </p>
                        {u.notes && (
                          <p className="text-slate-500 italic truncate">
                            Note: {u.notes}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Action Buttons */}
                    <div className="pt-2 border-t border-white/70 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => handleToggleUserStatus(u)}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer ${
                          u.isActive
                            ? 'text-slate-600 hover:text-slate-900 bg-white/70'
                            : 'text-emerald-700 hover:text-emerald-900 bg-emerald-50'
                        }`}
                        title={u.isActive ? 'Suspend account' : 'Reactivate account'}
                      >
                        {u.isActive ? <UserX className="w-3.5 h-3.5" /> : <UserCheck className="w-3.5 h-3.5" />}
                        <span>{u.isActive ? 'Suspend' : 'Activate'}</span>
                      </button>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleEditUser(u)}
                          className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-sky-700 hover:text-sky-900 bg-sky-50/80 hover:bg-sky-100 flex items-center gap-1 transition-colors cursor-pointer"
                          title="Edit user details and password"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>Edit / Password</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleDeleteUser(u.id, u.displayName)}
                          className="p-1.5 rounded-lg text-rose-600 hover:text-rose-800 hover:bg-rose-50 transition-colors cursor-pointer"
                          title="Delete uploader account"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* ADD / EDIT USER MODAL */}
          {isAddUserModalOpen && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm animate-fade-in">
              <div className="liquid-glass-card rounded-3xl p-6 sm:p-8 max-w-md w-full space-y-5 shadow-2xl border border-white">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-violet-100 text-violet-700 flex items-center justify-center">
                      <UserPlus className="w-5 h-5" />
                    </div>
                    <h3 className="font-display font-bold text-lg text-slate-900">
                      {editingUserId ? 'Edit User & Password' : 'Add New Uploader User'}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsAddUserModalOpen(false)}
                    className="p-1 rounded-full text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                {userFeedbackMsg && (
                  <div
                    className={`p-3 rounded-2xl text-xs flex items-center gap-2 ${
                      userFeedbackMsg.type === 'success'
                        ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                        : 'bg-rose-50 border border-rose-200 text-rose-800'
                    }`}
                  >
                    {userFeedbackMsg.type === 'success' ? (
                      <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
                    ) : (
                      <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                    )}
                    <span>{userFeedbackMsg.text}</span>
                  </div>
                )}

                <form noValidate onSubmit={handleSaveUser} autoComplete="off" className="space-y-4">
                  {/* Username (Login ID) */}
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-700 block">
                      Username (Login ID) <span className="text-rose-500">*</span>
                    </label>
                    <input
                      name="new_user_login_private"
                      type="text"
                      required
                      autoComplete="off"
                      autoCorrect="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      data-form-type="other"
                      data-lpignore="true"
                      placeholder="e.g. rohit or photographer1"
                      value={userFormUsername}
                      onChange={e => setUserFormUsername(e.target.value.toLowerCase().replace(/\s+/g, ''))}
                      className="w-full px-3.5 py-2.5 rounded-xl liquid-glass-input text-slate-900 text-xs font-mono"
                    />
                    <p className="text-[10px] text-slate-400">Unique login handle for the user.</p>
                  </div>

                  {/* Display Name */}
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-700 block">
                      Display / Full Name <span className="text-rose-500">*</span>
                    </label>
                    <input
                      name="new_user_display_private"
                      type="text"
                      required
                      autoComplete="off"
                      autoCorrect="off"
                      autoCapitalize="words"
                      spellCheck={false}
                      data-form-type="other"
                      data-lpignore="true"
                      placeholder="e.g. Rohit Sharma - Lead Assistant"
                      value={userFormDisplayName}
                      onChange={e => setUserFormDisplayName(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl liquid-glass-input text-slate-900 text-xs"
                    />
                  </div>

                  {/* Password Input (Admin sets password) */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-semibold text-slate-700">
                        Set User Password <span className="text-rose-500">*</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => setShowUserFormPassword(!showUserFormPassword)}
                        className="text-[11px] text-violet-700 hover:text-violet-900 font-medium flex items-center gap-1 cursor-pointer"
                      >
                        {showUserFormPassword ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                        <span>{showUserFormPassword ? 'Hide' : 'Show'}</span>
                      </button>
                    </div>
                    <div className="relative">
                      <input
                        name="new_user_pwd_private"
                        type={showUserFormPassword ? 'text' : 'password'}
                        required
                        autoComplete="off"
                        autoCorrect="off"
                        autoCapitalize="none"
                        spellCheck={false}
                        data-form-type="other"
                        data-lpignore="true"
                        placeholder="Enter password for this user"
                        value={userFormPassword}
                        onChange={e => setUserFormPassword(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl liquid-glass-input text-slate-900 text-xs font-mono"
                      />
                    </div>
                    <p className="text-[10px] text-slate-400">
                      The user will use this exact password to log into the Uploader portal.
                    </p>
                  </div>

                  {/* Optional Notes */}
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-700 block">
                      Notes / Department (Optional)
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. Wedding shoot crew or freelance shooter"
                      value={userFormNotes}
                      onChange={e => setUserFormNotes(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl liquid-glass-input text-slate-900 text-xs"
                    />
                  </div>

                  {/* Active Switch */}
                  <div className="flex items-center gap-2 pt-1">
                    <input
                      type="checkbox"
                      id="user-is-active-toggle"
                      checked={userFormIsActive}
                      onChange={e => setUserFormIsActive(e.target.checked)}
                      className="rounded text-violet-600 focus:ring-violet-500 h-4 w-4 cursor-pointer"
                    />
                    <label htmlFor="user-is-active-toggle" className="text-xs text-slate-700 font-medium cursor-pointer">
                      Account is active and permitted to log in
                    </label>
                  </div>

                  {/* Buttons */}
                  <div className="pt-3 flex items-center justify-end gap-2 border-t border-white/80">
                    <button
                      type="button"
                      onClick={() => setIsAddUserModalOpen(false)}
                      className="px-4 py-2 rounded-xl bg-white/70 hover:bg-white text-slate-700 border border-white font-medium text-xs cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={userSaveLoading}
                      className="px-5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white font-semibold text-xs shadow-md flex items-center gap-2 disabled:opacity-50 cursor-pointer transition-colors"
                    >
                      {userSaveLoading ? (
                        <>
                          <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                          <span>Saving User...</span>
                        </>
                      ) : (
                        <>
                          <UserCheck className="w-4 h-4" />
                          <span>{editingUserId ? 'Update User' : 'Create Uploader Account'}</span>
                        </>
                      )}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ============================================================ */}
      {/* TAB: LINK GALLERIES (CREATE A LINK GALLERY)                  */}
      {/* ============================================================ */}
      {activeAdminTab === 'link_galleries' && (
        <div className="space-y-6">
          {/* Header Card */}
          <div className="liquid-glass-card rounded-3xl p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-4 border border-sky-200/70 shadow-lg shadow-sky-500/5">
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-sky-500 to-blue-600 text-white flex items-center justify-center shadow-lg shadow-sky-500/25 shrink-0">
                <Share2 className="w-6 h-6 text-white" />
              </div>
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <h2 className="text-xl sm:text-2xl font-display font-bold text-slate-900">
                    Shareable Link Galleries
                  </h2>
                  <span className="px-2 py-0.5 rounded-full bg-sky-50 border border-sky-300 text-sky-800 text-[10px] font-bold uppercase tracking-wider">
                    Client Showcase
                  </span>
                </div>
                <p className="text-xs text-slate-600 max-w-2xl">
                  Create standalone private gallery links for clients. These galleries are completely separate from the main website. When a link is deleted, that gallery is permanently terminated and becomes inaccessible.
                </p>
              </div>
            </div>

            <button
              id="admin-create-link-gallery-btn"
              type="button"
              onClick={handleOpenCreateGalleryModal}
              className="px-5 py-3 rounded-2xl bg-gradient-to-r from-sky-500 to-blue-600 hover:from-sky-600 hover:to-blue-700 text-white font-bold text-xs sm:text-sm shadow-md shadow-sky-500/25 flex items-center justify-center gap-2 transition-all hover:scale-[1.02] cursor-pointer shrink-0"
            >
              <Plus className="w-4 h-4 text-white" />
              <span>Create Link Gallery</span>
            </button>
          </div>

          {/* List of Link Galleries */}
          {linkGalleries.length === 0 ? (
            <div className="liquid-glass-card rounded-3xl p-12 text-center space-y-4 max-w-md mx-auto border border-sky-100">
              <div className="w-16 h-16 rounded-2xl bg-sky-50 text-sky-600 flex items-center justify-center mx-auto border border-sky-200 shadow-sm">
                <Share2 className="w-8 h-8" />
              </div>
              <div className="space-y-1">
                <h3 className="font-display font-bold text-lg text-slate-900">
                  No Link Galleries Created Yet
                </h3>
                <p className="text-xs text-slate-500 leading-relaxed">
                  Generate private, standalone galleries for clients with custom shareable links. When deleted, the link will immediately cease to exist.
                </p>
              </div>
              <button
                type="button"
                onClick={handleOpenCreateGalleryModal}
                className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-sky-500 to-blue-600 hover:from-sky-600 hover:to-blue-700 text-white font-semibold text-xs shadow-md shadow-sky-500/25 inline-flex items-center gap-2 cursor-pointer transition-all"
              >
                <Plus className="w-4 h-4 text-white" />
                <span>Create First Link Gallery</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {linkGalleries.map(gallery => {
                const shareSlug = gallery.slug || (gallery.id.startsWith('lg-') ? (gallery.title.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || gallery.id) : gallery.id);
                const shareUrl = getPublicLinkGalleryShareUrl(shareSlug, siteSettings?.publicGalleryUrl);
                const isCopied = copiedGalleryId === gallery.id;

                return (
                  <div
                    key={gallery.id}
                    className="liquid-glass-card rounded-3xl p-5 flex flex-col justify-between space-y-4 border border-sky-100 hover:border-sky-300 transition-all shadow-sm hover:shadow-md hover:shadow-sky-500/10"
                  >
                    <div className="space-y-3">
                      {/* Cover Photo / Mosaic Preview */}
                      <div className="relative w-full h-44 rounded-2xl overflow-hidden bg-slate-200 border border-white shadow-2xs">
                        {gallery.coverPhotoUrl || gallery.photos[0]?.url ? (
                          <img
                            src={gallery.coverPhotoUrl || gallery.photos[0]?.url}
                            alt={gallery.title}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-slate-400">
                            <ImageIcon className="w-8 h-8" />
                          </div>
                        )}

                        <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5">
                          {gallery.passcode && gallery.passcode.trim() ? (
                            <span className="px-2 py-1 rounded-full bg-slate-900/85 backdrop-blur-md text-amber-300 text-[10px] font-bold flex items-center gap-1 shadow-sm">
                              <Lock className="w-3 h-3" />
                              <span>PIN Protected</span>
                            </span>
                          ) : (
                            <span className="px-2 py-1 rounded-full bg-slate-900/85 backdrop-blur-md text-emerald-300 text-[10px] font-bold flex items-center gap-1 shadow-sm">
                              <Unlock className="w-3 h-3" />
                              <span>Direct Link</span>
                            </span>
                          )}
                        </div>

                        <div className="absolute bottom-2.5 left-2.5">
                          <span className="px-2.5 py-1 rounded-full bg-slate-900/85 backdrop-blur-md text-white text-[11px] font-semibold flex items-center gap-1 shadow-sm">
                            <ImageIcon className="w-3.5 h-3.5 text-sky-400" />
                            <span>{gallery.photos.length} Photos</span>
                          </span>
                        </div>
                      </div>

                      {/* Title & Client Name */}
                      <div className="space-y-1">
                        <h3 className="font-display font-bold text-base text-slate-900 truncate">
                          {gallery.title}
                        </h3>
                        {gallery.clientName && (
                          <p className="text-xs text-slate-600 font-medium truncate flex items-center gap-1">
                            <User className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span>Client: <strong>{gallery.clientName}</strong></span>
                          </p>
                        )}
                        <p className="text-[11px] text-slate-400">
                          Created {new Date(gallery.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                          {(gallery.faceSearchEnabled || (gallery.indexedFacesCount ?? 0) > 0) && (
                            <span className="ml-1.5 text-indigo-600 font-semibold font-mono">
                              · {gallery.indexedFacesCount || 0} face-indexed
                            </span>
                          )}
                        </p>
                      </div>

                      {/* Shareable Link Box */}
                      <div className="p-2.5 rounded-2xl bg-white/80 border border-slate-200/80 space-y-1.5">
                        <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider block">
                          Client Shareable Link
                        </span>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-mono text-slate-700 truncate select-all">
                            {shareUrl}
                          </span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleCopyShareLink(gallery)}
                              className={`p-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 shrink-0 transition-all cursor-pointer ${
                                isCopied
                                  ? 'bg-emerald-600 text-white'
                                  : 'bg-slate-900 text-white hover:bg-slate-800'
                              }`}
                              title="Copy link to clipboard"
                            >
                              {isCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                              <span>{isCopied ? 'Copied' : 'Copy'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setQrModalData({
                                  isOpen: true,
                                  title: gallery.title,
                                  subtitle: gallery.clientName ? `Client: ${gallery.clientName}` : 'Private Gallery',
                                  shareUrl,
                                  categoryName: 'Link Gallery',
                                  coverImageUrl: gallery.coverPhotoUrl,
                                });
                              }}
                              className="p-1.5 rounded-lg text-xs font-semibold bg-violet-50 hover:bg-violet-100 text-violet-800 border border-violet-200 flex items-center gap-1 transition-colors cursor-pointer"
                              title="View & Download QR Code Card"
                            >
                              <QrCode className="w-3.5 h-3.5 text-violet-700" />
                              <span>QR</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Actions: View, Face Toggle, Index Faces, Edit & Delete */}
                    <div className="pt-2 border-t border-white/80 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <a
                          href={shareUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="px-3 py-1.5 rounded-xl bg-white/80 hover:bg-white text-slate-700 hover:text-slate-900 border border-slate-200 text-xs font-semibold flex items-center gap-1.5 transition-all shadow-2xs"
                        >
                          <ExternalLink className="w-3.5 h-3.5 text-sky-600" />
                          <span>View</span>
                        </a>
                        <button
                          type="button"
                          onClick={() => handleToggleLinkGalleryFaceSearch(gallery)}
                          className={`px-2 py-1.5 rounded-xl border text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors ${
                            gallery.faceSearchEnabled
                              ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
                              : 'bg-slate-100 border-slate-200 text-slate-600'
                          }`}
                          title="Toggle Search by Face ON/OFF for this Link Gallery"
                        >
                          <ScanFace className="w-3.5 h-3.5" />
                          <span>Face: {gallery.faceSearchEnabled ? 'ON' : 'OFF'}</span>
                        </button>
                        <button
                          type="button"
                          disabled={Boolean(scanningFaceTargetId)}
                          onClick={() => handleScanFacesForLinkGallery(gallery)}
                          className="px-2 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          title="Scan & index faces in this gallery"
                        >
                          <ScanFace className="w-3.5 h-3.5" />
                          <span>{scanningFaceTargetId === gallery.id ? (faceScanProgressText || 'Indexing...') : 'Index'}</span>
                        </button>
                        {scanningFaceTargetId === gallery.id && (
                          <button
                            type="button"
                            disabled={faceScanCancelling}
                            onClick={handleCancelFaceScan}
                            className="px-2 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                            title="Cancel face indexing"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            <span>{faceScanCancelling ? 'Stopping...' : 'Cancel'}</span>
                          </button>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setQrModalData({
                              isOpen: true,
                              title: gallery.title,
                              subtitle: gallery.clientName ? `Client: ${gallery.clientName}` : 'Private Gallery',
                              shareUrl,
                              categoryName: 'Link Gallery',
                              coverImageUrl: gallery.coverPhotoUrl,
                            });
                          }}
                          className="px-2.5 py-1.5 rounded-xl bg-violet-50 hover:bg-violet-100 text-violet-800 border border-violet-200 text-xs font-semibold flex items-center gap-1 transition-all shadow-2xs cursor-pointer"
                          title="View & Download QR Code Standee Card"
                        >
                          <QrCode className="w-3.5 h-3.5 text-violet-700" />
                          <span>QR Code</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleEditLinkGallery(gallery)}
                          className="px-2.5 py-1.5 rounded-xl bg-white/90 hover:bg-white text-slate-700 hover:text-sky-600 border border-slate-200 text-xs font-semibold flex items-center gap-1 transition-all shadow-2xs cursor-pointer"
                          title="Edit Gallery (Link will stay identical)"
                        >
                          <Edit3 className="w-3.5 h-3.5 text-sky-600" />
                          <span>Edit</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleDeleteLinkGalleryClick(gallery)}
                          className="p-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 transition-colors cursor-pointer"
                          title="Delete Gallery and Terminate Link"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* CREATE LINK GALLERY MODAL */}
          {isCreateGalleryModalOpen && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-900/40 backdrop-blur-sm animate-fade-in overflow-y-auto">
              <div className="liquid-glass-card rounded-3xl p-6 sm:p-8 max-w-2xl w-full space-y-6 shadow-2xl border border-white my-auto max-h-[92vh] overflow-y-auto">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className="w-10 h-10 rounded-2xl bg-pink-100 text-pink-700 flex items-center justify-center">
                      <Share2 className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="font-display font-bold text-lg sm:text-xl text-slate-900">
                        {editingGalleryId ? 'Edit Link Gallery' : 'Create Shareable Link Gallery'}
                      </h3>
                      <p className="text-xs text-slate-500">
                        {editingGalleryId
                          ? 'Edit gallery details, thumbnail, or photos. The share link will remain completely unchanged.'
                          : 'Generates a separate standalone gallery page with a private link.'}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleCloseLinkGalleryModal}
                    className="p-1 rounded-full text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <form noValidate onSubmit={handleSaveLinkGallerySubmit} className="space-y-5">
                  {/* Title & Client Name */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-slate-700 block">
                        Gallery Title <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. Rohit & Priya Wedding Highlights 2026"
                        value={galleryFormTitle}
                        onChange={e => setGalleryFormTitle(e.target.value)}
                        onKeyDown={e => e.stopPropagation()}
                        required
                        className="w-full px-3.5 py-2.5 rounded-xl liquid-glass-input text-slate-900 text-xs sm:text-sm font-medium"
                      />
                      <p className="text-[10px] text-slate-400">
                        Use descriptive titles with spaces and words (e.g., "Rohit & Priya Grand Reception")
                      </p>
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-slate-700 block">
                        Client / Event Name (Optional)
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. Mr. Rohit Sharma"
                        value={galleryFormClient}
                        onChange={e => setGalleryFormClient(e.target.value)}
                        onKeyDown={e => e.stopPropagation()}
                        className="w-full px-3.5 py-2.5 rounded-xl liquid-glass-input text-slate-900 text-xs sm:text-sm font-medium"
                      />
                    </div>
                  </div>

                  {/* Gallery Thumbnail / Cover Photo Upload Section */}
                  <div className="space-y-2 p-3.5 rounded-2xl bg-white/70 border border-white">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <label className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                          <ImageIcon className="w-4 h-4 text-sky-600" />
                          <span>Gallery Poster / Thumbnail</span>
                        </label>
                        <p className="text-[11px] text-slate-500">
                          Upload a custom poster or choose "Set Cover" on any photo below.
                        </p>
                      </div>

                      <label className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-sky-500 to-blue-600 hover:from-sky-600 hover:to-blue-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 shadow-md shadow-sky-500/20 cursor-pointer transition-all shrink-0">
                        <Upload className="w-3.5 h-3.5 text-white" />
                        <span>{galleryFormCoverUrl ? 'Change Poster' : 'Upload Poster'}</span>
                        <input
                          type="file"
                          accept="image/*"
                          disabled={galleryCoverUploading}
                          onChange={handleUploadGalleryThumbnail}
                          className="hidden"
                        />
                      </label>
                    </div>

                    {galleryCoverUploading && (
                      <div className="p-2.5 rounded-xl bg-sky-50 border border-sky-200 text-sky-800 text-xs flex items-center gap-2 animate-pulse">
                        <div className="w-3.5 h-3.5 border-2 border-sky-600 border-t-transparent rounded-full animate-spin" />
                        <span>Uploading custom thumbnail to storage...</span>
                      </div>
                    )}

                    {galleryFormCoverUrl ? (
                      <div className="relative rounded-2xl overflow-hidden h-36 w-full bg-slate-200 border-2 border-amber-400 shadow-sm group">
                        <img
                          src={galleryFormCoverUrl}
                          alt="Selected Cover Thumbnail"
                          className="w-full h-full object-cover"
                        />
                        <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-between px-4">
                          <span className="text-xs text-white font-bold bg-amber-500 text-slate-900 px-2.5 py-1 rounded-lg flex items-center gap-1 shadow-sm">
                            ★ Active Gallery Thumbnail
                          </span>
                          <button
                            type="button"
                            onClick={() => setGalleryFormCoverUrl('')}
                            className="p-1.5 rounded-lg bg-rose-600 text-white hover:bg-rose-700 transition-colors shadow-sm"
                            title="Reset thumbnail to 1st photo"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="text-[11px] text-slate-400 italic bg-white/40 p-2.5 rounded-xl border border-dashed border-slate-200">
                        Tip: If no custom poster is uploaded, the first photograph in the gallery will automatically serve as the preview thumbnail.
                      </div>
                    )}
                  </div>

                  {/* Description / Message for Client */}
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-700 block">
                      Custom Note / Description for Client
                    </label>
                    <textarea
                      rows={2}
                      placeholder="e.g. Thank you for choosing SnapNest. Here is your curated private photo collection."
                      value={galleryFormDesc}
                      onChange={e => setGalleryFormDesc(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl liquid-glass-input text-slate-900 text-xs"
                    />
                  </div>

                  {/* Optional Passcode & Download Toggle */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-3.5 rounded-2xl bg-white/70 border border-white">
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-slate-700 block flex items-center gap-1.5">
                        <Lock className="w-3.5 h-3.5 text-slate-500" />
                        <span>Optional Passcode Protection</span>
                      </label>
                      <input
                        type="text"
                        placeholder="Leave empty for direct link"
                        value={galleryFormPasscode}
                        onChange={e => setGalleryFormPasscode(e.target.value)}
                        className="w-full px-3.5 py-2 rounded-xl liquid-glass-input text-slate-900 text-xs font-mono"
                      />
                    </div>

                    <div className="flex items-center gap-2 pt-5">
                      <input
                        type="checkbox"
                        id="gallery-allow-download-check"
                        checked={galleryFormAllowDownload}
                        onChange={e => setGalleryFormAllowDownload(e.target.checked)}
                        className="rounded text-pink-600 focus:ring-pink-500 h-4 w-4 cursor-pointer"
                      />
                      <label htmlFor="gallery-allow-download-check" className="text-xs text-slate-700 font-medium cursor-pointer">
                        Allow client to download high-res photos
                      </label>
                    </div>
                  </div>

                  {/* Enable AI Search by Face on Link Gallery */}
                  <div className="p-3.5 rounded-2xl bg-sky-50/80 border border-sky-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                      <ScanFace className="w-4 h-4 text-sky-600 mt-0.5 shrink-0" />
                      <div>
                        <p className="text-xs font-bold text-slate-900">
                          Enable AI &quot;Search by Face&quot; on this Gallery
                        </p>
                        <p className="text-[11px] text-slate-600">
                          When ON, guests can upload/take a selfie to find only their photos inside this private link gallery.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setGalleryFormFaceSearch(prev => !prev)}
                      className={`px-3.5 py-1.5 rounded-xl border text-xs font-bold cursor-pointer transition-colors shrink-0 ${
                        galleryFormFaceSearch
                          ? 'bg-emerald-50 border-emerald-300 text-emerald-800 shadow-2xs'
                          : 'bg-white border-slate-200 text-slate-600'
                      }`}
                    >
                      {galleryFormFaceSearch ? 'ON (Enabled)' : 'OFF'}
                    </button>
                  </div>

                  {/* Photos Addition Section */}
                  <div className="space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <label className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                        <ImageIcon className="w-4 h-4 text-sky-600" />
                        <span>Gallery Photographs ({galleryFormPhotos.length})</span>
                      </label>

                      <div className="flex items-center gap-2">
                        {/* Pick from existing events */}
                        <button
                          type="button"
                          onClick={() => setIsSelectFromEventsModalOpen(true)}
                          className="px-3 py-1.5 rounded-xl bg-white/80 hover:bg-white text-slate-700 border border-slate-200 text-xs font-semibold flex items-center gap-1.5 shadow-2xs cursor-pointer"
                        >
                          <FolderPlus className="w-3.5 h-3.5 text-sky-600" />
                          <span>Select from Events</span>
                        </button>

                        {/* Import from R2 Folder */}
                        <button
                          type="button"
                          onClick={() => setShowLinkGalleryR2Modal(true)}
                          className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 active:bg-amber-700 text-white text-xs font-semibold flex items-center gap-1.5 shadow-sm shadow-amber-500/20 cursor-pointer transition-all"
                        >
                          <FolderPlus className="w-3.5 h-3.5 text-white" />
                          <span>Import R2 Folder</span>
                        </button>

                        {/* Upload from device */}
                        <label className="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-sky-500 to-blue-600 hover:from-sky-600 hover:to-blue-700 text-white text-xs font-semibold flex items-center gap-1.5 shadow-md shadow-sky-500/20 cursor-pointer transition-all">
                          <Upload className="w-3.5 h-3.5 text-white" />
                          <span>Upload from Device (⚡ Fast Batch)</span>
                          <input
                            type="file"
                            multiple
                            accept="image/*"
                            disabled={galleryUploadLoading}
                            onChange={handleUploadPhotosToLinkGallery}
                            className="hidden"
                          />
                        </label>
                      </div>
                    </div>

                    {/* Upload progress indicator */}
                    {galleryUploadLoading && (
                      <div className="p-3.5 rounded-2xl bg-sky-50/90 border border-sky-200 text-sky-900 text-xs flex flex-col gap-2 shadow-sm">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <div className="w-4 h-4 border-2 border-sky-600 border-t-transparent rounded-full animate-spin shrink-0" />
                            <span className="font-bold text-slate-900">{galleryUploadProgressText || '⚡ Turbo-uploading photos to storage...'}</span>
                          </div>
                          <span className="px-2 py-0.5 rounded-full bg-sky-600 text-white text-[10px] font-bold shrink-0">
                            6x Parallel Live Stream
                          </span>
                        </div>
                      </div>
                    )}

                    {/* Photos Preview Grid */}
                    {galleryFormPhotos.length === 0 ? (
                      <div className="p-8 rounded-2xl border-2 border-dashed border-slate-200 text-center space-y-1.5 bg-white/40">
                        <ImageIcon className="w-8 h-8 text-slate-300 mx-auto" />
                        <p className="text-xs text-slate-500 font-medium">
                          No photos added yet. Upload from device or select existing event photos.
                        </p>
                      </div>
                    ) : (
                      <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2.5 max-h-64 overflow-y-auto p-2 bg-white/60 rounded-2xl border border-white">
                        {galleryFormPhotos.map((photo, i) => {
                          const isCover = (galleryFormCoverUrl && galleryFormCoverUrl === photo.url) || (!galleryFormCoverUrl && i === 0);
                          return (
                            <div
                              key={photo.id || i}
                              className={`group relative rounded-xl overflow-hidden aspect-square bg-slate-200 shadow-2xs border-2 transition-all ${
                                isCover ? 'border-amber-400 ring-2 ring-amber-300/80 shadow-md' : 'border-transparent'
                              }`}
                            >
                              <img src={photo.url} alt="" className="w-full h-full object-cover" />
                              <button
                                type="button"
                                onClick={() => handleRemovePhotoFromGalleryForm(photo.id)}
                                className="absolute top-1 right-1 p-1 rounded-full bg-slate-900/80 hover:bg-rose-600 text-white transition-colors cursor-pointer z-10"
                                title="Remove photo"
                              >
                                <X className="w-3 h-3" />
                              </button>

                              <button
                                type="button"
                                onClick={() => setGalleryFormCoverUrl(photo.url)}
                                className={`absolute bottom-1 right-1 px-1.5 py-0.5 rounded text-[9px] font-bold z-10 cursor-pointer transition-all ${
                                  isCover ? 'bg-amber-400 text-slate-900 shadow-sm' : 'bg-black/70 text-white hover:bg-amber-400 hover:text-slate-900'
                                }`}
                                title="Set as Gallery Cover Thumbnail"
                              >
                                {isCover ? '★ Cover' : 'Set Cover'}
                              </button>

                              <div className="absolute bottom-1 left-1 px-1 rounded bg-black/60 text-[9px] text-white font-mono">
                                #{i + 1}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Submit / Cancel Buttons */}
                  <div className="pt-4 flex items-center justify-end gap-3 border-t border-white/80">
                    {gallerySaveLoading && linkGalleryScanAbortRef.current ? (
                      <button
                        type="button"
                        disabled={linkGalleryScanCancelling}
                        onClick={() => {
                          setLinkGalleryScanCancelling(true);
                          setGallerySaveProgressText('Stopping face indexing...');
                          try {
                            linkGalleryScanAbortRef.current?.abort();
                          } catch {}
                        }}
                        className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs shadow-md flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <XCircle className="w-4 h-4" />
                        <span>{linkGalleryScanCancelling ? 'Stopping...' : 'Cancel Indexing'}</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={handleCloseLinkGalleryModal}
                        disabled={gallerySaveLoading}
                        className="px-4 py-2.5 rounded-xl bg-white/70 hover:bg-white text-slate-700 border border-white font-semibold text-xs cursor-pointer disabled:opacity-50"
                      >
                        Cancel
                      </button>
                    )}

                    <button
                      type="submit"
                      disabled={gallerySaveLoading || galleryFormPhotos.length === 0}
                      className="px-6 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs shadow-md flex items-center gap-2 disabled:opacity-50 cursor-pointer transition-all"
                    >
                      {gallerySaveLoading ? (
                        <>
                          <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                          <span>{gallerySaveProgressText || (editingGalleryId ? 'Saving Changes...' : 'Generating Link...')}</span>
                        </>
                      ) : (
                        <>
                          {editingGalleryId ? <CheckCircle className="w-4 h-4 text-emerald-400" /> : <Share2 className="w-4 h-4 text-pink-400" />}
                          <span>{editingGalleryId ? 'Save Changes (Keep Same Link)' : 'Create & Generate Shareable Link'}</span>
                        </>
                      )}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* SUB-MODAL: IMPORT LINK GALLERY PHOTOS FROM R2 FOLDER */}
          {showLinkGalleryR2Modal && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-900/60 backdrop-blur-sm animate-fade-in">
              <div className="liquid-glass-card rounded-3xl p-6 max-w-lg w-full space-y-4 shadow-2xl border border-white my-auto bg-white/95">
                <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                  <div className="flex items-center gap-2">
                    <Cloud className="w-5 h-5 text-amber-600" />
                    <h4 className="font-display font-bold text-base text-slate-900">
                      Import from Cloudflare R2 Folder
                    </h4>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setShowLinkGalleryR2Modal(false);
                      setLinkGalleryR2Error('');
                    }}
                    className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <p className="text-xs text-slate-600">
                  Paste your Cloudflare R2 folder link or prefix (e.g. <span className="font-mono text-[11px] bg-slate-100 px-1 py-0.5 rounded">https://pub-xxx.r2.dev/weddings/haldi/</span>). All photos will be imported in 100% original quality.
                </p>

                <div className="space-y-2">
                  <input
                    type="text"
                    placeholder="https://pub-xxx.r2.dev/folder/ or folder/"
                    value={linkGalleryR2Input}
                    onChange={e => {
                      setLinkGalleryR2Input(e.target.value);
                      if (linkGalleryR2Error) setLinkGalleryR2Error('');
                    }}
                    className="w-full px-3.5 py-2.5 rounded-xl liquid-glass-input text-slate-800 text-xs font-mono bg-white border border-amber-300"
                  />

                  {linkGalleryR2Error && (
                    <p className="text-xs text-rose-600 font-medium">{linkGalleryR2Error}</p>
                  )}
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => {
                      setShowLinkGalleryR2Modal(false);
                      setLinkGalleryR2Error('');
                    }}
                    className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleImportR2FolderToLinkGallery}
                    disabled={linkGalleryR2Scanning || !linkGalleryR2Input.trim()}
                    className="px-5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs shadow-md flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {linkGalleryR2Scanning ? (
                      <>
                        <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                        <span>Scanning & Importing...</span>
                      </>
                    ) : (
                      <>
                        <FolderPlus className="w-3.5 h-3.5" />
                        <span>Scan & Import All Photos</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* SUB-MODAL: SELECT FROM EXISTING EVENT PHOTOS */}
          {isSelectFromEventsModalOpen && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-900/50 backdrop-blur-sm animate-fade-in">
              <div className="liquid-glass-card rounded-3xl p-6 max-w-3xl w-full space-y-4 shadow-2xl border border-white my-auto max-h-[90vh] flex flex-col">
                <div className="flex items-center justify-between pb-2 border-b border-white/80 shrink-0">
                  <div className="flex items-center gap-2">
                    <FolderPlus className="w-5 h-5 text-sky-600" />
                    <h4 className="font-display font-bold text-base text-slate-900">
                      Pick Photos from Studio Events
                    </h4>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsSelectFromEventsModalOpen(false)}
                    className="p-1 text-slate-400 hover:text-slate-700"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="text-xs text-slate-500 shrink-0">
                  Click on photos to select or deselect them for this link gallery.
                </div>

                <div className="flex-1 overflow-y-auto grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-3 p-2">
                  {photos.map(p => {
                    const isSelected = selectedExistingPhotoIds.has(p.id);
                    return (
                      <div
                        key={p.id}
                        onClick={() => handleToggleSelectExistingPhoto(p.id)}
                        className={`relative rounded-xl overflow-hidden aspect-square bg-slate-200 border-2 cursor-pointer transition-all ${
                          isSelected ? 'border-pink-500 scale-95 shadow-md' : 'border-transparent hover:opacity-85'
                        }`}
                      >
                        <img
                          src={getVersionedImageUrl(p.thumbnailUrl || p.url, p.updatedAt || p.timestamp)}
                          alt=""
                          loading="eager"
                          decoding="async"
                          className="w-full h-full object-cover"
                        />
                        <div className={`absolute top-1.5 right-1.5 p-1 rounded-md text-white ${isSelected ? 'bg-pink-600' : 'bg-black/40'}`}>
                          {isSelected ? <CheckSquare className="w-3.5 h-3.5" /> : <Square className="w-3.5 h-3.5" />}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="pt-3 border-t border-white/80 flex items-center justify-between shrink-0">
                  <span className="text-xs font-semibold text-slate-700">
                    {selectedExistingPhotoIds.size} photo(s) selected
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setIsSelectFromEventsModalOpen(false)}
                      className="px-4 py-2 rounded-xl bg-white/80 hover:bg-white text-slate-700 border border-slate-200 text-xs font-semibold"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={selectedExistingPhotoIds.size === 0}
                      onClick={handleConfirmSelectExistingPhotos}
                      className="px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold shadow-md disabled:opacity-50"
                    >
                      Add Selected ({selectedExistingPhotoIds.size})
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ============================================================ */}
      {/* TAB 4: EDIT ABOUT US PAGE                                    */}
      {/* ============================================================ */}
      {activeAdminTab === 'about' && (
        <div className="liquid-glass-card rounded-3xl p-6 sm:p-8 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="space-y-1">
              <h2 className="text-xl font-display font-bold text-slate-900 flex items-center gap-2">
                <User className="w-5 h-5 text-sky-600" />
                <span>Edit About Us & Studio Profile</span>
              </h2>
              <p className="text-xs text-slate-500">
                Changes updated here are saved immediately into Cloudflare D1 and reflect across the public About Us page.
              </p>
            </div>
            <span className="px-3 py-1 rounded-full bg-sky-50 border border-sky-200 text-sky-800 text-xs font-semibold self-start sm:self-auto">
              Cloudflare D1 Synced
            </span>
          </div>

          {aboutSuccess && (
            <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-2 animate-fade-in">
              <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>About Us profile updated and synchronized successfully!</span>
            </div>
          )}

          <form noValidate onSubmit={handleSaveAbout} autoComplete="off" className="space-y-6 text-xs">
            {/* Name & Role */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="font-semibold text-slate-700">Studio / Artist Name</label>
                <input
                  type="text"
                  required
                  value={aboutForm.name}
                  onChange={e => setAboutForm({ ...aboutForm, name: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl liquid-glass-input text-slate-800 text-xs mt-1"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-700">Role / Specialization</label>
                <input
                  type="text"
                  required
                  value={aboutForm.role}
                  onChange={e => setAboutForm({ ...aboutForm, role: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl liquid-glass-input text-slate-800 text-xs mt-1"
                />
              </div>
            </div>

            {/* Tagline */}
            <div>
              <label className="font-semibold text-slate-700">Tagline / Mission</label>
              <input
                type="text"
                value={aboutForm.tagline}
                onChange={e => setAboutForm({ ...aboutForm, tagline: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl liquid-glass-input text-slate-800 text-xs mt-1"
              />
            </div>

            {/* Portrait Photo Upload & Preview */}
            <div className="p-4 rounded-2xl bg-white/70 border border-white/80 space-y-3">
              <label className="font-semibold text-slate-800 flex items-center gap-2">
                <Camera className="w-4 h-4 text-sky-600" />
                <span>Artist / Studio Portrait Photo</span>
              </label>

              <div className="flex flex-col sm:flex-row items-center gap-4">
                {aboutForm.portraitUrl ? (
                  <img
                    src={aboutForm.portraitUrl}
                    alt="Portrait Preview"
                    className="w-20 h-24 sm:w-24 sm:h-28 object-cover rounded-2xl border border-white shadow-sm shrink-0"
                  />
                ) : (
                  <div className="w-20 h-24 sm:w-24 sm:h-28 rounded-2xl bg-slate-100 border border-dashed border-slate-300 flex items-center justify-center text-slate-400 shrink-0">
                    <User className="w-8 h-8" />
                  </div>
                )}

                <div className="space-y-2 flex-1 w-full">
                  <div>
                    <span className="text-[11px] text-slate-500 font-medium">Upload new portrait photo:</span>
                    <label className="mt-1 flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-white border border-slate-200 hover:border-slate-400 cursor-pointer transition-all text-xs font-semibold text-slate-700 shadow-sm">
                      <Upload className="w-3.5 h-3.5 text-sky-600" />
                      <span>{portraitUploading ? 'Uploading Portrait...' : 'Choose Photo from Device'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        disabled={portraitUploading}
                        onChange={handlePortraitUpload}
                        className="hidden"
                      />
                    </label>
                    {portraitUploadError && (
                      <p className="text-[11px] text-rose-600 mt-1">{portraitUploadError}</p>
                    )}
                  </div>

                  <div>
                    <span className="text-[11px] text-slate-500 font-medium">Or enter image URL:</span>
                    <input
                      type="text"
                      placeholder="https://..."
                      value={aboutForm.portraitUrl}
                      onChange={e => setAboutForm({ ...aboutForm, portraitUrl: e.target.value })}
                      className="w-full px-3.5 py-2 rounded-xl liquid-glass-input text-slate-800 text-xs mt-1"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Location, Email, Instagram */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="font-semibold text-slate-700">Location Base</label>
                <input
                  type="text"
                  value={aboutForm.location}
                  onChange={e => setAboutForm({ ...aboutForm, location: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl liquid-glass-input text-slate-800 text-xs mt-1"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-700">Email Contact</label>
                <input
                  type="email"
                  value={aboutForm.email}
                  onChange={e => setAboutForm({ ...aboutForm, email: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl liquid-glass-input text-slate-800 text-xs mt-1"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-700">Instagram Handle</label>
                <input
                  type="text"
                  placeholder="@handle"
                  value={aboutForm.instagram || ''}
                  onChange={e => setAboutForm({ ...aboutForm, instagram: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl liquid-glass-input text-slate-800 text-xs mt-1"
                />
              </div>
            </div>

            {/* Bio & Philosophy */}
            <div>
              <label className="font-semibold text-slate-700">Studio Biography</label>
              <textarea
                rows={4}
                value={aboutForm.bio}
                onChange={e => setAboutForm({ ...aboutForm, bio: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl liquid-glass-input text-slate-800 text-xs mt-1 leading-relaxed"
              />
            </div>

            <div>
              <label className="font-semibold text-slate-700">Artistic Philosophy</label>
              <textarea
                rows={3}
                value={aboutForm.philosophy}
                onChange={e => setAboutForm({ ...aboutForm, philosophy: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl liquid-glass-input text-slate-800 text-xs mt-1 leading-relaxed"
              />
            </div>

            {/* Key Statistics Editor */}
            <div className="space-y-3">
              <label className="font-semibold text-slate-800 flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-amber-500" />
                <span>Key Statistics (Display on About Us page)</span>
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {(aboutForm.stats || [
                  { label: 'Curated Works', value: '50+' },
                  { label: 'Exhibitions & Awards', value: '14' },
                  { label: 'Commissions', value: '140+' },
                  { label: 'Monographs & Albums', value: '18+' },
                ]).map((stat, idx) => (
                  <div key={idx} className="p-3 rounded-2xl bg-white/60 border border-white/80 space-y-2">
                    <div>
                      <span className="text-[10px] uppercase font-bold text-slate-400">Stat {idx + 1} Value</span>
                      <input
                        type="text"
                        value={stat.value}
                        onChange={e => {
                          const newStats = [...(aboutForm.stats || [])];
                          if (!newStats[idx]) newStats[idx] = { label: '', value: '' };
                          newStats[idx].value = e.target.value;
                          setAboutForm({ ...aboutForm, stats: newStats });
                        }}
                        className="w-full px-2.5 py-1.5 rounded-lg liquid-glass-input text-slate-800 font-bold text-xs mt-0.5"
                      />
                    </div>
                    <div>
                      <span className="text-[10px] uppercase font-bold text-slate-400">Stat {idx + 1} Label</span>
                      <input
                        type="text"
                        value={stat.label}
                        onChange={e => {
                          const newStats = [...(aboutForm.stats || [])];
                          if (!newStats[idx]) newStats[idx] = { label: '', value: '' };
                          newStats[idx].label = e.target.value;
                          setAboutForm({ ...aboutForm, stats: newStats });
                        }}
                        className="w-full px-2.5 py-1.5 rounded-lg liquid-glass-input text-slate-600 text-xs mt-0.5"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <button
              id="save-about-submit-btn"
              type="submit"
              disabled={aboutSaving}
              className="py-3 px-6 rounded-xl liquid-glass-button text-xs font-semibold text-slate-900 shadow-md flex items-center gap-2 hover:scale-[1.01] transition-transform"
            >
              {aboutSaving ? (
                <>
                  <span className="w-3.5 h-3.5 border-2 border-slate-700 border-t-transparent rounded-full animate-spin" />
                  <span>Saving to Cloudflare D1...</span>
                </>
              ) : (
                <>
                  <CheckCircle className="w-4 h-4 text-emerald-600" />
                  <span>Save Profile Changes</span>
                </>
              )}
            </button>
          </form>
        </div>
      )}

      {/* ============================================================ */}
      {/* TAB: EDIT CONTACT US PAGE                                    */}
      {/* ============================================================ */}
      {activeAdminTab === 'contact' && (
        <div className="liquid-glass-card rounded-3xl p-6 sm:p-8 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="space-y-1">
              <h2 className="text-xl font-display font-bold text-slate-900 flex items-center gap-2">
                <Phone className="w-5 h-5 text-emerald-600" />
                <span>Edit Contact Us Page</span>
              </h2>
              <p className="text-xs text-slate-500">
                Customize headlines, studio location, direct email, phone, WhatsApp, office hours, and privacy policy.
              </p>
            </div>
            <span className="px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold self-start sm:self-auto">
              Cloudflare D1 Synced
            </span>
          </div>

          {contactSuccessMsg && (
            <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-2 animate-fade-in">
              <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{contactSuccessMsg}</span>
            </div>
          )}

          {contactErrorMsg && (
            <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2 animate-fade-in">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>{contactErrorMsg}</span>
            </div>
          )}

          <form noValidate onSubmit={handleSaveContactSettings} autoComplete="off" className="space-y-6 text-xs">
            {/* Headline & Description */}
            <div className="space-y-4">
              <div>
                <label className="font-semibold text-slate-700">Contact Page Headline</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Inquire & Connect"
                  value={settingsForm.contactHeadline || ''}
                  onChange={e => setSettingsForm({ ...settingsForm, contactHeadline: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl liquid-glass-input text-slate-800 text-xs mt-1 font-semibold"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-700">Contact Page Subtitle / Introduction</label>
                <textarea
                  rows={2}
                  placeholder="Introductory text describing how visitors can reach the studio..."
                  value={settingsForm.contactDescription || ''}
                  onChange={e => setSettingsForm({ ...settingsForm, contactDescription: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl liquid-glass-input text-slate-800 text-xs mt-1 leading-relaxed"
                />
              </div>
            </div>

            {/* Contact Channels: Location, Email, Phone, WhatsApp */}
            <div className="p-4 rounded-2xl bg-white/70 border border-white/80 space-y-4">
              <h3 className="font-semibold text-slate-800 flex items-center gap-1.5">
                <MapPin className="w-4 h-4 text-sky-600" />
                <span>Primary Studio Contact Channels</span>
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="font-semibold text-slate-700">Physical Atelier / Studio Location</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Bahnhofstrasse 42, 8001 Zürich, Switzerland"
                    value={settingsForm.atelierLocation}
                    onChange={e => setSettingsForm({ ...settingsForm, atelierLocation: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl liquid-glass-input text-slate-800 text-xs mt-1"
                  />
                </div>

                <div>
                  <label className="font-semibold text-slate-700">Studio Inquiries Email</label>
                  <input
                    type="email"
                    required
                    placeholder="e.g. contact@yourstudio.com"
                    value={settingsForm.contactEmail}
                    onChange={e => setSettingsForm({ ...settingsForm, contactEmail: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl liquid-glass-input text-slate-800 text-xs mt-1"
                  />
                </div>

                <div>
                  <label className="font-semibold text-slate-700">Studio Telephone Number</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. +1 (555) 234-5678"
                    value={settingsForm.contactPhone}
                    onChange={e => setSettingsForm({ ...settingsForm, contactPhone: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl liquid-glass-input text-slate-800 text-xs mt-1"
                  />
                </div>

                <div>
                  <label className="font-semibold text-slate-700 flex items-center justify-between">
                    <span>WhatsApp Number (Optional)</span>
                    <span className="text-[11px] text-emerald-600 font-normal">Direct chat button</span>
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. +15552345678 or +91 98765 43210"
                    value={settingsForm.whatsappNumber || ''}
                    onChange={e => setSettingsForm({ ...settingsForm, whatsappNumber: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl liquid-glass-input text-slate-800 text-xs mt-1"
                  />
                </div>
              </div>
            </div>

            {/* Office Hours & Privacy Note */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="font-semibold text-slate-700">Response Window / Office Hours</label>
                <textarea
                  rows={3}
                  placeholder="e.g. Inquiries are reviewed by the studio team daily Monday through Friday."
                  value={settingsForm.contactHours || ''}
                  onChange={e => setSettingsForm({ ...settingsForm, contactHours: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl liquid-glass-input text-slate-800 text-xs mt-1 leading-relaxed"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-700">Privacy & Confidentiality Note</label>
                <textarea
                  rows={3}
                  placeholder="e.g. Your inquiry and personal details remain strictly confidential..."
                  value={settingsForm.contactPrivacyNote || ''}
                  onChange={e => setSettingsForm({ ...settingsForm, contactPrivacyNote: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl liquid-glass-input text-slate-800 text-xs mt-1 leading-relaxed"
                />
              </div>
            </div>

            {/* Live Contact Card Preview */}
            <div className="p-4 rounded-2xl bg-slate-50/70 border border-slate-200/80 space-y-3">
              <span className="font-semibold text-slate-600 text-[11px] uppercase tracking-wider block">
                Live Public Contact Page Preview
              </span>
              <div className="bg-white/80 rounded-2xl p-4 border border-white shadow-sm space-y-2">
                <h4 className="text-sm font-display font-bold text-slate-900">
                  {settingsForm.contactHeadline || 'Inquire & Connect'}
                </h4>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {settingsForm.contactDescription || 'Send a message to our studio team regarding bookings or inquiries.'}
                </p>
                <div className="pt-2 grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] text-slate-600 border-t border-slate-100">
                  <div><strong className="text-slate-800">Email:</strong> {settingsForm.contactEmail}</div>
                  <div><strong className="text-slate-800">Phone:</strong> {settingsForm.contactPhone}</div>
                  <div><strong className="text-slate-800">Location:</strong> {settingsForm.atelierLocation}</div>
                  {settingsForm.whatsappNumber && (
                    <div className="text-emerald-700"><strong className="text-emerald-800">WhatsApp:</strong> {settingsForm.whatsappNumber}</div>
                  )}
                </div>
              </div>
            </div>

            <button
              id="save-contact-submit-btn"
              type="submit"
              disabled={contactSaving}
              className="py-3 px-6 rounded-xl liquid-glass-button text-xs font-semibold text-slate-900 shadow-md flex items-center gap-2 hover:scale-[1.01] transition-transform"
            >
              {contactSaving ? (
                <>
                  <span className="w-3.5 h-3.5 border-2 border-slate-700 border-t-transparent rounded-full animate-spin" />
                  <span>Saving to Cloudflare D1...</span>
                </>
              ) : (
                <>
                  <CheckCircle className="w-4 h-4 text-emerald-600" />
                  <span>Save Contact Details</span>
                </>
              )}
            </button>
          </form>
        </div>
      )}

      {/* ============================================================ */}
      {/* TAB 5: VIEW CONTACT MESSAGES                                */}
      {/* ============================================================ */}
      {activeAdminTab === 'messages' && (
        <div className="liquid-glass-card rounded-3xl p-8 space-y-6">
          <div className="flex items-center justify-between">
            <div className="space-y-1">
              <h2 className="text-xl font-display font-bold text-slate-900">
                Incoming Client Inquiries
              </h2>
              <p className="text-xs text-slate-500">
                Messages sent via the Contact Us page.
              </p>
            </div>
            <button
              onClick={onMessagesChange}
              className="p-2 rounded-xl bg-white/70 hover:bg-white text-slate-700 border border-white text-xs flex items-center gap-1.5 shadow-xs"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Refresh</span>
            </button>
          </div>

          {messages.length === 0 ? (
            <div className="text-center py-12 text-slate-400 text-xs space-y-2">
              <Mail className="w-8 h-8 mx-auto opacity-40" />
              <p>No contact messages currently received.</p>
            </div>
          ) : (
            <div className="space-y-3">
              {messages.map(msg => (
                <div
                  key={msg.id}
                  className={`p-4 rounded-2xl border transition-all ${
                    msg.read
                      ? 'bg-white/40 border-white/60 text-slate-600'
                      : 'bg-white/80 border-sky-200 text-slate-900 shadow-sm'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-white/60">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-xs text-slate-900">{msg.name}</span>
                      <span className="text-[11px] text-slate-500">({msg.email})</span>
                      {!msg.read && (
                        <span className="px-2 py-0.2 rounded-full bg-sky-500/15 text-sky-800 text-[10px] font-bold">
                          NEW
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] text-slate-400 font-mono">
                      {new Date(msg.createdAt).toLocaleString()}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 pt-2 flex-wrap">
                    <p className="text-xs font-semibold text-slate-800">{msg.subject}</p>
                    {msg.subject.includes('Album:') && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-violet-100 text-violet-800 text-[10px] font-bold">
                        <BookOpen className="w-2.5 h-2.5" />
                        <span>Album Inquiry</span>
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-600 pt-1 leading-relaxed whitespace-pre-line">
                    {msg.message}
                  </p>

                  <div className="pt-3 flex items-center justify-between text-xs">
                    <a
                      href={`mailto:${msg.email}?subject=Re: ${encodeURIComponent(msg.subject)}`}
                      className="text-sky-700 hover:text-sky-900 font-semibold inline-flex items-center gap-1"
                    >
                      <span>Reply via Email</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>

                    <div className="flex items-center gap-2">
                      {!msg.read && (
                        <button
                          onClick={async () => {
                            await markMessageAsRead(msg.id);
                            onMessagesChange();
                          }}
                          className="px-2.5 py-1 rounded-lg bg-white/70 hover:bg-white text-slate-700 border border-white text-[11px]"
                        >
                          Mark as read
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setDeleteTarget({
                            type: 'message',
                            id: msg.id,
                            title: msg.name ? `${msg.name} (${msg.subject})` : msg.subject || 'Contact message',
                          });
                        }}
                        className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs cursor-pointer transition-colors"
                        title="Delete message"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ============================================================ */}
      {/* TAB: SECURITY & ADMIN PASSWORDS (CLOUDFLARE)                 */}
      {/* ============================================================ */}
      {activeAdminTab === 'security' && (
        <div className="liquid-glass-card rounded-3xl p-6 sm:p-8 space-y-6 max-w-2xl mx-auto">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="text-xl font-display font-bold text-slate-900 flex items-center gap-2">
                <KeyRound className="w-5 h-5 text-emerald-600" />
                <span>Security & Admin Passcode</span>
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                Your admin security credentials are verified via your Cloudflare backend.
              </p>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-300 text-emerald-800 text-[11px] font-bold shrink-0">
              Cloudflare Protected
            </span>
          </div>

          {/* Connection Banner */}
          <div className="p-4 rounded-2xl bg-white/70 border border-white/80 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-700">Auth Endpoint:</span>
              <span className="font-mono text-slate-900 font-bold bg-slate-100 px-2 py-0.5 rounded">
                /api/admin/login
              </span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-700">Status:</span>
              <span className="text-emerald-700 font-semibold flex items-center gap-1">
                <CheckCircle className="w-3.5 h-3.5" />
                <span>Active on Cloudflare</span>
              </span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-700">Stored Passcode:</span>
              <span className="font-mono text-slate-700 font-bold">
                {currentAdminPasscode ? '•••••••• (' + currentAdminPasscode.length + ' chars)' : '•••••••• (configured)'}
              </span>
            </div>
          </div>

          {passcodeSuccessMsg && (
            <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-2 animate-fade-in">
              <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{passcodeSuccessMsg}</span>
            </div>
          )}

          {passcodeErrorMsg && (
            <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2 animate-fade-in">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>{passcodeErrorMsg}</span>
            </div>
          )}

          <form noValidate onSubmit={handleSavePasscode} autoComplete="off" className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-800">
                New Admin Passcode <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <input
                  name="new_admin_passcode_private"
                  type={showPasscodeText ? 'text' : 'password'}
                  required
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  data-form-type="other"
                  data-lpignore="true"
                  data-1p-ignore="true"
                  placeholder="Enter new admin passcode (min 4 characters)"
                  value={newPasscode}
                  onChange={e => setNewPasscode(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl liquid-glass-input text-xs sm:text-sm text-slate-900 pr-10 font-mono tracking-wider"
                />
                <button
                  type="button"
                  onClick={() => setShowPasscodeText(!showPasscodeText)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                >
                  {showPasscodeText ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-800">
                Confirm New Passcode <span className="text-rose-500">*</span>
              </label>
              <input
                name="confirm_admin_passcode_private"
                type={showPasscodeText ? 'text' : 'password'}
                required
                autoComplete="new-password"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                data-form-type="other"
                data-lpignore="true"
                data-1p-ignore="true"
                placeholder="Re-type new admin passcode"
                value={confirmPasscode}
                onChange={e => setConfirmPasscode(e.target.value)}
                className="w-full px-4 py-2.5 rounded-xl liquid-glass-input text-xs sm:text-sm text-slate-900 font-mono tracking-wider"
              />
            </div>

            <div className="pt-2">
              <button
                id="save-admin-passcode-btn"
                type="submit"
                disabled={passcodeSaving || !newPasscode}
                className="w-full py-3.5 rounded-xl liquid-glass-button text-xs sm:text-sm font-bold text-slate-900 shadow-md flex items-center justify-center gap-2 disabled:opacity-50 transition-all hover:scale-[1.01]"
              >
                {passcodeSaving ? (
                  <>
                    <div className="w-4 h-4 border-2 border-slate-900 border-t-transparent rounded-full animate-spin" />
                    <span>Updating Passcode...</span>
                  </>
                ) : (
                  <>
                    <KeyRound className="w-4 h-4 text-emerald-600" />
                    <span>Save & Update Passcode</span>
                  </>
                )}
              </button>
            </div>
          </form>

          <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-300/80 text-xs text-amber-900 space-y-1">
            <p className="font-semibold flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-amber-700" />
              <span>Cloudflare Backend Authentication</span>
            </p>
            <p className="text-[11px] leading-relaxed">
              Admin passcode checks run directly against your Cloudflare backend (/api/admin/login) and local session storage.
            </p>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* TAB 6: CLOUD SETUP INSTRUCTIONS                             */}
      {/* ============================================================ */}
      {activeAdminTab === 'setup' && (
        <div className="liquid-glass-card rounded-3xl p-8 space-y-6">
          <div className="space-y-2">
            <h2 className="text-2xl font-display font-bold text-slate-900">
              Cloudflare D1 & R2 Architecture
            </h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              This gallery connects directly to Cloudflare D1 (SQL metadata) and Cloudflare R2 (images). Production configuration variables:
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-slate-900 text-slate-100 font-mono text-xs overflow-x-auto">
{`# Cloudflare R2 Credentials
CLOUDFLARE_R2_ACCOUNT_ID="your_account_id"
CLOUDFLARE_R2_ACCESS_KEY_ID="your_access_key"
CLOUDFLARE_R2_SECRET_ACCESS_KEY="your_secret_key"
CLOUDFLARE_R2_BUCKET_NAME="gallery-photos"
CLOUDFLARE_R2_PUBLIC_URL="https://pub-xxx.r2.dev"

# Backend / Cloudflare Worker URL
VITE_BACKEND_URL="https://zenogallery.in"`}
          </div>
        </div>
      )}

      {/* Dedicated In-Album Event Creation & Editing Modal */}
      {albumEventModalTarget && (() => {
        const targetAlb = albumEventModalTarget.album;
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-md animate-fade-in overflow-y-auto">
          <div className="liquid-glass-card rounded-3xl p-5 sm:p-7 max-w-2xl w-full my-auto max-h-[92vh] overflow-y-auto shadow-2xl border border-white space-y-5">
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-violet-100 text-violet-700 flex items-center justify-center shrink-0 shadow-xs">
                  <Calendar className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-display font-bold text-base sm:text-lg text-slate-900 flex items-center gap-2">
                    <span>
                      {albumEventModalTarget.editingEvent ? 'Edit Event in Album' : 'Create Event for Album'}
                    </span>
                  </h3>
                  <p className="text-xs text-violet-700 font-semibold truncate max-w-xs sm:max-w-md">
                    📁 {albumEventModalTarget.album.title}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleCloseAlbumEventModal}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Form */}
            <form noValidate onSubmit={handleSaveAlbumEvent} autoComplete="off" className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="font-semibold text-slate-700">
                    Event Title <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Sangeet & Musical Night"
                    value={eventTitle}
                    onChange={e => setEventTitle(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl liquid-glass-input text-slate-800 text-xs mt-1"
                  />
                </div>

                <div>
                  <label className="font-semibold text-slate-700">Date of Event</label>
                  <input
                    type="text"
                    placeholder="e.g. March 15, 2026"
                    value={eventDate}
                    onChange={e => setEventDate(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl liquid-glass-input text-slate-800 text-xs mt-1"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="font-semibold text-slate-700">Event Location / Venue</label>
                  <input
                    type="text"
                    placeholder="e.g. Taj Lake Palace, Udaipur"
                    value={eventLocation}
                    onChange={e => setEventLocation(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl liquid-glass-input text-slate-800 text-xs mt-1"
                  />
                </div>

                <div>
                  <label className="font-semibold text-slate-700">Event Description</label>
                  <input
                    type="text"
                    placeholder="Brief description of the event celebration..."
                    value={eventDescription}
                    onChange={e => setEventDescription(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl liquid-glass-input text-slate-800 text-xs mt-1"
                  />
                </div>
              </div>

              {/* Event Cover Photo */}
              <div className="p-3.5 rounded-2xl bg-white/50 border border-slate-200/80 space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="font-semibold text-slate-800 text-xs">
                    Event Cover Photo
                  </label>
                  {eventCoverUrl && (
                    <button
                      type="button"
                      onClick={() => setEventCoverUrl('')}
                      className="text-[11px] text-rose-600 hover:text-rose-800 font-semibold cursor-pointer"
                    >
                      Remove cover
                    </button>
                  )}
                </div>

                <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3">
                  <div className="w-20 h-16 rounded-xl overflow-hidden bg-slate-100 border border-slate-200 shrink-0 flex items-center justify-center shadow-xs">
                    {eventCoverUrl ? (
                      <img
                        src={eventCoverUrl}
                        alt="Event Cover"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <ImageIcon className="w-5 h-5 text-slate-300" />
                    )}
                  </div>

                  <div className="flex-1 w-full flex flex-col sm:flex-row gap-2">
                    <label className="px-3.5 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white font-semibold cursor-pointer flex items-center justify-center gap-1.5 transition-all shadow-xs shrink-0">
                      {eventCoverUploading ? (
                        <>
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                          <span>Uploading...</span>
                        </>
                      ) : (
                        <>
                          <Upload className="w-3.5 h-3.5" />
                          <span>Upload from Device</span>
                        </>
                      )}
                      <input
                        type="file"
                        accept="image/*"
                        disabled={eventCoverUploading}
                        onChange={handleEventCoverUpload}
                        className="hidden"
                      />
                    </label>
                    <input
                      type="text"
                      placeholder="Or paste cover image link (optional)"
                      value={eventCoverUrl}
                      onChange={e => setEventCoverUrl(e.target.value)}
                      className="flex-1 px-3 py-2 rounded-xl liquid-glass-input text-slate-800 text-xs"
                    />
                  </div>
                </div>
              </div>

              {/* Main Site Visibility & Search by Face Checkboxes */}
              <div className="flex flex-col gap-2 pt-1">
                <label className="flex items-center gap-2 cursor-pointer select-none text-xs text-slate-700 font-medium">
                  <input
                    type="checkbox"
                    checked={eventShowOnMainSite}
                    onChange={e => setEventShowOnMainSite(e.target.checked)}
                    className="w-4 h-4 text-violet-600 rounded border-slate-300 focus:ring-violet-500 cursor-pointer"
                  />
                  <span>Also show this event on the main website homepage</span>
                </label>
              </div>
              {/* Collapsible About / Lead Artist / Team Members Section */}
              <div className="p-3.5 rounded-2xl bg-white/40 border border-slate-200/80 space-y-3">
                <div className="w-full flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-left">
                    <User className="w-3.5 h-3.5 text-violet-600" />
                    <span className="font-bold text-xs text-slate-800">
                      About Event &amp; Production Team Page
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const next = !eventAboutEnabled;
                      setEventAboutEnabled(next);
                      setIsAboutSectionExpanded(next);
                    }}
                    className={`px-3 py-1 rounded-xl border text-xs font-bold cursor-pointer transition-colors shrink-0 ${
                      eventAboutEnabled
                        ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                        : 'bg-slate-100 border-slate-200 text-slate-600'
                    }`}
                  >
                    {eventAboutEnabled ? 'ON (Enabled)' : 'OFF'}
                  </button>
                </div>

                {eventAboutEnabled && (
                  <div className="space-y-3.5 pt-2 border-t border-slate-100">
                    {/* One-Click Tick to Use Album's Main Person, Team & Story */}
                    {targetAlb.aboutAlbum && (targetAlb.aboutAlbum.mainPersonName || targetAlb.aboutAlbum.description || (targetAlb.aboutAlbum.teamMembers && targetAlb.aboutAlbum.teamMembers.length > 0)) && (
                      <div className="p-3 rounded-2xl bg-gradient-to-r from-violet-50 via-purple-50/60 to-white border border-violet-200/90 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs">
                        <label className="flex items-center gap-2.5 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={useSameAsAlbumAbout}
                            onChange={e => {
                              const checked = e.target.checked;
                              setUseSameAsAlbumAbout(checked);
                              if (checked && targetAlb.aboutAlbum) {
                                setAboutMainPersonName(targetAlb.aboutAlbum.mainPersonName || '');
                                setAboutMainPersonPhoto(targetAlb.aboutAlbum.mainPersonPhoto || '');
                                setAboutMainPersonTitle(targetAlb.aboutAlbum.mainPersonTitle || '');
                                setAboutDescription(targetAlb.aboutAlbum.description || '');
                                setAboutTeamMembers(targetAlb.aboutAlbum.teamMembers ? targetAlb.aboutAlbum.teamMembers.map((t: any) => ({ ...t, role: t.role || '' })) : []);
                                setIsEventLeadPersonOpen(Boolean(targetAlb.aboutAlbum.mainPersonName || targetAlb.aboutAlbum.mainPersonPhoto));
                                showNotificationToast('Applied Album About details (Main Person, Team & Story)!', 'success');
                              }
                            }}
                            className="w-4 h-4 rounded text-violet-600 focus:ring-violet-500 border-slate-300 cursor-pointer accent-violet-600"
                          />
                          <div className="text-xs">
                            <span className="font-bold text-violet-950 block">
                              Same as Album About (Tick to use Album's Main Person, Story & Team)
                            </span>
                            <span className="text-[11px] text-violet-700 block">
                              Uses "{targetAlb.aboutAlbum.mainPersonName || 'Lead Person'}" and team members from "{targetAlb.title}".
                            </span>
                          </div>
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            if (targetAlb.aboutAlbum) {
                              setAboutMainPersonName(targetAlb.aboutAlbum.mainPersonName || '');
                              setAboutMainPersonPhoto(targetAlb.aboutAlbum.mainPersonPhoto || '');
                              setAboutMainPersonTitle(targetAlb.aboutAlbum.mainPersonTitle || '');
                              setAboutDescription(targetAlb.aboutAlbum.description || '');
                              setAboutTeamMembers(targetAlb.aboutAlbum.teamMembers ? targetAlb.aboutAlbum.teamMembers.map((t: any) => ({ ...t, role: t.role || '' })) : []);
                              setIsEventLeadPersonOpen(Boolean(targetAlb.aboutAlbum.mainPersonName || targetAlb.aboutAlbum.mainPersonPhoto));
                              setUseSameAsAlbumAbout(true);
                              showNotificationToast('Copied Album About details!', 'success');
                            }
                          }}
                          className="px-2.5 py-1 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-[11px] font-semibold shrink-0 cursor-pointer transition-colors shadow-2xs self-start sm:self-auto"
                        >
                          Copy Album About
                        </button>
                      </div>
                    )}

                    {/* 1. Event Story / Notes (Entered ONCE for entire event, not per person!) */}
                    <div className="space-y-1.5 p-3.5 rounded-2xl bg-white/80 border border-slate-200/80 shadow-2xs">
                      <div className="flex items-center justify-between">
                        <label className="font-bold text-xs text-slate-800 flex items-center gap-1.5">
                          <Award className="w-3.5 h-3.5 text-violet-600" />
                          <span>1. Event Story / Notes (Applied once for this event)</span>
                        </label>
                        <span className="text-[10px] text-slate-500 font-medium">Entered once, not per person</span>
                      </div>
                      <textarea
                        rows={3}
                        placeholder="Write the event story, production notes, aesthetic details, or welcoming message..."
                        value={aboutDescription}
                        onChange={e => setAboutDescription(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl liquid-glass-input text-slate-800 text-xs resize-none"
                      />
                    </div>

                    {/* 2. Lead Person & Team (Optional) */}
                    <div className="space-y-3 pt-2 border-t border-slate-100">
                      <div className="flex items-center justify-between">
                        <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                          <User className="w-3.5 h-3.5 text-violet-600" />
                          <span>2. Lead Person & Team (Optional)</span>
                        </h4>
                      </div>

                      {/* A) Lead / Main Person */}
                      {(!isEventLeadPersonOpen && !aboutMainPersonName && !aboutMainPersonPhoto) ? (
                        <button
                          type="button"
                          onClick={() => setIsEventLeadPersonOpen(true)}
                          className="w-full py-2.5 px-3 rounded-xl border border-dashed border-violet-300 bg-violet-50/50 hover:bg-violet-100/60 text-violet-800 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer transition-all shadow-2xs"
                        >
                          <Plus className="w-4 h-4 text-violet-600" />
                          <span>Add Lead / Main Person (e.g. Lead Photographer, Host, Groom/Bride)</span>
                        </button>
                      ) : (
                        <div className="p-3.5 rounded-2xl bg-white/90 border border-violet-200/80 shadow-2xs space-y-2.5">
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-1.5">
                              <Sparkles className="w-3.5 h-3.5 text-violet-600" />
                              <span className="text-xs font-bold text-slate-800">Lead / Main Person</span>
                              <span className="text-[10px] text-slate-400">(Top of About Event)</span>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setAboutMainPersonName('');
                                setAboutMainPersonPhoto('');
                                setAboutMainPersonTitle('');
                                setIsEventLeadPersonOpen(false);
                              }}
                              className="text-[11px] font-semibold text-rose-600 hover:text-rose-700 flex items-center gap-1 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>Remove Lead Person</span>
                            </button>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            <div>
                              <label className="text-[11px] font-semibold text-slate-700">Lead Name</label>
                              <input
                                type="text"
                                placeholder="e.g. Lead Photographer / Host"
                                value={aboutMainPersonName}
                                onChange={e => setAboutMainPersonName(e.target.value)}
                                className="w-full px-3 py-1.5 rounded-lg liquid-glass-input text-slate-800 text-xs mt-0.5"
                              />
                            </div>
                            <div>
                              <label className="text-[11px] font-semibold text-slate-700">Role / Title</label>
                              <input
                                type="text"
                                placeholder="e.g. Principal Cinematographer"
                                value={aboutMainPersonTitle}
                                onChange={e => setAboutMainPersonTitle(e.target.value)}
                                className="w-full px-3 py-1.5 rounded-lg liquid-glass-input text-slate-800 text-xs mt-0.5"
                              />
                            </div>
                          </div>

                          <div>
                            <label className="text-[11px] font-semibold text-slate-700">Portrait Photo URL / Upload</label>
                            <div className="flex items-center gap-1.5 mt-0.5">
                              <input
                                type="text"
                                placeholder="https://..."
                                value={aboutMainPersonPhoto}
                                onChange={e => setAboutMainPersonPhoto(e.target.value)}
                                className="flex-1 px-3 py-1.5 rounded-lg liquid-glass-input text-slate-800 text-xs"
                              />
                              <label className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-50 text-slate-800 border border-slate-200 text-xs font-semibold cursor-pointer shrink-0 shadow-2xs">
                                <span>{aboutMainPersonUploading ? '...' : 'Upload'}</span>
                                <input
                                  type="file"
                                  accept="image/*"
                                  disabled={aboutMainPersonUploading}
                                  onChange={handleMainPersonPhotoUpload}
                                  className="hidden"
                                />
                              </label>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* B) Team Members */}
                      <div className="space-y-2 pt-1 border-t border-slate-100">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <label className="font-bold text-xs text-slate-800 flex items-center gap-1.5">
                              <Users className="w-3.5 h-3.5 text-violet-600" />
                              <span>Core Team Members ({aboutTeamMembers.length}/5)</span>
                            </label>
                            <button
                              type="button"
                              onClick={() => setEventTeamEnabled(prev => !prev)}
                              className={`px-2.5 py-0.5 rounded-lg border text-[11px] font-bold cursor-pointer transition-colors ${
                                eventTeamEnabled
                                  ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
                                  : 'bg-slate-100 border-slate-200 text-slate-500'
                              }`}
                            >
                              {eventTeamEnabled ? 'ON' : 'OFF'}
                            </button>
                          </div>
                          {eventTeamEnabled && aboutTeamMembers.length < 5 && (
                            <button
                              type="button"
                              onClick={() =>
                                setAboutTeamMembers(prev => [
                                  ...prev,
                                  { id: `team-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`, name: '', role: '', photoUrl: '' },
                                ])
                              }
                              className="px-2.5 py-1 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors shadow-2xs"
                            >
                              <Plus className="w-3 h-3" />
                              <span>Add Member ({aboutTeamMembers.length}/5)</span>
                            </button>
                          )}
                        </div>

                        {eventTeamEnabled && (
                        aboutTeamMembers.length === 0 ? (
                          <div className="p-3.5 rounded-xl border border-dashed border-slate-200 bg-slate-50/50 text-center">
                            <p className="text-xs text-slate-400 mb-2">No team members added yet (optional, up to 4).</p>
                            <button
                              type="button"
                              onClick={() =>
                                setAboutTeamMembers([
                                  { id: `team-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`, name: '', role: '', photoUrl: '' },
                                ])
                              }
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-violet-100 hover:bg-violet-200 text-violet-800 text-xs font-semibold cursor-pointer transition-colors shadow-2xs"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>+ Add Team Member</span>
                            </button>
                          </div>
                        ) : (
                          <div className="space-y-2">
                            {aboutTeamMembers.map((member, idx) => (
                              <div
                                key={member.id || idx}
                                className="p-2.5 rounded-xl bg-white/80 border border-slate-200/70 flex flex-col sm:flex-row items-center gap-2"
                              >
                                <div className="w-9 h-9 rounded-full overflow-hidden shrink-0 bg-slate-100 border border-slate-200 shadow-xs">
                                  {member.photoUrl ? (
                                    <img src={member.photoUrl} alt="Team" className="w-full h-full object-cover" />
                                  ) : (
                                    <Users className="w-3.5 h-3.5 text-slate-400 m-auto mt-2.5" />
                                  )}
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 flex-1 w-full">
                                  <input
                                    type="text"
                                    placeholder="Name"
                                    value={member.name}
                                    onChange={e => {
                                      const updated = [...aboutTeamMembers];
                                      updated[idx].name = e.target.value;
                                      setAboutTeamMembers(updated);
                                    }}
                                    className="px-2.5 py-1.5 rounded-lg liquid-glass-input text-xs text-slate-800"
                                  />
                                  <input
                                    type="text"
                                    placeholder="Role / Title"
                                    value={member.role}
                                    onChange={e => {
                                      const updated = [...aboutTeamMembers];
                                      updated[idx].role = e.target.value;
                                      setAboutTeamMembers(updated);
                                    }}
                                    className="px-2.5 py-1.5 rounded-lg liquid-glass-input text-xs text-slate-800"
                                  />
                                  <div className="flex items-center gap-1">
                                    <input
                                      type="text"
                                      placeholder="Photo URL"
                                      value={member.photoUrl}
                                      onChange={e => {
                                        const updated = [...aboutTeamMembers];
                                        updated[idx].photoUrl = e.target.value;
                                        setAboutTeamMembers(updated);
                                      }}
                                      className="flex-1 px-2.5 py-1.5 rounded-lg liquid-glass-input text-xs text-slate-800"
                                    />
                                    <label className="px-2 py-1.5 rounded-lg bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-[10px] font-semibold cursor-pointer shrink-0">
                                      <span>{teamMemberUploadingIndex === idx ? '...' : 'Upload'}</span>
                                      <input
                                        type="file"
                                        accept="image/*"
                                        disabled={teamMemberUploadingIndex === idx}
                                        onChange={e => handleTeamMemberPhotoUpload(idx, e)}
                                        className="hidden"
                                      />
                                    </label>
                                  </div>
                                </div>

                                <button
                                  type="button"
                                  onClick={() => setAboutTeamMembers(prev => prev.filter((_, i) => i !== idx))}
                                  className="p-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 cursor-pointer shrink-0"
                                  title="Remove team member"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ))}
                          </div>
                        )
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Action Buttons */}
              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={handleCloseAlbumEventModal}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-700 text-xs font-semibold hover:bg-slate-100 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={eventCoverUploading}
                  className="px-5 py-2 rounded-xl bg-gradient-to-r from-violet-600 to-purple-600 hover:from-violet-700 hover:to-purple-700 text-white text-xs font-bold shadow-md shadow-violet-500/20 flex items-center gap-2 cursor-pointer transition-all disabled:opacity-50"
                >
                  <Plus className="w-4 h-4" />
                  <span>
                    {eventCoverUploading
                      ? 'Uploading Cover...'
                      : albumEventModalTarget.editingEvent
                        ? 'Update Event in Album'
                        : 'Save Event to Album'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
        );
      })()}

      {/* Universal Permanent Delete Confirmation Modal (Replaces browser window.confirm) */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-md animate-fade-in">
          <div className="liquid-glass-card rounded-3xl p-6 sm:p-7 max-w-md w-full space-y-4 shadow-2xl border border-white">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-display font-bold text-base text-slate-900">
                  Confirm Permanent Deletion
                </h3>
                <p className="text-xs text-slate-500">
                  This database and storage action cannot be undone.
                </p>
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-rose-50/90 border border-rose-200/90 text-xs text-rose-900 space-y-1">
              <p className="font-semibold text-slate-900">
                {deleteTarget.type === 'photo' && `Delete Photo: "${deleteTarget.title}"?`}
                {deleteTarget.type === 'event' && `Delete Event: "${deleteTarget.title}"?`}
                {deleteTarget.type === 'album_event' && `Delete Event "${deleteTarget.title}" from Album?`}
                {deleteTarget.type === 'album' && `Delete Album: "${deleteTarget.title}"?`}
                {deleteTarget.type === 'link_gallery' && `Delete Link Gallery: "${deleteTarget.title}"?`}
                {deleteTarget.type === 'user' && `Delete Staff Account: "${deleteTarget.title}"?`}
                {deleteTarget.type === 'message' && `Delete Message: "${deleteTarget.title}"?`}
              </p>
              <p className="text-[11px] text-rose-700">
                {deleteTarget.type === 'photo' && 'This permanently removes the photo from the database and deletes the file from Cloudflare R2 storage.'}
                {deleteTarget.type === 'event' && 'This permanently deletes the event and all associated photos from database and Cloudflare R2 storage.'}
                {deleteTarget.type === 'album_event' && `This will permanently delete ONLY this specific event ("${deleteTarget.title}") and its photos from the database and Cloudflare R2. The album and any other events inside it remain completely safe and untouched.`}
                {deleteTarget.type === 'album' && `This permanently deletes the album "${deleteTarget.title}", all events inside this album, and all their photos from the database and Cloudflare R2 storage.`}
                {deleteTarget.type === 'link_gallery' && `This permanently terminates the link gallery, deletes all its data from the database, and deletes files from Cloudflare R2.`}
                {deleteTarget.type === 'user' && 'This staff member will immediately lose access to log in or upload event photos.'}
                {deleteTarget.type === 'message' && 'This contact inquiry will be permanently deleted from the database.'}
              </p>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={deleteInProgress}
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-xl bg-white/80 hover:bg-white text-slate-700 text-xs font-semibold border border-white cursor-pointer shadow-2xs"
              >
                Cancel
              </button>
              <button
                type="button"
                id="confirm-delete-action-btn"
                disabled={deleteInProgress}
                onClick={confirmExecuteDelete}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold shadow-md flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
              >
                {deleteInProgress ? (
                  <>
                    <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    <span>Deleting...</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete Permanently</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Sticky Floating Face Indexing Progress + Cancel Bar */}
      {scanningFaceTargetId && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 w-[94vw] max-w-lg animate-fade-in">
          <div className="px-4 py-3 rounded-2xl bg-slate-900/95 backdrop-blur-xl text-white border border-indigo-400/35 shadow-2xl flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-indigo-500/25 border border-indigo-400/30 flex items-center justify-center shrink-0">
                <ScanFace className="w-4 h-4 text-indigo-300 animate-pulse" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-white truncate">
                  {scanningFaceTitle || 'Face Indexing'}
                </p>
                <p className="text-[11px] text-indigo-200 font-mono truncate">
                  {faceScanProgressText || 'Indexing faces...'}
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={faceScanCancelling}
              onClick={handleCancelFaceScan}
              className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 active:scale-95 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0 shadow-md disabled:opacity-50 transition-all"
            >
              <XCircle className="w-3.5 h-3.5" />
              <span>{faceScanCancelling ? 'Stopping...' : 'Cancel'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Admin Notification Toast */}
      {adminToast && (
        <div className="fixed bottom-6 right-6 z-50 max-w-sm pointer-events-none animate-fade-in">
          <div
            className={`px-4 py-3 rounded-2xl shadow-xl backdrop-blur-xl border text-xs sm:text-sm font-semibold flex items-center gap-2.5 ${
              adminToast.type === 'error'
                ? 'bg-rose-900/90 text-white border-rose-400/30 shadow-[0_10px_30px_rgba(225,29,72,0.35)]'
                : 'bg-slate-900/90 text-white border-white/20 shadow-[0_10px_30px_rgba(15,23,42,0.35)]'
            }`}
          >
            {adminToast.type === 'error' ? (
              <AlertCircle className="w-4 h-4 text-rose-300 shrink-0" />
            ) : (
              <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0" />
            )}
            <span>{adminToast.text}</span>
          </div>
        </div>
      )}
      {/* Universal Standee QR Code Card Modal */}
      {qrModalData && (
        <QRCodeModal
          isOpen={qrModalData.isOpen}
          onClose={() => setQrModalData(null)}
          title={qrModalData.title}
          subtitle={qrModalData.subtitle}
          shareUrl={qrModalData.shareUrl}
          categoryName={qrModalData.categoryName}
          coverImageUrl={qrModalData.coverImageUrl}
        />
      )}
        </div>
      </div>
    </div>
  );
};
