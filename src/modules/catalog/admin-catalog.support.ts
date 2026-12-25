export interface AdminActor {
  adminUserId: string;
  ipAddress?: string;
  requestId?: string;
}

/** Lower-case, hyphenated, ASCII — the shape the public catalog routes read. */
export function slugify(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
}
