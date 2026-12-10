import { SubscriptionPlan } from '../types/database';

export interface EffectivePricing {
  normalPriceIdr: number;
  discountAmountIdr: number;
  discountPercent: number;
  finalPriceIdr: number;
  isDiscountActive: boolean;
}

/**
 * Menghitung harga efektif berdasarkan konfigurasi database.
 * Harga normal & diskon disimpan sebagai integer Rupiah (bukan floating point).
 */
export function calculateEffectivePlanPrice(
  plan: SubscriptionPlan,
  now: Date = new Date()
): EffectivePricing {
  const normalPriceIdr = Math.max(0, Math.round(Number(plan.base_price_idr || 0)));

  let isDiscountActive = false;
  if (plan.discount_type !== 'NONE' && Number(plan.discount_value || 0) > 0) {
    const startOk = !plan.discount_starts_at || new Date(plan.discount_starts_at) <= now;
    const endOk = !plan.discount_ends_at || new Date(plan.discount_ends_at) >= now;
    isDiscountActive = startOk && endOk;
  }

  let discountAmountIdr = 0;
  let discountPercent = 0;

  if (isDiscountActive) {
    if (plan.discount_type === 'PERCENT') {
      const pct = Math.min(100, Math.max(0, Number(plan.discount_value || 0)));
      discountPercent = pct;
      discountAmountIdr = Math.round((normalPriceIdr * pct) / 100);
    } else if (plan.discount_type === 'FIXED') {
      discountAmountIdr = Math.min(normalPriceIdr, Math.max(0, Math.round(Number(plan.discount_value || 0))));
      discountPercent =
        normalPriceIdr > 0 ? Math.round((discountAmountIdr / normalPriceIdr) * 100) : 0;
    }
  }

  const finalPriceIdr = Math.max(0, normalPriceIdr - discountAmountIdr);

  return {
    normalPriceIdr,
    discountAmountIdr,
    discountPercent,
    finalPriceIdr,
    isDiscountActive,
  };
}

export function formatRupiah(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(Math.round(Number(amount || 0)));
}
