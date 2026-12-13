import { snapshotKeys, type LocalSnapshot } from "./local-snapshot";

type Value = string | number | boolean | null | Value[] | Fields;
type Fields = { [key: string]: Value | undefined };
type RecordWithId = Fields & { id: string };

function isFields(value: Value | undefined): value is Fields {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asRecords(value: Value | undefined) {
  if (value === undefined) return new Map<string, RecordWithId>();
  if (!Array.isArray(value)) return undefined;

  const records = new Map<string, RecordWithId>();
  for (const record of value) {
    if (
      !isFields(record) ||
      typeof record.id !== "string" ||
      records.has(record.id)
    ) {
      return undefined;
    }
    records.set(record.id, record as RecordWithId);
  }
  return records;
}

function read(fields: Fields, key: string) {
  return Object.hasOwn(fields, key) ? fields[key] : undefined;
}

function parse(raw: string | undefined): Value | undefined {
  if (raw === undefined) return undefined;
  try {
    return JSON.parse(raw) as Value;
  } catch {
    return raw;
  }
}

export function mergeGarageSnapshots(
  base: LocalSnapshot | undefined,
  local: LocalSnapshot,
  cloud: LocalSnapshot,
) {
  let conflict = false;

  function merge(
    before: Value | undefined,
    here: Value | undefined,
    there: Value | undefined,
  ): Value | undefined {
    if (JSON.stringify(here) === JSON.stringify(before)) return there;
    if (
      JSON.stringify(there) === JSON.stringify(before) ||
      JSON.stringify(here) === JSON.stringify(there)
    )
      return here;

    if (
      (before === undefined || isFields(before)) &&
      isFields(here) &&
      isFields(there)
    ) {
      const fields = before ?? {};
      return Object.fromEntries(
        [...new Set([...Object.keys(there), ...Object.keys(here)])]
          .map((key) => [
            key,
            merge(read(fields, key), read(here, key), read(there, key)),
          ])
          .filter(([, value]) => value !== undefined),
      );
    }

    if (Array.isArray(here) && Array.isArray(there)) {
      const beforeRecords = asRecords(before);
      const hereRecords = asRecords(here);
      const thereRecords = asRecords(there);
      if (beforeRecords && hereRecords && thereRecords) {
        return [...new Set([...thereRecords.keys(), ...hereRecords.keys()])]
          .map((id) =>
            merge(
              beforeRecords.get(id),
              hereRecords.get(id),
              thereRecords.get(id),
            ),
          )
          .filter((value) => value !== undefined);
      }
    }

    // A deletion beats a simultaneous edit. Otherwise the edit being synced
    // wins for this field alone. Other fields and records are reconciled above.
    conflict = true;
    return there === undefined && before !== undefined ? undefined : here;
  }

  const data: LocalSnapshot["data"] = {};
  for (const key of snapshotKeys) {
    const before = base?.data[key];
    const here = local.data[key];
    const there = cloud.data[key];

    let resolved: string | undefined;
    if (here === before) resolved = there;
    else if (there === before || here === there) resolved = here;
    else {
      const value = merge(parse(before), parse(here), parse(there));
      resolved = value === undefined ? undefined : JSON.stringify(value);
    }
    if (resolved !== undefined) data[key] = resolved;
  }

  return { snapshot: { ...local, data }, conflict };
}
