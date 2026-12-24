/** What a log line may carry of a person: enough to match a complaint, no more. */

/** `****3210`. Anything too short to be a number is hidden whole. */
export function maskMobile(mobile: string): string {
  return mobile.length <= 4 ? '****' : `****${mobile.slice(-4)}`;
}

/** `a***@example.com`. */
export function maskEmail(address: string): string {
  const at = address.lastIndexOf('@');
  return at < 1 ? '****' : `${address[0]}***${address.slice(at)}`;
}

/** Hides every run of 4 or more digits: OTPs, session codes, mobiles. */
export function hideCodes(text: string): string {
  return text.replace(/\d{4,}/g, '****');
}

/**
 * The path of a request without its query. A query carries search terms
 * (mobiles, names) and the signature of a private file link.
 */
export function pathOnly(url: string): string {
  return url.split('?', 1)[0];
}
