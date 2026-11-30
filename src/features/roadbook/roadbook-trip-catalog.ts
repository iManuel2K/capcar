import { createClient } from "@supabase/supabase-js";
import { z } from "zod";

import { supabaseEnvSchema } from "@/lib/env";
import { roadbookVenueListSchema } from "./roadbook-schema";
import {
  isRoadbookTripPlace,
  roadbookTripCategories,
  roadbookTripMapQuery,
  roadbookTripVerification,
} from "./roadbook-trip-places";

type Environment = Record<string, string | undefined>;

function publicCatalog(environment: Environment) {
  const config = supabaseEnvSchema.safeParse(environment);
  if (!config.success) return undefined;
  return createClient(
    config.data.NEXT_PUBLIC_SUPABASE_URL,
    config.data.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    },
  );
}

const namedPlaceSchema = z.object({
  name: z.string().min(2),
  city: z.string(),
  country_code: z.string().length(2),
});

export async function getRoadbookTripPlace(
  slug: string,
  environment: Environment = process.env,
) {
  const catalog = publicCatalog(environment);
  if (!catalog) return undefined;
  const { data } = await catalog
    .from("roadbook_venues")
    .select("name,city,country_code")
    .eq("published", true)
    .eq("slug", slug)
    .eq("access_status", "public_context")
    .in("category", roadbookTripCategories)
    .in("verification_status", roadbookTripVerification)
    .abortSignal(AbortSignal.timeout(2400))
    .maybeSingle();
  const place = namedPlaceSchema.safeParse(data).data;
  return (
    place && roadbookTripMapQuery(place.name, place.city, place.country_code)
  );
}

export async function getNearbyRoadbookTripPlaces(
  center: { latitude: number; longitude: number },
  radiusMeters: number,
  environment: Environment,
  signal: AbortSignal,
) {
  const catalog = publicCatalog(environment);
  if (!catalog) return [];
  const { data, error } = await catalog
    .rpc("roadbook_venues_nearby", {
      p_lat: center.latitude,
      p_lng: center.longitude,
      p_radius_m: radiusMeters,
      p_categories: [...roadbookTripCategories],
    })
    .eq("access_status", "public_context")
    .in("verification_status", roadbookTripVerification)
    .limit(60)
    .abortSignal(AbortSignal.any([signal, AbortSignal.timeout(2400)]));
  if (error || !Array.isArray(data)) return [];
  return data.flatMap((row) => {
    const venue = roadbookVenueListSchema.safeParse([row]).data?.[0];
    if (!venue || !isRoadbookTripPlace(venue) || venue.distanceM > radiusMeters)
      return [];
    return venue.sourceUrl.startsWith("https://") ? [venue] : [];
  });
}
