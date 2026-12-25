/** Who should hear about an event. At least one field must be set. */
export interface EmitTarget {
  /** `User.id` directly. */
  userId?: string;
  /** Resolved to its user. Convenient at call sites that hold a profile id. */
  customerId?: string;
  instructorId?: string;
}

export interface EmitInput {
  /** Values for the template placeholders. */
  data?: Record<string, unknown>;
  /** Overrides the deep link from the template. */
  deepLink?: string;
  /** Who hears it, per audience. Omit an audience to skip it entirely. */
  customer?: EmitTarget;
  instructor?: EmitTarget;
  /**
   * `true` fans out to every active admin; the matrix decides the channels.
   * With a `permission` ("module:action"), only to the admins who hold it.
   */
  admin?: boolean | { permission: string };
}
