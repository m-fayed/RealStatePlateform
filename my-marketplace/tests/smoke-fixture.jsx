import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { AuthContext } from '../src/context/auth';
import Auth from '../src/pages/Auth';
import BrokerContact from '../src/components/BrokerContact';
import { BoostButton } from '../src/pages/BrokerDashboard';
import { CheckoutModal, ListingRefund } from '../src/pages/BuyCredits';
import CreateListingForm from '../src/components/CreateListingForm';
import ListingCard from '../src/components/ListingCard';
import Home from '../src/pages/Home';
import ProtectedRoute from '../src/components/ProtectedRoute';
import { LanguageProvider } from '../src/context/LanguageContext';

export function renderScreen(screen, auth = {}, listingState = {}) {
  const listing = { id: 'listing', broker_id: 'broker', title: 'Smoke Test Apartment', price: 123456, city: 'القاهرة', area: 'وسط البلد', property_type: 'apartment', offer_type: 'sale', images: ['https://example.com/photo.png'], rooms: 2, floor: 0, created_at: '2026-11-16T10:00:00Z' };
  const screens = {
    auth: <Auth />,
    contact: <BrokerContact phone={listingState.phone}>Contact details</BrokerContact>,
    boost: <BoostButton listing={{ ...listing, ...listingState }} onBoost={() => {}} />,
    edit: <CreateListingForm listing={listing} onCancel={() => {}} onSuccess={() => {}} />,
    create: <CreateListingForm onCancel={() => {}} onSuccess={() => {}} />,
    refund: <ListingRefund entry={listingState} />,
    checkout: <CheckoutModal pkg={{ id: 'small', price: 50, credits: 5 }} {...listingState} />,
    card: <ListingCard listing={listing} onClick={() => {}} />,
    filters: <Home />,
    activeFilters: <Home />,
    protected: <ProtectedRoute requiredRole="broker"><p>Protected broker content</p></ProtectedRoute>,
  };
  const route = screen === 'activeFilters' ? '/?city=القاهرة&property_type=villa' : listingState.route || '/';
  return renderToStaticMarkup(<LanguageProvider><MemoryRouter initialEntries={[route]}><AuthContext.Provider value={{ isAuthenticated: false, user: null, loading: false, ...auth }}>{screens[screen]}</AuthContext.Provider></MemoryRouter></LanguageProvider>);
}
