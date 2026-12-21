export type Material = {
  id: string;
  title: string;
  pages: number;
  size: number;
  addedAt: number;
};
export type Review = {
  id: string;
  materialId: string;
  page: number;
  question: string;
  answer: string;
  reviewed: boolean;
  createdAt: number;
};
const DB_NAME = "restudy-local-workspace-v1";
let connection: Promise<IDBDatabase> | undefined;

function db() {
  if (connection) return connection;
  connection = new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore("materials", { keyPath: "id" });
      req.result.createObjectStore("pdfs");
      const reviews = req.result.createObjectStore("reviews", {
        keyPath: "id",
      });
      reviews.createIndex("materialId", "materialId");
    };
    req.onsuccess = () => {
      req.result.onversionchange = () => {
        req.result.close();
        connection = undefined;
      };
      resolve(req.result);
    };
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error("Local database is blocked"));
  }).catch((error) => {
    connection = undefined;
    throw error;
  });
  return connection;
}

async function read<T>(store: string, key?: string): Promise<T> {
  const database = await db();
  return new Promise((resolve, reject) => {
    const tx = database.transaction(store, "readonly");
    const req =
      key === undefined
        ? tx.objectStore(store).getAll()
        : tx.objectStore(store).get(key);
    req.onsuccess = () => resolve(req.result as T);
    req.onerror = () => reject(req.error);
  });
}

async function write(
  stores: string[],
  operation: (tx: IDBTransaction) => void,
) {
  const database = await db();
  return new Promise<void>((resolve, reject) => {
    const tx = database.transaction(stores, "readwrite");
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () =>
      reject(tx.error ?? new Error("Local transaction aborted"));
    try {
      operation(tx);
    } catch (error) {
      tx.abort();
      reject(error);
    }
  });
}

export const listMaterials = () => read<Material[]>("materials");
export const listReviews = () => read<Review[]>("reviews");
export async function getPdf(id: string) {
  const bytes = await read<ArrayBuffer | undefined>("pdfs", id);
  if (!bytes) throw new Error("PDF not found");
  return new Uint8Array(bytes);
}
export async function addMaterial(material: Material, bytes: ArrayBuffer) {
  return write(["materials", "pdfs"], (tx) => {
    tx.objectStore("materials").add(material);
    tx.objectStore("pdfs").add(bytes, material.id);
  });
}
export const saveReview = (review: Review) =>
  write(["reviews"], (tx) => {
    tx.objectStore("reviews").put(review);
  });
export const deleteReview = (id: string) =>
  write(["reviews"], (tx) => {
    tx.objectStore("reviews").delete(id);
  });
export async function deleteMaterial(id: string) {
  return write(["materials", "pdfs", "reviews"], (tx) => {
    tx.objectStore("materials").delete(id);
    tx.objectStore("pdfs").delete(id);
    const cursor = tx
      .objectStore("reviews")
      .index("materialId")
      .openCursor(IDBKeyRange.only(id));
    cursor.onsuccess = () => {
      const current = cursor.result;
      if (current) {
        current.delete();
        current.continue();
      }
    };
  });
}
