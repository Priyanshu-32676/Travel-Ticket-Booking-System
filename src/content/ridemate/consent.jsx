import { LIMITS_SHORT } from './limits';
import { DECLARATIONS } from './version';

const Read = ({ to, children }) => <a href={`/ridemate/policies/${to}`} target="_blank" rel="noreferrer" className="rm-link">{children}</a>;

// What each point says. Nothing is ticked in advance, and the step goes on only with every point.
const POINTS = {
  terms: { label: 'I accept the RideMate terms', text: <><Read to="terms">Terms</Read>, <Read to="user-agreement">User Agreement</Read>, <Read to="community-guidelines">Community Guidelines</Read>, <Read to="limitation-of-liability">Liability</Read></> },
  privacy: { label: 'YatraSetu may check my documents', text: <>They stay private, and I can take this back. <Read to="privacy">Privacy policy</Read></> },
  limited_service: { label: 'I understand what RideMate does not provide', text: <>{LIMITS_SHORT} <Read to="terms">Full list</Read></> },
  driver_agreement: { label: 'I accept the Driver Agreement', text: <>I carry my licence, registration, insurance and pollution certificate, drive carefully and answer for how I drive. <Read to="driver-agreement">Read it</Read></> },
  own_journey: { label: 'I offer seats only in journeys I make anyway', text: <>I pay a share myself, make no profit and never work as a taxi. <Read to="cost-sharing">Cost-sharing</Read></> },
  insurance_duty: { label: 'Insurance is my responsibility', text: <>I ask my insurer whether passengers who share the cost are covered. RideMate gives no insurance. <Read to="insurance">Insurance</Read></> },
  private_vehicle: { label: 'This is a private vehicle that I may use', text: 'It is mine or I have the owner’s written permission. It is not a taxi or a rented vehicle.' },
  planned_journey: { label: 'I planned this journey myself and would make it without passengers', text: <>My licence, registration and insurance are valid. <Read to="driver-agreement">Driver Agreement</Read></> },
  cost_share_only: { label: 'I take only the share shown here', text: <>No profit, no extra money and no taxi work. <Read to="cost-sharing">Cost-sharing</Read></> },
  passenger_agreement: { label: 'I accept the Passenger Agreement', text: <>I am respectful, on time, and wear a seat belt or helmet. <Read to="passenger-agreement">Passenger Agreement</Read>, <Read to="cancellation">Cancellation</Read></> },
  check_vehicle: { label: 'I will check the vehicle and its number plate before I get in', text: 'I will not pay for this ride through any outside link.' },
  payment_rules: { label: 'I have seen the total and accept the payment rules', text: <><Read to="payment-settlement">Payment</Read>, <Read to="refund">Refund</Read>, <Read to="service-fee">Service fee</Read></> },
  true_statement: { label: 'What I write is true, as far as I know', text: <>A false complaint harms others. <Read to="complaints">Complaint policy</Read></> },
};
export const consentPoints = (context) => DECLARATIONS[context].map((key) => ({ key, ...POINTS[key] }));
