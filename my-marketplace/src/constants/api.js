import { ar } from '../i18n/dictionaries.js';
// API Configuration
const API_BASE_URL = import.meta.env.VITE_API_URL || (typeof window === 'undefined' || ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname) ? 'http://localhost:5002/api' : '/api');

export const API_ENDPOINTS = {
  // Auth
  AUTH_REGISTER: `${API_BASE_URL}/auth/register`,
  AUTH_LOGIN: `${API_BASE_URL}/auth/login`,
  AUTH_VERIFY_OTP: `${API_BASE_URL}/auth/verify-otp`,

  // Listings
  LISTINGS: `${API_BASE_URL}/listings`,
  LISTING_DETAIL: (id) => `${API_BASE_URL}/listings/${id}`,
  
  // Brokers
  BROKER_PROFILE: (id) => `${API_BASE_URL}/brokers/${id}`,
  
  // Admin
  ADMIN_REGISTRATIONS: `${API_BASE_URL}/admin/registrations`,
  APPROVE_REGISTRATION: (id) => `${API_BASE_URL}/admin/registrations/${id}/approve`,
  REJECT_REGISTRATION: (id) => `${API_BASE_URL}/admin/registrations/${id}/reject`,
};

export const PROPERTY_TYPES = (translate) => ([
  { value: 'apartment', label: translate('apartment') },
  { value: 'villa', label: translate('villa') },
  { value: 'duplex', label: translate('duplex') },
  { value: 'shop', label: translate('shop') },
  { value: 'office', label: translate('office') },
  { value: 'warehouse', label: translate('warehouse') }
]);

export const PROPERTY_SUBTYPES = {
  apartment: ['furnished', 'unfurnished', 'semi_furnished'],
  villa: ['standalone', 'semi_detached'],
  duplex: ['ground_floor', 'upper_floor'],
  shop: ['street_front', 'inside_mall'],
  office: ['small', 'large'],
  warehouse: ['small', 'large']
};

export const OFFER_TYPES = (translate) => ([
  { value: 'sale', label: translate('forSale') },
  { value: 'rent', label: translate('forRent') }
]);

export const USER_ROLES = (translate) => ([
  { value: 'broker', label: translate('broker') },
  { value: 'seeker', label: translate('propertySeeker') },
  { value: 'admin', label: translate('administration') }
]);

export const CITIES = [
  ar.cairo,
  ar.alexandria,
  ar.giza,
  ar.mansoura,
  ar.tanta,
  ar.asyut,
  ar.sohag,
  ar.qena,
  ar.luxor,
  ar.aswan,
  ar.portSaid,
  ar.ismailia,
  ar.suez,
  ar.sharmElSheikh,
  ar.hurghada,
  ar.marsaMatruh,
  ar.kafrElSheikh,
  ar.damietta,
  ar.beniSuef
];
