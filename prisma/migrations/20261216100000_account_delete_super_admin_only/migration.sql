-- Deleting a customer or trainer is Super Admin only (client, 16-12-2026).
-- The seed had granted these two to other built-in roles before any route
-- used them.
DELETE FROM "role_permissions" rp
USING "roles" r, "permissions" p
WHERE rp."role_id" = r."id"
  AND rp."permission_id" = p."id"
  AND r."slug" <> 'super-admin'
  AND p."module" IN ('customers', 'instructors')
  AND p."action" = 'delete';
