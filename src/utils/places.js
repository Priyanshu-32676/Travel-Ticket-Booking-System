// Suggestions while typing a city. A free text field stays a free text field: every other place can be typed as well.
export const PLACES = ['Agartala', 'Agra', 'Ahmedabad', 'Aizawl', 'Ajmer', 'Amritsar', 'Ayodhya', 'Bagdogra', 'Bengaluru', 'Bhopal', 'Bhubaneswar', 'Bikaner', 'Bilaspur', 'Chandigarh', 'Chennai', 'Coimbatore', 'Cuttack', 'Darjeeling', 'Dehradun', 'Delhi', 'Dhanbad', 'Dibrugarh', 'Dimapur', 'Ernakulam', 'Gaya', 'Goa', 'Gorakhpur', 'Guntur', 'Guwahati', 'Gwalior', 'Haridwar', 'Howrah', 'Hubballi', 'Hyderabad', 'Imphal', 'Indore', 'Itanagar', 'Jabalpur', 'Jaipur', 'Jaisalmer', 'Jammu', 'Jamshedpur', 'Jhansi', 'Jodhpur', 'Kanniyakumari', 'Kanpur', 'Katra', 'Khajuraho', 'Kochi', 'Kolkata', 'Kota', 'Kozhikode', 'Leh', 'Lucknow', 'Ludhiana', 'Madurai', 'Mangaluru', 'Mathura', 'Mumbai', 'Muzaffarpur', 'Mysuru', 'Nagpur', 'Nashik', 'Nellore', 'New Delhi', 'Patna', 'Port Blair', 'Prayagraj', 'Puducherry', 'Pune', 'Puri', 'Raipur', 'Rajahmundry', 'Rajkot', 'Rameswaram', 'Ranchi', 'Rishikesh', 'Rourkela', 'Secunderabad', 'Shillong', 'Shimla', 'Shirdi', 'Siliguri', 'Silchar', 'Srinagar', 'Surat', 'Thiruvananthapuram', 'Tiruchirappalli', 'Tirupati', 'Udaipur', 'Ujjain', 'Vadodara', 'Varanasi', 'Vijayawada', 'Visakhapatnam', 'Warangal'];

// The last routes of this person on this device. No names, no dates of others: only from, to and the kind of ticket.
const key = (user) => `ticket_recent_${user || 'anon'}`;
export function getRecentRoutes(user) {
  try { const list = JSON.parse(localStorage.getItem(key(user))); return Array.isArray(list) ? list.filter((r) => r?.from && r?.to).slice(0, 4) : []; } catch { return []; }
}
export function addRecentRoute(user, { type, from, to }) {
  const same = (r) => r.type === type && r.from.toLowerCase() === from.toLowerCase() && r.to.toLowerCase() === to.toLowerCase();
  try { localStorage.setItem(key(user), JSON.stringify([{ type, from, to }, ...getRecentRoutes(user).filter((r) => !same(r))].slice(0, 4))); } catch { /* storage is full or blocked */ }
}
export function clearRecentRoutes(user) { try { localStorage.removeItem(key(user)); } catch { /* nothing to clear */ } }

// Quick dates next to the calendar field, from today in India.
export function quickDates(today) {
  const plus = (n) => { const d = new Date(`${today}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d; };
  const iso = (d) => d.toISOString().slice(0, 10);
  const saturday = (6 - plus(0).getUTCDay() + 7) % 7;
  const list = [['Today', today], ['Tomorrow', iso(plus(1))], ...(saturday > 1 ? [['Saturday', iso(plus(saturday))]] : []), ['In a week', iso(plus(7))]];
  return list;
}
