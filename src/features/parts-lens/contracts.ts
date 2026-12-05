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
export const printedPartNumberSchema = z
  .string()
  .trim()
  .min(4)
  .max(32)
  .regex(/^(?=[A-Z0-9 .-]+$)(?=.*\d)/i)
  .refine(
    (value) => !/^[A-HJ-NPR-Z0-9]{17}$/i.test(value.replace(/[ .-]/g, "")),
    "Vehicle identifiers are not part numbers",
  );
const unit = z.number().min(0).max(1);
export const lensRegionSchema = z
  .object({
    frame: z.number().int().min(1).max(4),
    x: unit,
    y: unit,
    width: unit.gt(0),
    height: unit.gt(0),
  })
  .strict()
  .refine(
    (r) => r.x + r.width <= 1 && r.y + r.height <= 1,
    "Region must fit inside the image",
  );

export const lensFindingSchema = z
  .object({
    name: z.string().trim().min(3).max(70),
    confidence: z.enum(["likely", "possible", "unclear"]),
    frames: z.array(z.number().int().min(1).max(4)).min(1).max(4),
    evidence: z.string().trim().min(1).max(250),
    alternatives: z.string().trim().min(1).max(250),
    markings: z.string().trim().max(90),
    printedPartNumber: printedPartNumberSchema.optional(),
    region: lensRegionSchema.optional(),
    checks: z.array(z.string().trim().min(1).max(150)).min(1).max(3),
  })
  .strict()
  .refine(
    (finding) =>
      !finding.region || finding.frames.includes(finding.region.frame),
    "Region must reference a cited frame",
  );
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
