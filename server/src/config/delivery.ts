// Cities where delivery is available. To open a new city, add its name here.
const SERVED_CITIES = ['addis ababa', 'addis abeba', 'አዲስ አበባ'];

export const isServedCity = (city: string): boolean =>
  SERVED_CITIES.includes(city.trim().toLowerCase().replace(/\s+/g, ' '));
