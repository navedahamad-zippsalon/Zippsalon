import { z } from "zod";

export const updateRolePermissionsSchema = z.object({
  body: z.object({
    permissions: z
      .array(z.string(), {
        error: "permissions must be an array of unique strings",
      })
      .refine((arr) => new Set(arr).size === arr.length, {
        message: "permissions must be an array of unique strings",
      }),
  }),
});

