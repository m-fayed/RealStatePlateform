import { useFeedbackState } from '../hooks/useFeedbackState';
import { cityLabel } from '../i18n/language';
import { useLanguage } from '../hooks/useLanguage';
import { useState } from 'react';
import { listingsService } from '../services';
import { CITIES } from '../constants/api';
import { ImageDropzone } from './UploadFields';

const PROPERTY_OPTIONS = (translate) => ([
  { value: 'apartment', label: translate('apartment') },
  { value: 'villa', label: translate('villa') },
  { value: 'duplex', label: translate('duplex') },
  { value: 'penthouse', label: translate('penthouse') },
  { value: 'studio', label: translate('studio') },
  { value: 'shop', label: translate('shop') },
  { value: 'office', label: translate('office') },
  { value: 'clinic', label: translate('clinic') },
  { value: 'warehouse', label: translate('warehouse') },
  { value: 'land', label: translate('land') }
]);

function FormSection({ label, children }) {

  return (
    <section>
      <h3 className="eyebrow mb-4">{label}</h3>
      <div className="space-y-4">{children}</div>
    </section>
  );
}

export default function CreateListingForm({ listing, onCancel, onSuccess }) {
  const { t: translate } = useLanguage();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useFeedbackState();
  const [imageUrls, setImageUrls] = useState(listing?.images || []);
  const [formData, setFormData] = useState(() => ({
    title: '',
    description: '',
    city: '',
    area: '',
    property_type: '',
    offer_type: 'sale',
    price: '',
    size_sqm: '',
    rooms: '',
    floor: '',
    ...Object.fromEntries(['title', 'description', 'city', 'area', 'property_type', 'offer_type', 'price', 'size_sqm', 'rooms', 'floor'].filter((key) => listing?.[key] != null).map((key) => [key, listing[key]])),
  }));

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data = {
        ...formData,
        price: Number(formData.price),
        size_sqm: formData.size_sqm !== '' ? Number(formData.size_sqm) : null,
        rooms: formData.rooms !== '' ? Number(formData.rooms) : null,
        floor: formData.floor !== '' ? Number(formData.floor) : null,
        images: imageUrls
      };

      const response = listing ? await listingsService.update(listing.id, data) : await listingsService.create(data);
      if (response.data.success) {
        onSuccess(response.data);
      }
    } catch (err) {
      setError(err.response?.data?.message || translate('couldNotSaveListing'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="card overflow-hidden">
      <div className="flex items-center justify-between gap-4 border-b border-slate-200/70 dark:border-slate-700/70 bg-slate-50/60 dark:bg-slate-950/60 px-6 py-5 sm:px-8">
        <div>
          <h2 className="heading-section">{listing ? translate('editListing') : translate('addANewListing')}</h2>
          <p className="mt-1 text-meta">{translate('newListingsAndEditsAreReviewedBefore')}</p>
        </div>
        <button onClick={onCancel} className="btn-ghost btn-sm" aria-label={translate('close')}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>
      </div>

      <form onSubmit={handleSubmit} className="space-y-8 p-6 sm:p-8">
        {error && (
          <div className="flex items-start gap-2 rounded-xl bg-red-50 dark:bg-red-950 p-3 text-sm text-red-700 dark:text-red-300 ring-1 ring-inset ring-red-200 dark:ring-red-800">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="mt-0.5 shrink-0">
              <circle cx="12" cy="12" r="10" />
              <line x1="12" y1="8" x2="12" y2="12" />
              <line x1="12" y1="16" x2="12.01" y2="16" />
            </svg>
            <span>{error}</span>
          </div>
        )}

        <FormSection label={translate('basicInformation')}>
          <div>
            <label className="label-base">{translate('title')}</label>
            <input
              type="text"
              name="title"
              value={formData.title}
              onChange={handleChange}
              placeholder={translate('exampleLuxury150MApartmentInFifth')}
              required
              className="input-base"
            />
          </div>
          <div>
            <label className="label-base">{translate('description')}</label>
            <textarea
              name="description"
              value={formData.description}
              onChange={handleChange}
              placeholder={translate('describeThePropertyFinishingAmenitiesFeatures')}
              rows="4"
              className="input-base resize-none"
            />
          </div>
        </FormSection>

        <FormSection label={translate('propertyAndOfferType')}>
          <div>
            <label className="label-base">{translate('offerType')}</label>
            <div className="segmented grid-cols-2">
              {[
                { v: 'sale', l: translate('forSale') },
                { v: 'rent', l: translate('forRent') }
              ].map((o) => {
                const active = formData.offer_type === o.v;
                return (
                  <button
                    key={o.v}
                    type="button"
                    onClick={() => setFormData((p) => ({ ...p, offer_type: o.v }))}
                    className={`segmented-item ${active ? 'segmented-item-active' : ''}`}
                  >
                    {o.l}
                  </button>
                );
              })}
            </div>
          </div>
          <div>
            <label className="label-base">{translate('propertyType')}</label>
            <select
              name="property_type"
              value={formData.property_type}
              onChange={handleChange}
              required
              className="input-base"
            >
              <option value="">{translate('selectType')}</option>
              {PROPERTY_OPTIONS(translate).map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          </div>
        </FormSection>

        <FormSection label={translate('location')}>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="label-base">{translate('city')}</label>
              <select
                name="city"
                value={formData.city}
                onChange={handleChange}
                required
                className="input-base"
              >
                <option value="">{translate('selectCity')}</option>
                {CITIES.map((city) => (
                  <option key={city} value={city}>{cityLabel(city)}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="label-base">{translate('neighborhoodArea')}</label>
              <input
                type="text"
                name="area"
                value={formData.area}
                onChange={handleChange}
                placeholder={translate('exampleFifthSettlement')}
                required
                className="input-base"
              />
            </div>
          </div>
        </FormSection>

        <FormSection label={translate('detailsAndPrice')}>
          <div>
            <label className="label-base">{translate('priceEgp')}</label>
            <input
              type="number"
              inputMode="numeric"
              name="price"
              value={formData.price}
              onChange={handleChange}
              placeholder={translate('examplePrice')}
              required
              className="input-base"
            />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="label-base">{translate('areaM')}</label>
              <input
                type="number"
                inputMode="numeric"
                name="size_sqm"
                value={formData.size_sqm}
                onChange={handleChange}
                placeholder={translate('exampleSize')}
                className="input-base"
              />
            </div>
            <div>
              <label className="label-base">{translate('numberOfRooms')}</label>
              <input
                type="number"
                inputMode="numeric"
                name="rooms"
                value={formData.rooms}
                onChange={handleChange}
                placeholder={translate('exampleRooms')}
                className="input-base"
              />
            </div>
            <div>
              <label className="label-base">{translate('floor')}</label>
              <input
                type="number"
                inputMode="numeric"
                name="floor"
                value={formData.floor}
                onChange={handleChange}
                placeholder={translate('exampleFloor')}
                className="input-base"
              />
            </div>
          </div>
        </FormSection>

        <FormSection label={translate('photos')}>
          <ImageDropzone urls={imageUrls} onUrlsChange={setImageUrls} />
        </FormSection>

        {!listing && <p className="text-meta leading-relaxed">{translate('listingCreditPolicy')}</p>}
        <div className="flex flex-col gap-3 border-t border-slate-200/70 dark:border-slate-700/70 pt-6 sm:flex-row">
          <button type="submit" disabled={loading} className="btn-brand btn-lg flex-1">
            {loading ? translate('saving') : listing ? translate('saveChanges') : translate('submitForReview')}
          </button>
          <button type="button" onClick={onCancel} className="btn-secondary btn-lg flex-1"> {translate('cancel')} </button>
        </div>
      </form>
    </div>
  );
}
