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
  account_holder_name: z.string().trim().max(60, 'Account holder name is too long').optional(),
  // Payments v2 — admin WhatsApp Cloud API notification target + withdrawal limits.
  admin_whatsapp_number: z
    .string()
    .trim()
    .regex(/^\d{10,15}$/, 'Admin WhatsApp number must be 10-15 digits, without + or spaces')
    .or(z.literal(''))
    .optional(),
  min_withdrawal: z
    .union([z.coerce.number().int('Minimum withdrawal must be a whole number').min(100, 'Minimum withdrawal is at least PKR 100').max(1_000_000), z.literal('')])
    .optional(),
  max_withdrawal: z
    .union([z.coerce.number().int('Maximum withdrawal must be a whole number').min(100).max(1_000_000), z.literal('')])
    .optional()
});

/* ---------------- Reports ---------------- */

export const reportCreateSchema = z.object({
  reason: z.enum(REPORT_REASONS, { message: 'Please select a reason' }),
  details: z.string().trim().max(500).optional().or(z.literal(''))
});

/* ---------------- Deposits (payments v2) ---------------- */

export const depositSubmitSchema = z.object({
  amount: z.coerce
    .number({ message: 'Amount is required' })
    .int('Amount must be a whole number of PKR')
    .min(100, 'Minimum deposit is PKR 100')
    .max(500_000, 'Deposit cannot exceed PKR 500,000'),
  method: z.enum(['jazzcash', 'easypaisa'], { message: 'Please select a payment method' }),
  sender_name: z
    .string()
    .trim()
    .min(2, 'Enter the account holder / sender name (min 2 characters)')
    .max(80, 'Sender name is too long'),
  trx_ref: z
    .string()
    .trim()
    .min(4, 'Enter the transaction / reference ID (min 4 characters)')
    .max(100, 'Reference is too long')
});

export const depositDecisionSchema = z.object({
  action: z.enum(['approve', 'reject'], { message: 'Action must be approve or reject' }),
  note: z.string().trim().max(300).optional().or(z.literal('')),
  // Approving requires the admin's explicit confirmation that the money was
  // ACTUALLY received in the admin payment account (checked against the
  // receiving account / provider records — never from the screenshot alone).
  confirmedReceived: z.boolean().optional(),
  // Optional fraud marking on rejection (auditable, manual decision only).
  confirmedFraud: z.boolean().optional(),
  // When the decision comes from a WhatsApp review link, the single-use token.
  token: z.string().trim().max(200).optional()
});

/* ---------------- Withdrawals (payments v2) ---------------- */

export const withdrawalCreateSchema = z.object({
  amount: z.coerce
    .number({ message: 'Amount is required' })
    .int('Amount must be a whole number of PKR')
    .min(1, 'Amount must be at least PKR 1')
    .max(1_000_000, 'Amount cannot exceed PKR 1,000,000'),
  method: z.enum(['jazzcash', 'easypaisa'], { message: 'Please select a payment method' }),
  account_number: z
    .string()
    .trim()
    .regex(/^\d{9,15}$/, 'Enter the receiving account number (9-15 digits, no spaces)')
    .max(20),
  account_holder_name: z
    .string()
    .trim()
    .min(2, 'Enter the account holder name (min 2 characters)')
    .max(60, 'Account holder name is too long'),
  instructions: z.string().trim().max(300, 'Instructions are too long').optional().or(z.literal(''))
});

export const withdrawalDecisionSchema = z.object({
  action: z.enum(['approve', 'reject', 'mark_paid'], { message: 'Invalid action' }),
  // Required when marking a withdrawal PAID: the outgoing payment reference.
  payment_reference: z.string().trim().min(4, 'Enter the payment transaction ID (min 4 characters)').max(100).optional(),
  note: z.string().trim().max(300).optional().or(z.literal(''))
});

export const walletAdjustSchema = z.object({
  userId: z.coerce.number().int().positive('Select a user'),
  amount: z.coerce
    .number({ message: 'Amount is required' })
    .int('Amount must be a whole number of PKR')
    .refine((v) => v !== 0, 'Amount cannot be zero'),
  note: z.string().trim().min(3, 'Add a short reason (min 3 characters)').max(300)
});

/* ---------------- Gift cards ---------------- */

