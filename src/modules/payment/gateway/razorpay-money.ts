/** Razorpay counts in paise, the rest of the app in rupees. */
export const toPaise = (rupees: number): number => Math.round(rupees * 100);
export const fromPaise = (paise: number): number => Math.round(paise) / 100;
