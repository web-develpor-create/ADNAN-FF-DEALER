import { z } from 'zod';

export const RANKS = [
  'Bronze',
  'Silver',
  'Gold',
  'Platinum',
  'Diamond',
  'Mythic',
  'Heroic',
  'Grandmaster'
] as const;

export type Rank = (typeof RANKS)[number];

export const PAYMENT_METHODS = ['JazzCash', 'Easypaisa', 'Bank Transfer', 'Cash', 'Other'] as const;

export const REPORT_REASONS = [
  'Scam or fraud',
  'Wrong information',
  'Stolen account claim',
  'Inappropriate content',
  'Other'
] as const;

/* ---------------- Auth ---------------- */

export const registerSchema = z.object({
  email: z.string().trim().toLowerCase().email('Please enter a valid email address').max(160),
  username: z
    .string()
    .trim()
    .min(3, 'Username must be at least 3 characters')
    .max(20, 'Username must be at most 20 characters')
    .regex(/^[a-zA-Z0-9_]+$/, 'Username can only contain letters, numbers and underscore'),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(72, 'Password must be at most 72 characters')
    .regex(/[a-zA-Z]/, 'Password must contain at least one letter')
    .regex(/[0-9]/, 'Password must contain at least one number'),
  contact: z.string().trim().max(40).optional().or(z.literal(''))
});

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Please enter a valid email address').max(160),
  password: z.string().min(1, 'Password is required').max(72)
});

/* ---------------- Listings ---------------- */

export const listingCreateSchema = z.object({
  listing_type: z.enum(['buy', 'sell'], { message: 'Listing type must be BUY or SELL' }),
  title: z
    .string()
    .trim()
    .min(8, 'Title must be at least 8 characters')
    .max(120, 'Title must be at most 120 characters'),
  price: z.coerce
    .number({ message: 'Price is required' })
    .int('Price must be a whole number of PKR')
    .min(100, 'Price must be at least PKR 100')
    .max(5_000_000, 'Price cannot exceed PKR 5,000,000'),
  account_level: z.coerce
    .number({ message: 'Account level is required' })
    .int('Level must be a whole number')
    .min(1, 'Level must be at least 1')
    .max(200, 'Level cannot exceed 200'),
  rank: z.enum(RANKS, { message: 'Please select a valid rank' }),
  description: z
    .string()
    .trim()
    .min(20, 'Description must be at least 20 characters')
    .max(3000, 'Description must be at most 3000 characters')
});

export const listingUpdateSchema = listingCreateSchema.partial().extend({
  status: z.enum(['published', 'sold', 'removed']).optional()
});

/* ---------------- Chat ---------------- */

export const chatMessageSchema = z.object({
  body: z.string().trim().min(1, 'Message cannot be empty').max(2000, 'Message is too long'),
  customerId: z.number().int().positive().optional()
});

/* ---------------- Payments ---------------- */

export const paymentCreateSchema = z.object({
  listingId: z.number().int().positive().nullable().optional(),
  buyerName: z.string().trim().min(2, 'Buyer name is required').max(80),
  sellerName: z.string().trim().min(2, 'Seller name is required').max(80),
  amount: z.coerce
    .number({ message: 'Amount is required' })
    .int('Amount must be a whole number of PKR')
    .min(1, 'Amount must be at least PKR 1')
    .max(5_000_000, 'Amount cannot exceed PKR 5,000,000'),
  method: z.enum(PAYMENT_METHODS, { message: 'Please select a payment method' }),
  notes: z.string().trim().max(500).optional().or(z.literal(''))
});

export const paymentUpdateSchema = z.object({
  status: z.enum(['pending', 'completed', 'refunded']).optional(),
  notes: z.string().trim().max(500).optional(),
  amount: z.coerce.number().int().min(1).max(5_000_000).optional()
});

/* ---------------- Settings ---------------- */

export const settingsUpdateSchema = z.object({
  site_name: z.string().trim().min(2).max(60).optional(),
  whatsapp_number: z
    .string()
    .trim()
    .regex(/^\d{10,15}$/, 'WhatsApp number must be 10-15 digits, international format without +')
    .optional(),
  contact_email: z.string().trim().email('Enter a valid email').max(160).optional(),
  admin_online: z.enum(['true', 'false']).optional(),
  offline_autoreply: z.string().trim().min(10).max(1000).optional(),
  // Payment account details (Admin Settings → Payment accounts).
  // Empty string clears a value; digits only, 10-15 (covers 03XX… and 923XX…).
  jazzcash_number: z
    .string()
    .trim()
    .regex(/^\d{10,15}$/, 'JazzCash number must be 10-15 digits, without + or spaces')
    .or(z.literal(''))
    .optional(),
  easypaisa_number: z
    .string()
    .trim()
    .regex(/^\d{10,15}$/, 'EasyPaisa number must be 10-15 digits, without + or spaces')
    .or(z.literal(''))
    .optional(),
  account_holder_name: z.string().trim().max(60, 'Account holder name is too long').optional()
});

/* ---------------- Reports ---------------- */

export const reportCreateSchema = z.object({
  reason: z.enum(REPORT_REASONS, { message: 'Please select a reason' }),
  details: z.string().trim().max(500).optional().or(z.literal(''))
});

/** Flatten a ZodError into a single user-friendly message. */
export function firstZodError(error: z.ZodError): string {
  const issue = error.issues[0];
  return issue ? issue.message : 'Invalid input';
}
