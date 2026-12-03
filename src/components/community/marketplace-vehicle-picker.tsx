"use client";

import { useTranslations } from "next-intl";
import { useVehicles } from "@/features/vehicles/use-vehicles";
import {
  retailVehicleSchema,
  type RetailRequest,
} from "@/features/retail/retail-contracts";
import { fieldClass } from "./community-shell";

export function MarketplaceVehiclePicker({
  onChange,
}: {
  onChange: (vehicle: RetailRequest["vehicle"]) => void;
}) {
  const t = useTranslations("MarketplaceTools");
  const { vehicles } = useVehicles();
  const eligible = vehicles.flatMap((vehicle) => {
    const fitment = retailVehicleSchema.safeParse(vehicle);
    return fitment.success ? [{ id: vehicle.id, fitment: fitment.data }] : [];
  });
  if (!eligible.length) return null;
  return (
    <label className="block text-sm">
      {t("vehicle")}
      <select
        className={fieldClass}
        onChange={(e) =>
          onChange(
            eligible.find((vehicle) => vehicle.id === e.target.value)?.fitment,
          )
        }
      >
        <option value="">{t("anyVehicle")}</option>
        {eligible.map(({ id, fitment }) => (
          <option key={id} value={id}>
            {fitment.productionYear} {fitment.make} {fitment.model} ·{" "}
            {fitment.platform}
          </option>
        ))}
      </select>
    </label>
  );
}
