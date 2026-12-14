export type Review = {
  id: string
  author: string
  rating: number
  date: string
  text: string
}

export type Provider = {
  trades?: string[]
  id: string
  name: string
  job: string
  category: string
  location: string
  distanceKm: number
  rating: number
  reviewCount: number
  portrait?: string
  hours?: string
  price?: number
  priceUnit: import('./pricing.ts').RateUnit
  experienceYears: number
  jobsDone: number
  verified: boolean
  pcc?: boolean
  available: boolean
  description: string
  skills: string[]
  reviews: Review[]
}

export type Category = {
  id: string
  label: string
  icon: string
}

export type Booking = {
  id: string
  providerId: string
  service: string
  date: string
  time: string
  address: string
  amount: number
  status: 'upcoming' | 'in-progress' | 'completed' | 'cancelled'
}

export type Transaction = {
  id: string
  title: string
  date: string
  amount: number
  method: string
}

export const categories: Category[] = [
  { id: 'plumber', label: 'Plumber', icon: 'wrench' },
  { id: 'electrician', label: 'Electrician', icon: 'zap' },
  { id: 'driver', label: 'Driver', icon: 'car' },
  { id: 'cleaning', label: 'Cleaning', icon: 'sparkles' },
  { id: 'carpenter', label: 'Carpenter', icon: 'hammer' },
  { id: 'painting', label: 'Painting', icon: 'paintbrush' },
  { id: 'ac', label: 'AC repair', icon: 'snowflake' },
  { id: 'gardening', label: 'Gardening', icon: 'flower2' },
  { id: 'pest', label: 'Pest control', icon: 'bug' },
  { id: 'moving', label: 'Moving', icon: 'truck' },
  { id: 'computer', label: 'IT support', icon: 'monitor' },
  { id: 'appliances', label: 'Appliances', icon: 'washingMachine' },
  { id: 'cooking', label: 'Cooking', icon: 'cookingPot' },
  { id: 'other', label: 'Other service', icon: 'plus' },
]

export const locations = ['Kochi, Kerala', 'Bengaluru, Karnataka', 'Chennai, Tamil Nadu', 'Mumbai, Maharashtra']

export const providers: Provider[] = [
  {
    id: 'p1', pcc: true,
    name: 'Rahul Menon',
    job: 'Plumber',
    category: 'plumber',
    location: 'Kakkanad, Kochi',
    distanceKm: 1.2,
    rating: 4.8,
    reviewCount: 214,
    price: 350,
    priceUnit: 'hour',
    experienceYears: 9,
    jobsDone: 640,
    verified: true,
    available: true,
    description:
      'Licensed plumber with 9 years of experience in residential and commercial work. I handle leak repairs, pipe fitting, bathroom fittings, water heater installation and drainage cleaning. I carry my own tools and spare parts for most common repairs.',
    skills: ['Leak repair', 'Pipe fitting', 'Water heater', 'Drain cleaning'],
    reviews: [
      { id: 'r1', author: 'Anjali K.', rating: 5, date: 'Nov 28, 2026', text: 'Fixed our kitchen leak within 30 minutes. Very clean and polite.' },
      { id: 'r2', author: 'Vivek S.', rating: 5, date: 'Nov 12, 2026', text: 'Came on time and explained the issue clearly. Fair pricing.' },
      { id: 'r3', author: 'Meera P.', rating: 4, date: 'Oct 30, 2026', text: 'Good work on the bathroom fittings. Slightly delayed but called ahead.' },
    ],
  },
  {
    id: 'p2',
    name: 'Priya Nair',
    job: 'Electrician',
    category: 'electrician',
    location: 'Edappally, Kochi',
    distanceKm: 2.6,
    rating: 4.9,
    reviewCount: 188,
    price: 400,
    priceUnit: 'hour',
    experienceYears: 7,
    jobsDone: 512,
    verified: true,
    available: true,
    description:
      'Certified electrician for home wiring, switchboard repairs, fan and light installation, inverter setup and full safety inspections. Safety first — every job is tested before I leave.',
    skills: ['Wiring', 'Switchboards', 'Inverter setup', 'Safety audit'],
    reviews: [
      { id: 'r1', author: 'Arjun R.', rating: 5, date: 'Dec 2, 2026', text: 'Rewired two rooms neatly. Highly professional.' },
      { id: 'r2', author: 'Fathima N.', rating: 5, date: 'Nov 19, 2026', text: 'Quick diagnosis of a tripping breaker. Will book again.' },
    ],
  },
  {
    id: 'p3',
    name: 'Suresh Kumar',
    job: 'Driver',
    category: 'driver',
    location: 'Vyttila, Kochi',
    distanceKm: 3.4,
    rating: 4.6,
    reviewCount: 96,
    price: 250,
    priceUnit: 'hour',
    experienceYears: 12,
    jobsDone: 1200,
    verified: true,
    available: false,
    description:
      'Experienced personal driver for city trips, outstation travel and airport drops. Comfortable with manual and automatic cars. Clean driving record and fluent in English, Malayalam and Hindi.',
    skills: ['City driving', 'Outstation', 'Airport drop', 'Automatic & manual'],
    reviews: [
      { id: 'r1', author: 'Thomas J.', rating: 5, date: 'Nov 22, 2026', text: 'Safe and punctual driver for our family trip.' },
      { id: 'r2', author: 'Lakshmi V.', rating: 4, date: 'Oct 15, 2026', text: 'Smooth airport drop at 4am. Recommended.' },
    ],
  },
  {
    id: 'p4', pcc: true,
    name: 'Divya Thomas',
    job: 'Cleaning Staff',
    category: 'cleaning',
    location: 'Palarivattom, Kochi',
    distanceKm: 1.9,
    rating: 4.7,
    reviewCount: 143,
    price: 600,
    priceUnit: 'hour',
    experienceYears: 5,
    jobsDone: 430,
    verified: true,
    available: true,
    description:
      'Deep home cleaning, kitchen and bathroom sanitisation, sofa shampooing and move-in / move-out cleaning. I bring eco-friendly supplies and equipment.',
    skills: ['Deep cleaning', 'Kitchen', 'Bathroom', 'Sofa shampoo'],
    reviews: [
      { id: 'r1', author: 'Neha M.', rating: 5, date: 'Dec 5, 2026', text: 'House looks brand new. Extremely thorough.' },
      { id: 'r2', author: 'Rohit G.', rating: 4, date: 'Nov 8, 2026', text: 'Great job on the kitchen. Took a bit longer than expected.' },
    ],
  },
  {
    id: 'p5',
    name: 'Abdul Rasheed',
    job: 'Carpenter',
    category: 'carpenter',
    location: 'Kaloor, Kochi',
    distanceKm: 4.1,
    rating: 4.5,
    reviewCount: 72,
    price: 500,
    priceUnit: 'hour',
    experienceYears: 15,
    jobsDone: 820,
    verified: false,
    available: true,
    description:
      'Furniture repair, door and window fixing, modular kitchen assembly and custom woodwork. 15 years of hands-on carpentry experience.',
    skills: ['Furniture repair', 'Doors & windows', 'Assembly', 'Custom work'],
    reviews: [
      { id: 'r1', author: 'Sanjay B.', rating: 5, date: 'Nov 25, 2026', text: 'Assembled our wardrobe perfectly.' },
    ],
  },
]

