import { Bell, BookCopy, BookMarked, BookOpen, ChartNoAxesCombined, CreditCard, Crown, House, LayoutDashboard, LibraryBig, Mail, Plus, Repeat2, Scale, Settings, ShieldCheck, Sparkles, Users } from 'lucide-react'

export const authPaths = ['/signin', '/signup', '/forgot-password', '/reset-password', '/verify-email', '/onboarding'] as const
export type AuthPath = typeof authPaths[number]
export const listPath = '/account/list-a-book'
export const membershipPath = '/account/membership'
export const rentalHref = (id: string, role?: 'borrower' | 'lender') => `#/account/rentals?id=${encodeURIComponent(id)}${role ? `&view=${role}` : ''}`
export const disputeUrl = (query = '') => `/account/disputes${query ? `?${query}` : ''}`

export const publicRoutes = [
  { path: '/', label: 'Home', icon: House },
  { path: '/marketplace', label: 'Marketplace', icon: LibraryBig },
  { path: '/community', label: 'Community', icon: Users, description: 'Find campus reading circles and meet readers who share your interests.' },
  { path: '/concierge', label: 'AI Concierge', icon: Sparkles, description: 'A place for personalised reading recommendations and book discovery.' },
]
export const accountRoutes = [
  { path: '/account', label: 'Dashboard', icon: LayoutDashboard, description: 'Your reading, borrowing, and lending in one place.' },
  { path: '/account/rentals', label: 'My Rentals', icon: BookOpen, description: 'Manage the books you borrow and lend, from request to return.' },
  { path: '/account/listings', label: 'My Listings', icon: BookCopy, description: 'Manage the books you make available to other readers.' },
  { path: '/account/bookshelf', label: 'My Bookshelf', icon: BookMarked, description: 'Keep your next reads in one place.' },
  { path: '/account/impact', label: 'Personal Impact', icon: Repeat2, description: 'See how your books move through the BookMate community.' },
  { path: '/account/earnings', label: 'Earnings', icon: ChartNoAxesCombined, description: 'Review lending income, settlement statements, and simulated payouts.' },
  { path: '/account/billing', label: 'Billing', icon: CreditCard, description: 'View rental charges, deposit refunds, invoices, and subscription payments.' },
  { path: '/account/membership', label: 'Membership', icon: Crown, description: 'Compare Free, Reader Plus, and Lender Pro, and manage your sandbox plans.' },
  { path: '/account/trust', label: 'Trust Profile', icon: ShieldCheck, description: 'Review rental history, reputation, account verification, and privacy.' },
  { path: '/account/disputes', label: 'Dispute Center', icon: Scale, description: 'File and track a demo rental dispute.' },
  { path: '/account/settings', label: 'Settings', icon: Settings, description: 'A place to manage your account and reading preferences.' },
  { path: '/account/messages', label: 'Messages', icon: Mail, description: 'A place to coordinate book handoffs and talk to other readers.' },
  { path: '/account/notifications', label: 'Notifications', icon: Bell, description: 'A place for rental updates and community announcements.' },
  { path: '/account/list-a-book', label: 'List a Book', icon: Plus, description: 'A place to share a book from your shelf with the community.' },
]
export const adminRoute = { path: '/admin', label: 'Administration', icon: ShieldCheck, description: 'Review the marketplace from the administrator workspace.' }
