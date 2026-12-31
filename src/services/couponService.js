import { callFunction } from './rideDocumentService';
import { rideRpc } from './rideRpc';

// Coupons and campaigns. Every amount comes from the database; nothing here works out a discount.
export const getOffers = () => rideRpc('get_offers');
export const getBookingOffers = (id) => rideRpc('get_booking_offers', { p_booking_id: id });
const answer = ({ data, error }) => ({ data, error: error || (data?.ok === false ? data.error : null) });
export const applyCoupon = (id, code) => rideRpc('apply_coupon', { p_booking_id: id, p_code: code }).then(answer);
export const removeCoupon = (id) => rideRpc('remove_coupon', { p_booking_id: id }).then(answer);

export const getCoupons = () => rideRpc('get_coupons');
export const saveCoupon = (coupon) => rideRpc('save_coupon', { p: coupon });
export const setCouponActive = (id, on) => rideRpc('set_coupon_active', { p_id: id, p_on: on });
export const getPromotionReport = (from, to) => rideRpc('get_promotion_report', { p_from: from || null, p_to: to || null });
export const getCampaigns = () => rideRpc('get_campaigns');
export const saveCampaign = (campaign) => rideRpc('save_campaign', { p: campaign });
export const deleteCampaign = (id) => rideRpc('delete_campaign', { p_id: id });
export const saveSiteSettings = (site) => rideRpc('save_site_settings', { p: site });
export function uploadCampaignPicture(file) {
  const form = new FormData();
  form.append('asset_type', 'campaign');
  form.append('file', file);
  return callFunction('upload_agency_asset', form);
}
