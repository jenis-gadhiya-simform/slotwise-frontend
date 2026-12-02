/**
 * Money is integer paise in the API (F05): `49900` = ₹499.00, currency INR
 * implied. People type rupees; this converts without floating-point maths.
 */

const inr = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

/** `123456` → `₹1,234.56`. */
export const formatInr = (paise: number): string => inr.format(paise / 100)

/** Rupees as typed: digits with up to two decimals, optional thousands commas. */
export const RUPEES_PATTERN = /^\d{1,8}(\.\d{1,2})?$/

/** `"1,499.5"` → `149950`; `null` when it isn't an amount. */
export function rupeesToPaise(input: string): number | null {
  const value = input.trim().replace(/,/g, '')
  if (!RUPEES_PATTERN.test(value)) return null
  const [whole = '0', fraction = ''] = value.split('.')
  return Number(whole) * 100 + Number(fraction.padEnd(2, '0'))
}

/** `149950` → `"1499.50"`, `50000` → `"500"`, for a form field. */
export function paiseToRupees(paise: number): string {
  const whole = Math.floor(paise / 100)
  const fraction = paise % 100
  return fraction === 0 ? String(whole) : `${whole}.${String(fraction).padStart(2, '0')}`
}
