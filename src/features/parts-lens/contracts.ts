import { z } from "zod";
import { retailVehicleSchema } from "@/features/retail/retail-contracts";

export const lensFrameSchema = z
  .object({
    image: z
      .string()
      .max(180_000)
      .regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/),
    time: z.number().finite().min(0).max(86400).optional(),
  })
  .strict();
export const lensRequestSchema = z
  .object({
    consent: z.literal(true),
    locale: z.enum(["en", "de", "el", "sq", "ja"]),
    frames: z.array(lensFrameSchema).min(1).max(4),
    vehicle: retailVehicleSchema.optional(),
    target: z.string().trim().max(100).default(""),
  })
  .strict();
export const extensionLensSchema = lensRequestSchema
  .omit({ vehicle: true })
  .extend({
    vehicleId: z.string().min(1).max(120).optional(),
  })
  .strict();
export const lensFindingSchema = z
  .object({
    name: z.string().trim().min(3).max(70),
    confidence: z.enum(["likely", "possible", "unclear"]),
    frames: z.array(z.number().int().min(1).max(4)).min(1).max(4),
    evidence: z.string().trim().min(1).max(250),
    alternatives: z.string().trim().min(1).max(250),
    markings: z.string().trim().max(90),
    checks: z.array(z.string().trim().min(1).max(150)).min(1).max(3),
  })
  .strict();
export const lensResultSchema = z
  .object({
    summary: z.string().trim().min(1).max(300),
    findings: z.array(lensFindingSchema).max(5),
    limitations: z.array(z.string().trim().min(1).max(200)).min(1).max(3),
  })
  .strict();
export type LensRequest = z.infer<typeof lensRequestSchema>;
export type LensFrame = z.infer<typeof lensFrameSchema>;
export type LensResult = z.infer<typeof lensResultSchema>;
export type LensFinding = z.infer<typeof lensFindingSchema>;

export function lensSearchQuery(
  name: string,
  target: string,
  vehicle?: LensRequest["vehicle"],
) {
  const identity = vehicle
    ? [vehicle.make, vehicle.model, vehicle.platform, vehicle.productionYear]
        .filter(Boolean)
        .join(" ")
    : target;
  const vehicleTerms = identity.replace(/\s+/g, " ").trim().slice(0, 45);
  const partTerms = name
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80 - (vehicleTerms ? vehicleTerms.length + 1 : 0));
  return [partTerms, vehicleTerms].filter(Boolean).join(" ");
}