export const bookings: Booking[] = [
  { id: 'b1', providerId: 'p2', service: 'Switchboard repair', date: 'Dec 15, 2026', time: '10:00 AM', address: 'Flat 4B, Skyline Apts, Kakkanad', amount: 400, status: 'upcoming' },
  { id: 'b2', providerId: 'p4', service: 'Deep home cleaning', date: 'Dec 13, 2026', time: '02:00 PM', address: 'Flat 4B, Skyline Apts, Kakkanad', amount: 600, status: 'in-progress' },
  { id: 'b3', providerId: 'p1', service: 'Kitchen sink leak', date: 'Nov 28, 2026', time: '11:30 AM', address: 'Flat 4B, Skyline Apts, Kakkanad', amount: 350, status: 'completed' },
  { id: 'b4', providerId: 'p3', service: 'Airport drop', date: 'Nov 10, 2026', time: '04:00 AM', address: 'Cochin International Airport', amount: 750, status: 'completed' },
  { id: 'b5', providerId: 'p5', service: 'Door hinge fix', date: 'Oct 22, 2026', time: '05:00 PM', address: 'Flat 4B, Skyline Apts, Kakkanad', amount: 500, status: 'cancelled' },
]

export const transactions: Transaction[] = [
  { id: 't1', title: 'Rahul Menon · Plumbing', date: 'Nov 28, 2026', amount: 350, method: 'UPI' },
  { id: 't2', title: 'Suresh Kumar · Driver', date: 'Nov 10, 2026', amount: 750, method: 'Card' },
  { id: 't3', title: 'Divya Thomas · Cleaning', date: 'Oct 5, 2026', amount: 600, method: 'UPI' },
]

export const notifications = [
  { id: 'n1', title: 'Booking confirmed', body: 'Priya Nair will arrive on Dec 15 at 10:00 AM.', time: '2h ago' },
  { id: 'n2', title: 'Cleaning in progress', body: 'Divya Thomas has started your deep cleaning.', time: '4h ago' },
  { id: 'n3', title: 'Weekend offer', body: 'Flat 20% off on all electrical work this weekend.', time: '1d ago' },
]

export function getInitials(name: string) {
  return name
    .split(' ')
    .map((part) => part[0])
    .slice(0, 2)
    .join('')
    .toUpperCase()
}

export function formatPrice(amount: number) {
  return `₹${amount.toLocaleString('en-IN')}`
}
