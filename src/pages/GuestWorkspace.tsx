import { questionLabel } from "../features/guest/question";
import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import {
  openPdf,
  renderRegions,
  preparePage,
  detectProblems,
  closeOcr,
  type ProblemCandidate,
} from "../features/pdf/processor";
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
} from "../features/guest/storage";
import { messages, type Language } from "../features/guest/locale";
import "../styles/guest.css";

type Props = {
  language: Language;
  onLanguage: (value: Language) => void;
  onLogin?: () => void;
};
export default function GuestWorkspace({
  language,
  onLanguage,
  onLogin,
}: Props) {
  const t = messages[language];
  const [materials, setMaterials] = useState<Material[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [selected, setSelected] = useState<Material | null>(null);
  const [openedDoc, setOpenedDoc] = useState<{
    materialId: string;
    document: PDFDocumentProxy;
  } | null>(null);
  const pdf =
    openedDoc && openedDoc.materialId === selected?.id
      ? openedDoc.document
      : null;
  const [page, setPage] = useState(1);
  const [tab, setTab] = useState<"materials" | "reviews">("materials");
  const [preview, setPreview] = useState("");
  const [processing, setProcessing] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [ready, setReady] = useState(false);
  const [storageFailed, setStorageFailed] = useState(false);
  const [error, setError] = useState<keyof typeof t | null>(null);
  const [extractError, setExtractError] = useState(false);
  const [extractedText, setExtractedText] = useState<string | null>(null);
  const [candidates, setCandidates] = useState<ProblemCandidate[]>([]);
  const [progress, setProgress] = useState(0);
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"all" | "pending" | "done">("all");
  const [revealed, setRevealed] = useState<Set<string>>(new Set());
  const uploadInput = useRef<HTMLInputElement>(null);
  const mounted = useRef(false);
  const operation = useRef(0);
  const busy = processing || uploading;

  useEffect(() => {
    mounted.current = true;
    let alive = true;
    Promise.all([listMaterials(), listReviews()])
      .then(([m, r]) => {
        if (!alive) return;
        setMaterials(m.sort((a, b) => b.addedAt - a.addedAt));
        setReviews(r.sort((a, b) => b.createdAt - a.createdAt));
        setReady(true);
      })
      .catch(() => {
        if (alive) {
          setStorageFailed(true);
          setReady(true);
        }
      });
    return () => {
      alive = false;
      mounted.current = false;
      operation.current++;
    };
  }, []);

  useEffect(() => {
    setOpenedDoc(null);
    setPreview("");
    if (!selected) return;
    let active = true;
    let opened: PDFDocumentProxy | undefined;
    void getPdf(selected.id)
      .then((bytes) => openPdf(bytes))
      .then((doc) => {
        opened = doc;
        if (active) setOpenedDoc({ materialId: selected.id, document: doc });
        else void doc.loadingTask.destroy().catch(() => {});
      })
      .catch(() => {
        if (active) setError("openError");
      });
    return () => {
      active = false;
      if (opened) void opened.loadingTask.destroy().catch(() => {});
    };
  }, [selected]);

  useEffect(() => {
    setPreview("");
    setExtractedText(null);
    setCandidates([]);
    setExtractError(false);
    if (!pdf || !selected) return;
    let active = true;
    let url = "";
    void renderRegions(pdf, [{ page, x: 0, y: 0, w: 1, h: 1 }])
      .then(([image]) => {
        if (!active) return;
        url = URL.createObjectURL(image);
        setPreview(url);
      })
      .catch(() => {
        if (active) setError("openError");
      });
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [pdf, selected, page]);

  function select(material: Material, targetPage = 1) {
    if (busy) return;
    setSelected(material);
    setPage(targetPage);
    setTab("materials");
    setQuestion("");
    setAnswer("");
    setError(null);
  }
  async function upload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || busy || storageFailed) return;
    if (file.size > 50 * 1024 * 1024) {
      setError("oversized");
      return;
    }
    if (
      !file.name.toLowerCase().endsWith(".pdf") &&
      file.type !== "application/pdf"
    ) {
      setError("readError");
      return;
    }
    setUploading(true);
    setError(null);
    let doc: PDFDocumentProxy | undefined;
    try {
      const bytes = await file.arrayBuffer();
      doc = await openPdf(new Uint8Array(bytes));
      if (doc.numPages > 500) {
        setError("tooManyPages");
        return;
      }
      const material: Material = {
        id: crypto.randomUUID(),
        title: file.name,
        pages: doc.numPages,
        size: file.size,
        addedAt: Date.now(),
      };
      await addMaterial(material, bytes);
      if (mounted.current) {
        setMaterials((old) => [material, ...old]);
        setSelected(material);
        setPreview("");
        setPage(1);
        setQuestion("");
        setAnswer("");
        setTab("materials");
      }
    } catch {
      if (mounted.current) setError("readError");
    } finally {
      if (doc) await doc.loadingTask.destroy().catch(() => {});
      if (mounted.current) setUploading(false);
    }
  }
  async function extract() {
    if (!pdf || busy) return;
    const token = ++operation.current;
    setProcessing(true);
    setProgress(0);
    setError(null);
    setExtractError(false);
    setExtractedText(null);
    setCandidates([]);
    try {
      const result = await preparePage(pdf, page, (p) => {
        if (operation.current === token) setProgress(Math.round(p * 100));
      });
      if (operation.current !== token) return;
      setExtractedText(result.text);
      setCandidates(detectProblems([result]));
    } catch {
      if (operation.current === token) setExtractError(true);
    } finally {
      if (operation.current === token) {
        setProcessing(false);
        void closeOcr().catch(() => {});
      }
    }
  }
  useEffect(
    () => () => {
      operation.current++;
      void closeOcr().catch(() => {});
    },
    [],
  );

  async function addNote(event: FormEvent) {
    event.preventDefault();
    if (!selected || !question.trim() || busy) return;
    const note: Review = {
      id: crypto.randomUUID(),
      materialId: selected.id,
      page,
      question: question.trim(),
      answer: answer.trim(),
      reviewed: false,
      createdAt: Date.now(),
    };
    try {
      await saveReview(note);
      setReviews((old) => [note, ...old]);
      setQuestion("");
      setAnswer("");
    } catch {
      setError("noteError");
    }
  }
  async function removeMaterial(material: Material) {
    if (busy || !window.confirm(t.confirmMaterial)) return;
    try {
      await deleteMaterial(material.id);
      setMaterials((old) => old.filter((m) => m.id !== material.id));
      setReviews((old) => old.filter((r) => r.materialId !== material.id));
      if (selected?.id === material.id) {
        setSelected(null);
        setPreview("");
        setQuestion("");
        setAnswer("");
      }
    } catch {
      setError("removeError");
    }
  }
  async function toggleReview(note: Review) {
    const changed = { ...note, reviewed: !note.reviewed };
    try {
      await saveReview(changed);
      setReviews((old) => old.map((r) => (r.id === note.id ? changed : r)));
    } catch {
      setError("removeError");
    }
  }
  async function removeNote(id: string) {
    if (!window.confirm(t.confirmReview)) return;
    try {
      await deleteReview(id);
      setReviews((old) => old.filter((r) => r.id !== id));
    } catch {
      setError("removeError");
    }
  }
  function exportNotes() {
    const url = URL.createObjectURL(
      new Blob(
        [
          JSON.stringify(
            {
              version: 1,
              materials: materials.map(({ id, title, pages }) => ({
                id,
                title,
                pages,
              })),
              reviews,
            },
            null,
            2,
          ),
        ],
        { type: "application/json" },
      ),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "restudy-review-notes.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const pending = reviews.filter((r) => !r.reviewed).length;
  const shown = reviews.filter(
    (r) =>
      (filter === "all" || (filter === "done" ? r.reviewed : !r.reviewed)) &&
      `${r.question} ${r.answer} ${materials.find((m) => m.id === r.materialId)?.title ?? ""}`
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  return (
    <main className="guest-workspace" lang={language}>
      <header className="guest-header">
        <a
          className="guest-brand"
          href="#"
          aria-label="RE:STUDY"
          onClick={(e) => {
            e.preventDefault();
            setTab("materials");
          }}
        >
          RE<span>:</span>STUDY
        </a>
        <div className="guest-header-actions">
          <label className="guest-language">
            <span>{t.language}</span>
            <select
              aria-label={t.language}
              value={language}
              onChange={(e) => onLanguage(e.target.value as Language)}
            >
              <option value="en">English</option>
              <option value="ko">한국어</option>
            </select>
          </label>
          {onLogin && (
            <button
              className="guest-secondary"
              onClick={onLogin}
              disabled={busy}
            >
              {t.cloud}
            </button>
          )}
        </div>
      </header>
      <section className="guest-intro">
        <div>
          <p className="guest-local">{t.local}</p>
          <h1>{t.title}</h1>
          <p>{t.intro}</p>
        </div>
        <button
          className="guest-primary"
          disabled={!ready || storageFailed || busy}
          onClick={() => uploadInput.current?.click()}
        >
          {uploading ? t.saving : t.upload}
        </button>
        <input
          type="file"
          accept=".pdf,application/pdf"
          hidden
          ref={uploadInput}
          onChange={upload}
        />
      </section>
      <p className="guest-privacy">{t.privacy}</p>
      <nav className="guest-tabs" aria-label={t.local}>
        <button
          aria-pressed={tab === "materials"}
          onClick={() => setTab("materials")}
        >
          {t.materials} <span>{materials.length}</span>
        </button>
        <button
          aria-pressed={tab === "reviews"}
          onClick={() => setTab("reviews")}
        >
          {t.reviews} <span>{pending}</span>
        </button>
      </nav>
      {!ready && <p role="status">{t.loading}</p>}
      {storageFailed && (
        <p role="alert" className="guest-error">
          {t.dbError}
        </p>
      )}
      {error && (
        <p role="alert" className="guest-error">
          {t[error]}
        </p>
      )}
      {tab === "materials" && (
        <div className="guest-grid">
          <aside className="guest-card guest-library">
            <h2>{t.materials}</h2>
            <p className="guest-muted">{t.limit}</p>
            {ready && !materials.length && <p>{t.empty}</p>}
            {materials.map((m) => (
              <div
                className={
                  "guest-material " + (selected?.id === m.id ? "selected" : "")
                }
                key={m.id}
              >
                <button onClick={() => select(m)} disabled={busy}>
                  <strong>{m.title}</strong>
                  <small>
                    {m.pages} {t.page} · {(m.size / 1024 / 1024).toFixed(1)} MB
                  </small>
                </button>
                <button
                  className="guest-link guest-danger"
                  onClick={() => void removeMaterial(m)}
                  disabled={busy}
                  aria-label={t.remove + " " + m.title}
                >
                  {t.remove}
                </button>
              </div>
            ))}
          </aside>
          <section className="guest-card guest-reader">
            {!selected ? (
              <p className="guest-muted">{t.selectPdf}</p>
            ) : (
              <>
                <h2>{selected.title}</h2>
                <div className="guest-pagination">
                  <button
                    onClick={() => setPage((p) => p - 1)}
                    disabled={busy || page <= 1}
                  >
                    {t.prev}
                  </button>
                  <span>
                    {t.page} {page} / {selected.pages}
                  </span>
                  <button
                    onClick={() => setPage((p) => p + 1)}
                    disabled={busy || page >= selected.pages}
                  >
                    {t.next}
                  </button>
                </div>
                <div className="guest-preview">
                  {preview ? (
                    <img src={preview} alt={t.preview + " " + page} />
                  ) : (
                    <p role="status">{t.rendering}</p>
                  )}
                </div>
                <button
                  className="guest-primary"
                  disabled={!pdf || busy}
                  onClick={() => void extract()}
                >
                  {processing ? `${t.extracting} ${progress}%` : t.extract}
                </button>
                {processing && <progress value={progress} max={100} />}
                {extractError && (
                  <p role="alert" className="guest-error">
                    {t.extractError}
                  </p>
                )}
                {extractedText !== null && (
                  <div className="guest-extraction">
                    <h3>{t.extracted}</h3>
                    <p className="guest-muted">{t.candidateHint}</p>
                    <pre>{extractedText || t.noText}</pre>
                    {candidates.length > 0 && (
                      <>
                        <h3>{t.candidates}</h3>
                        {candidates.map((c, i) => (
                          <div className="guest-candidate" key={i}>
                            <span>
                              {questionLabel(c)}
                            </span>
                            <button
                              onClick={() =>
                                setQuestion(questionLabel(c))
                              }
                            >
                              {t.addCandidate}
                            </button>
                          </div>
                        ))}
                      </>
                    )}
                  </div>
                )}
                <form className="guest-note" onSubmit={addNote}>
                  <h3>{t.newReview}</h3>
                  <label>
                    {t.question}
                    <textarea
                      value={question}
                      onChange={(e) => setQuestion(e.target.value)}
                      required
                      rows={3}
                    />
                  </label>
                  <label>
                    {t.answer}
                    <textarea
                      value={answer}
                      onChange={(e) => setAnswer(e.target.value)}
                      rows={3}
                    />
                  </label>
                  <button
                    className="guest-primary"
                    disabled={busy || !question.trim()}
                  >
                    {t.save}
                  </button>
                </form>
              </>
            )}
          </section>
        </div>
      )}
      {tab === "reviews" && (
        <section className="guest-card guest-reviews">
          <h2>{t.reviews}</h2>
          <div className="guest-filters">
            <input
              aria-label={t.search}
              placeholder={t.search}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <select
              aria-label={t.reviews}
              value={filter}
              onChange={(e) => setFilter(e.target.value as typeof filter)}
            >
              <option value="all">{t.all}</option>
              <option value="pending">{t.pending}</option>
              <option value="done">{t.done}</option>
            </select>
            <button disabled={!reviews.length} onClick={exportNotes}>
              {t.export}
            </button>
          </div>
          {!shown.length && <p className="guest-muted">{t.noReviews}</p>}
          {shown.map((note) => (
            <article className="guest-review" key={note.id}>
              <div>
                <small>
                  {materials.find((m) => m.id === note.materialId)?.title} ·{" "}
                  {t.page} {note.page}
                </small>
                <span className="guest-status">
                  {note.reviewed ? t.done : t.pending}
                </span>
              </div>
              <p className="guest-question">{note.question}</p>
              {revealed.has(note.id) && (
                <p className="guest-answer">{note.answer || t.noAnswer}</p>
              )}
              <div className="guest-review-actions">
                <button
                  onClick={() =>
                    setRevealed((old) => {
                      const next = new Set(old);
                      if (next.has(note.id)) next.delete(note.id);
                      else next.add(note.id);
                      return next;
                    })
                  }
                >
                  {revealed.has(note.id) ? t.hide : t.reveal}
                </button>
                <button onClick={() => void toggleReview(note)}>
                  {note.reviewed ? t.undo : t.mark}
                </button>
                <button
                  disabled={busy}
                  onClick={() => {
                    const m = materials.find((x) => x.id === note.materialId);
                    if (m) select(m, note.page);
                  }}
                >
                  {t.source}
                </button>
                <button
                  className="guest-danger"
                  onClick={() => void removeNote(note.id)}
                >
                  {t.remove}
                </button>
              </div>
            </article>
          ))}
        </section>
      )}
      <footer>
        <a
          href="https://github.com/322bono/ReStudy"
          target="_blank"
          rel="noreferrer"
        >
          {t.github} · GitHub
        </a>
      </footer>
    </main>
  );
}
