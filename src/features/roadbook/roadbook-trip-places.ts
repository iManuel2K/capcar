import { z } from "zod";

export const roadbookTripCategories = [
  "scenic_route",
  "car_photo_spot",
] as const;
export const roadbookTripVerification = [
  "verified",
  "official_source",
] as const;

export const roadbookTripSlugSchema = z
  .string()
  .max(120)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);

export function isRoadbookTripPlace(venue: {
  accessStatus: string;
  category: string;
  verificationStatus: string;
}) {
  return (
    venue.accessStatus === "public_context" &&
    roadbookTripCategories.some((category) => category === venue.category) &&
    roadbookTripVerification.some(
      (status) => status === venue.verificationStatus,
    )
  );
}

export function roadbookTripMapQuery(
  name: string,
  city: string,
  countryCode: string,
) {
  return [name, city, countryCode].filter(Boolean).join(", ").slice(0, 180);
}

export function roadbookPlaceKey(name: string) {
  return name
    .normalize("NFKD")
    .toLowerCase()
    .replace(/ß/g, "ss")
    .replace(/\p{Mark}/gu, "")
    .replace(/[^\p{Letter}\p{Number}]/gu, "");
}
