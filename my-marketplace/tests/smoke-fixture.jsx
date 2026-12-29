import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { AuthContext } from '../src/context/auth';
import Auth from '../src/pages/Auth';
import BrokerContact from '../src/components/BrokerContact';
import { BoostButton } from '../src/pages/BrokerDashboard';
import CreateListingForm from '../src/components/CreateListingForm';
import ListingCard from '../src/components/ListingCard';
import FilterPanel from '../src/components/FilterPanel';
import ProtectedRoute from '../src/components/ProtectedRoute';
import { LanguageProvider } from '../src/context/LanguageContext';

export function renderScreen(screen, auth = {}, listingState = {}) {
  const listing = { id: 'listing', broker_id: 'broker', title: 'Smoke Test Apartment', price: 123456, city: 'القاهرة', area: 'وسط البلد', property_type: 'apartment', offer_type: 'sale', images: ['https://example.com/photo.png'], rooms: 2, floor: 0, created_at: '2026-11-16T10:00:00Z' };
  const screens = {
    auth: <Auth />,
    contact: <BrokerContact phone={listingState.phone}>Contact details</BrokerContact>,
    boost: <BoostButton listing={{ ...listing, ...listingState }} onBoost={() => {}} />,
    edit: <CreateListingForm listing={listing} onCancel={() => {}} onSuccess={() => {}} />,
    card: <ListingCard listing={listing} onClick={() => {}} />,
    filters: <FilterPanel filters={{ city: '', property_type: '', offer_type: '', min_price: '', max_price: '', sort: 'newest', q: '' }} setFilters={() => {}} />,
    activeFilters: <FilterPanel filters={{ city: 'القاهرة', property_type: 'villa', offer_type: '', min_price: '', max_price: '', sort: 'newest', q: '' }} setFilters={() => {}} />,
    protected: <ProtectedRoute requiredRole="broker"><p>Protected broker content</p></ProtectedRoute>,
  };
  return renderToStaticMarkup(<LanguageProvider><MemoryRouter><AuthContext.Provider value={{ isAuthenticated: false, user: null, loading: false, ...auth }}>{screens[screen]}</AuthContext.Provider></MemoryRouter></LanguageProvider>);
}
