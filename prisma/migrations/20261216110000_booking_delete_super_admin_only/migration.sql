-- Deleting a booking is Super Admin only, like customers and trainers
-- (client, 16-12-2026).
DELETE FROM "role_permissions" rp
USING "roles" r, "permissions" p
WHERE rp."role_id" = r."id"
  AND rp."permission_id" = p."id"
  AND r."slug" <> 'super-admin'
  AND p."module" = 'bookings'
  AND p."action" = 'delete';
