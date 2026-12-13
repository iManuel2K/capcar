import { localSnapshotSchema, type LocalSnapshot } from "./local-snapshot";

type StoredBase = { userId: string; snapshot: LocalSnapshot };
const storeName = "base";

// Keep the reconciliation baseline outside the localStorage quota used by the
// editable garage, including its photos.
async function withBaseStore<T>(
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T | undefined> {
  if (typeof indexedDB === "undefined") return undefined;

  let db: IDBDatabase | undefined;
  try {
    db = await new Promise<IDBDatabase>((resolve, reject) => {
      const open = indexedDB.open("capcar-garage-sync", 1);
      open.onupgradeneeded = () => open.result.createObjectStore(storeName);
      open.onsuccess = () => {
        open.result.onversionchange = () => open.result.close();
        resolve(open.result);
      };
      open.onerror = () => reject(open.error);
      open.onblocked = () => reject(new Error("Sync storage is blocked."));
    });
    const database = db;
    return await new Promise<T>((resolve, reject) => {
      const transaction = database.transaction(storeName, mode);
      const request = operation(transaction.objectStore(storeName));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = transaction.onerror = () =>
        reject(transaction.error);
    });
  } catch {
    // The active page still reconciles against its in-memory copy.
    return undefined;
  } finally {
    db?.close();
  }
}

export async function readGarageSyncBase(userId: string) {
  const base: StoredBase | undefined = await withBaseStore(
    "readonly",
    (store) => store.get("current"),
  );
  if (base?.userId !== userId) return undefined;
  const snapshot = localSnapshotSchema.safeParse(base.snapshot);
  return snapshot.success ? snapshot.data : undefined;
}

export async function rememberGarageSyncBase(
  userId: string,
  snapshot: LocalSnapshot,
) {
  await withBaseStore("readwrite", (store) =>
    store.put({ userId, snapshot } satisfies StoredBase, "current"),
  );
}

export async function clearGarageSyncBase() {
  await withBaseStore("readwrite", (store) => store.delete("current"));
}
