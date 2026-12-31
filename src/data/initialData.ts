import { EventItem, PhotoItem, AboutProfile, SiteSettings } from '../types';

export const INITIAL_EVENTS: EventItem[] = [];

export const INITIAL_PHOTOS: PhotoItem[] = [];

export const INITIAL_ABOUT: AboutProfile = {
  name: 'Inderjeet Rao',
  role: 'Event & Fine Art Photography',
  tagline: 'Capturing unforgettable events and timeless memories.',
  bio: 'An independent photography practice founded by photographer Inderjeet Rao in Gurugram. Specializing in luxury event coverage, celebrations, and contemporary photography, capturing moments of profound emotion and aesthetic elegance.',
  philosophy: 'We believe photography is not merely recording an occurrence—it is capturing the emotional aura of the space and people. Every frame is treated with the delicacy of fine-art curation.',
  portraitUrl: 'https://pub-7eb32d9b99b34f4b9365a8ed7624754a.r2.dev/gallery/1790162047841-11016.webp',
  location: 'Gurugram',
  email: 'inderjeetrao544@gmail.com',
  instagram: 'rao_sahab_hr76',
  username: 'rao_sahab_hr76',
  category: 'Photographer / Visual Artist',
  followersCount: '14.8K',
  followingCount: '482',
  websiteUrl: 'https://instagram.com/rao_sahab_hr76',
  stats: [
    { label: 'Original Works Curated', value: '50+' },
    { label: 'Design & Event Awards', value: '14' },
    { label: 'Exclusive Commissions', value: '140+' },
    { label: 'Monographs & Albums', value: '18+' }
  ],
  exhibitions: []
};

export const INITIAL_SETTINGS: SiteSettings = {
  siteName: '',
  tagline: 'Fine Art & Event Photography Studio',
  logoUrl: '',
  logoIcon: 'camera',
  footerText: 'Fine Art & Event Photography Studio',
  copyrightName: '',
  contactEmail: 'inderjeetrao544@gmail.com',
  contactPhone: '9518843849',
  atelierLocation: 'Gurugram',
  contactHeadline: 'Inquire & Connect',
  contactDescription: 'Send a direct message to our studio team regarding event bookings, portrait sessions, or photography inquiries.',
  contactHours: 'Inquiries are reviewed by the studio team daily Monday through Friday.',
  contactPrivacyNote: 'Your inquiry and personal details remain strictly confidential and will never be shared.',
  whatsappNumber: '9518843849',
  publicGalleryUrl: 'https://zenogallery.in',
};
