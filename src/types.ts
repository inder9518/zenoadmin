export interface TeamMember {
  id: string;
  name: string;
  role?: string;
  photoUrl: string;
}

export interface EventAboutInfo {
  mainPersonName?: string;
  mainPersonPhoto?: string;
  mainPersonTitle?: string;
  teamMembers?: TeamMember[]; // max 5
  description?: string;
}

export interface AlbumPhotographer {
  name: string;
  photoUrl: string;
  title?: string;
  bio?: string;
  instagram?: string;
  phone?: string;
  email?: string;
}

export interface AlbumItem {
  id: string;
  title: string;
  coverImage: string;
  description?: string;
  date?: string;
  createdAt: string;
  updatedAt?: string;
  eventIds?: string[];
  aliasIds?: string[]; // Backwards-compatible legacy IDs or alternate slugs
  aboutAlbum?: EventAboutInfo; // About info: 1 Main Person, 4 Team Members, Story
  photographer?: AlbumPhotographer; // Album-specific Photographer Profile with Big Portrait
  faceSearchEnabled?: boolean;
  order?: number;
}

export interface EventItem {
  id: string;
  albumId?: string; // Foreign key linking to AlbumItem.id (if created within an album)
  title: string;
  description: string;
  date: string;
  location?: string;
  coverImage: string;
  featured?: boolean;
  aboutEvent?: EventAboutInfo;
  showOnMainSite?: boolean;
  faceSearchEnabled?: boolean;
  indexedFacesCount?: number;
  createdAt?: string;
  updatedAt?: string;
  timestamp?: number;
  order?: number;
  photoCount?: number;
}

export interface PhotoFaceRecord {
  photoId: string;
  eventId: string;
  descriptors: number[][];
}

export interface PhotoItem {
  id: string;
  eventId: string; // Foreign key linking to EventItem.id
  title: string;
  description?: string;
  url: string;
  thumbnailUrl?: string;
  previewUrl?: string; // High-speed WebP preview (~350KB) for instant crystal-clear modal view
  storageKey?: string;
  aspectRatio?: 'tall' | 'wide' | 'square';
  cameraInfo?: string;
  dateAdded: string;
  createdAt?: string;
  updatedAt?: string;
  timestamp?: number;
  featured?: boolean;
  isR2Linked?: boolean; // When true, photo was imported/linked from R2 folder link - NEVER delete from R2 bucket when deleted from event!
  source?: 'local_upload' | 'r2_import';
}

export interface AboutProfile {
  name: string;
  role: string;
  tagline: string;
  bio: string;
  philosophy: string;
  portraitUrl: string;
  location: string;
  email: string;
  instagram: string;
  username?: string;
  category?: string;
  followersCount?: string;
  followingCount?: string;
  websiteUrl?: string;
  stats: {
    label: string;
    value: string;
  }[];
  exhibitions?: {
    year: string;
    title: string;
    venue: string;
  }[];
}

export interface ContactMessage {
  id: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  createdAt: string;
  read: boolean;
}

export interface SiteSettings {
  heroPosterUrl?: string;
  siteName: string;
  tagline: string;
  logoUrl?: string;
  logoIcon?: 'camera' | 'sparkles' | 'aperture' | 'image' | 'gem';
  footerText?: string;
  copyrightName?: string;
  contactEmail?: string;
  contactPhone?: string;
  atelierLocation?: string;
  contactHeadline?: string;
  contactDescription?: string;
  contactHours?: string;
  contactPrivacyNote?: string;
  whatsappNumber?: string;
  publicGalleryUrl?: string;
}

export interface R2UploadResponse {
  success: boolean;
  url: string;
  key: string;
  storage: 'cloudflare-r2' | 'demo-local' | 'cloudflare-r2-native' | 'cloudflare-r2-s3';
  message?: string;
  size?: number;
  thumbnailUrl?: string;
  previewUrl?: string;
  thumbKey?: string;
  previewKey?: string;
  originalQuality?: boolean;
}

export interface AppUser {
  id: string;
  username: string; // login identifier
  displayName: string; // e.g. "Rohit Sharma"
  password: string; // password set directly by Admin
  role: 'uploader'; // restricted user: can only select event & upload photos
  notes?: string;
  createdAt: string;
  isActive: boolean;
}

export interface AuthSession {
  role: 'admin' | 'uploader';
  user?: AppUser;
  loginTime: string;
}

export interface SiteReview {
  id?: string;
  rating: number; // 1 to 5
  createdAt: string;
}

export interface LinkGalleryPhoto {
  id: string;
  url: string;
  title?: string;
  thumbnailUrl?: string;
  storageKey?: string;
  aspectRatio?: 'tall' | 'wide' | 'square';
  createdAt?: string;
  originalFileName?: string;
  fileFingerprint?: string;
}

export interface LinkGallery {
  id: string;
  slug: string;
  title: string;
  clientName?: string;
  description?: string;
  coverPhotoUrl?: string;
  photos: LinkGalleryPhoto[];
  createdAt: string;
  updatedAt?: string;
  expiresAt?: string;
  allowDownload?: boolean;
  passcode?: string;
  viewsCount?: number;
  faceSearchEnabled?: boolean;
  indexedFacesCount?: number;
}