export const giftCardCreateSchema = z.object({
  name: z.string().trim().min(3, 'Card name must be at least 3 characters').max(80),
  description: z.string().trim().max(500).optional().or(z.literal('')),
  price: z.coerce
    .number({ message: 'Price is required' })
    .int('Price must be a whole number of PKR')
    .min(0, 'Price cannot be negative')
    .max(5_000_000, 'Price cannot exceed PKR 5,000,000'),
  // Configured reward: PKR credited to the customer's wallet when a code of
  // this card is redeemed (0 = the value is the code itself).
  reward_value: z.coerce
    .number()
    .int('Reward must be a whole number of PKR')
    .min(0, 'Reward cannot be negative')
    .max(5_000_000, 'Reward cannot exceed PKR 5,000,000')
    .optional()
});

export const giftCardUpdateSchema = z.object({
  active: z.boolean().optional(),
  name: z.string().trim().min(3).max(80).optional(),
  description: z.string().trim().max(500).optional().or(z.literal('')),
  price: z.coerce.number().int().min(0).max(5_000_000).optional(),
  reward_value: z.coerce.number().int().min(0).max(5_000_000).optional()
});

export const giftCardCodesSchema = z.object({
  codes: z
    .string()
    .trim()
    .min(3, 'Paste at least one code')
    .max(20_000, 'Too many codes at once (max ~1000 lines)'),
  // Optional expiry applied to the whole batch. Sent as a datetime-local
  // string (YYYY-MM-DDTHH:mm) or ISO string; empty/absent = never expires.
  expires_at: z
    .string()
    .trim()
    .max(40)
    .refine(
      (v) => v === '' || !Number.isNaN(Date.parse(v)),
      'Enter a valid expiry date/time'
    )
    .optional()
    .or(z.literal(''))
});

// Admin code management: enable/disable an individual code. Redeemed codes
// are immutable — their record can never be altered.
export const giftCardCodeManageSchema = z.object({
  codeId: z.coerce.number().int().positive('Select a code'),
  action: z.enum(['disable', 'enable'], { message: 'Action must be disable or enable' })
});

export const giftRedeemSchema = z.object({
  code: z.string().trim().min(3, 'Enter a gift card code').max(120)
});

/* ---------------- Diamond top-up ---------------- */

export const diamondPackageCreateSchema = z.object({
  name: z.string().trim().min(3, 'Package name must be at least 3 characters').max(80),
  diamonds: z.coerce
    .number({ message: 'Diamond amount is required' })
    .int('Diamonds must be a whole number')
    .min(1, 'Diamonds must be at least 1')
    .max(10_000_000, 'Diamonds is too large'),
  price: z.coerce
    .number({ message: 'Price is required' })
    .int('Price must be a whole number of PKR')
    .min(1, 'Price must be at least PKR 1')
    .max(5_000_000, 'Price cannot exceed PKR 5,000,000'),
  sort_order: z.coerce.number().int().min(0).max(9999).optional()
});

export const diamondPackageUpdateSchema = z.object({
  name: z.string().trim().min(3).max(80).optional(),
  diamonds: z.coerce.number().int().min(1).max(10_000_000).optional(),
  price: z.coerce.number().int().min(1).max(5_000_000).optional(),
  active: z.boolean().optional(),
  sort_order: z.coerce.number().int().min(0).max(9999).optional()
});

// Free Fire UIDs are numeric (typically 8-12 digits).
export const topupOrderCreateSchema = z.object({
  packageId: z.coerce.number().int().positive('Select a diamond package'),
  ff_uid: z
    .string()
    .trim()
    .regex(/^\d{6,12}$/, 'Enter the Free Fire account UID (6-12 digits)')
    .max(12),
  ff_nickname: z
    .string()
    .trim()
    // keep whatever the in-game name may contain, but no control characters
    .regex(/^[^\u0000-\u001f\u007f]+$/, 'Enter the Free Fire nickname')
    .min(2, 'Enter the Free Fire nickname (at least 2 characters)')
    .max(30, 'Nickname is too long (30 characters max)'),
  note: z.string().trim().max(200, 'Note is too long').optional().or(z.literal(''))
});

export const topupDecisionSchema = z.object({
  action: z.enum(['complete', 'reject'], { message: 'Action must be complete or reject' }),
  note: z.string().trim().max(300).optional().or(z.literal(''))
});

/* ---------------- Account ---------------- */

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required').max(72),
  newPassword: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(72, 'Password must be at most 72 characters')
    .regex(/[a-zA-Z]/, 'Password must contain at least one letter')
    .regex(/[0-9]/, 'Password must contain at least one number')
});

/** Flatten a ZodError into a single user-friendly message. */
export function firstZodError(error: z.ZodError): string {
  const issue = error.issues[0];
  return issue ? issue.message : 'Invalid input';
}
