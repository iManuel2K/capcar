import type { Metadata } from "next";
import { currentUser } from "@/lib/supabase/current-user";
import { ClipperPairing } from "./pairing";

export const metadata: Metadata = {
  title: "Connect Offer Clipper",
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";

export default async function ClipperConnectPage() {
  const account = await currentUser();
  return (
    <main className="mx-auto max-w-xl px-5 py-16">
      <p className="text-muted-foreground text-sm font-medium">
        CapCar Marketplace
      </p>
      <h1 className="mt-2 text-3xl font-semibold">Connect Offer Clipper</h1>
      <p className="text-muted-foreground my-4">
        Save listings directly from this browser. Garage access and the
        connected AI are optional.
      </p>
      <ClipperPairing authenticated={Boolean(account)} />
    </main>
  );
}
