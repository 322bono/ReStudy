import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import {
  addMaterial,
  deleteMaterial,
  deleteReview,
  getPdf,
  listMaterials,
  listReviews,
  saveReview,
  type Material,
  type Review,
} from "../src/features/guest/storage";

describe("account-free local study storage", () => {
  it("stores original bytes and review records independently, then deletes only the selected material", async () => {
    const a: Material = {
      id: "a",
      title: "a.pdf",
      pages: 1,
      size: 4,
      addedAt: 1,
    };
    const b: Material = {
      id: "b",
      title: "b.pdf",
      pages: 2,
      size: 3,
      addedAt: 2,
    };
    await addMaterial(a, new Uint8Array([1, 2, 3, 4]).buffer);
    await addMaterial(b, new Uint8Array([5, 6, 7]).buffer);
    const note: Review = {
      id: "n",
      materialId: "a",
      page: 1,
      question: "2+2",
      answer: "4",
      reviewed: false,
      createdAt: 3,
    };
    const other: Review = { ...note, id: "other", materialId: "b" };
    await saveReview(note);
    await saveReview(other);
    await saveReview({ ...note, reviewed: true });
    expect([...(await getPdf("a"))]).toEqual([1, 2, 3, 4]);
    expect(await listMaterials()).toEqual([a, b]);
    expect((await listReviews()).find((r) => r.id === "n")?.reviewed).toBe(
      true,
    );
    // A duplicate import must abort both stores, preserving the original.
    await expect(addMaterial(a, new Uint8Array([9]).buffer)).rejects.toThrow();
    expect([...(await getPdf("a"))]).toEqual([1, 2, 3, 4]);
    await deleteMaterial("a");
    expect(await listMaterials()).toEqual([b]);
    await expect(getPdf("a")).rejects.toThrow("PDF not found");
    expect(await listReviews()).toEqual([other]);
    expect([...(await getPdf("b"))]).toEqual([5, 6, 7]);
    await deleteReview("other");
    expect(await listReviews()).toEqual([]);
    await deleteMaterial("b");
    expect(await listMaterials()).toEqual([]);
  });
});
