// Listing inputs are quoted in rupees. Convert at the boundary; quotes and
// every financial record use whole paise, including discounts and adjustments.
export type Paise = number
export const toPaise = (rupees: number): Paise => Math.round(rupees * 100)
const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 2, maximumFractionDigits: 2 })
export const money = (paise: Paise) => inr.format(paise / 100)
export const rateAmount = (paise: Paise, basisPoints: number): Paise => Math.floor((paise * basisPoints + 5000) / 10000)
export const percent = (basisPoints: number) => `${basisPoints / 100}%`
export const freeRates = { borrowerBps: 500, lenderBps: 1000 }
export const paidPlanRates = { borrowerBps: 200, lenderBps: 500 }
export type RentalRates = typeof freeRates
export type MoneyLine = { label: string; amount: Paise }
export const sumPaise = <T>(items: readonly T[], get: (item: T) => Paise) => items.reduce((total, item) => total + get(item), 0)

export function rentalAmounts(daily: Paise, days: number, deposit: Paise, delivery: Paise, rates: RentalRates = freeRates) {
  const rent = daily * days
  const fee = rateAmount(rent, rates.borrowerBps)
  const commission = rateAmount(rent, rates.lenderBps)
  return { ...rates, daily, rent, fee, commission, deposit, delivery, total: rent + fee + deposit + delivery,
    lenderEarnings: rent - commission, platformRevenue: fee + commission }
}
export type RentalAmounts = ReturnType<typeof rentalAmounts>
export const demoDiscount = (rent: Paise) => rateAmount(rent, 1000)
export const depositRefund = (deposit: Paise, damage: Paise = 0, late: Paise = 0) => Math.max(0, deposit - damage - late)
export const lenderSettlement = (quote: RentalAmounts, refund: Paise) => quote.lenderEarnings + quote.delivery + quote.deposit - refund
export const chargeItems = (quote: RentalAmounts, discount: Paise): MoneyLine[] => [
  { label: 'Rental subtotal', amount: quote.rent }, { label: `Borrower service fee (${percent(quote.borrowerBps)})`, amount: quote.fee },
  { label: 'Refundable security deposit', amount: quote.deposit },
  ...(quote.delivery ? [{ label: 'Delivery', amount: quote.delivery }] : []),
  ...(discount ? [{ label: 'Sandbox discount', amount: -discount }] : []),
]
