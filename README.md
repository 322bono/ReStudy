# RE:STUDY

A bilingual study workspace that turns your own PDFs into reviewable study material. Built by a student to make revisiting mistakes and preparing from existing notes easier.

**[Try RE:STUDY](https://322bono.github.io/ReStudy/)** · **[한국어 안내](README.ko.md)**

[12-second demo](https://raw.githubusercontent.com/322bono/ReStudy/main/docs/demo.mp4) · [Question layout module](packages/question-layout) · [Report a problem](https://github.com/322bono/ReStudy/issues/new/choose) · [Contribute](CONTRIBUTING.md)

![Local workspace showing an original mechanics worksheet](docs/workspace.png)

Try a two-question worksheet of your own. Extract the text, save one question and reveal its answer in Review notes. If detection splits a question incorrectly, share an invented example and the browser you used.

Original code is [MIT licensed](LICENSE). Third-party libraries, fonts and OCR data retain their own licenses.

## Start studying, no account required

- Import a PDF (up to 50 MB and 500 pages) and navigate its original pages.
- Extract text from digital PDFs and scanned pages using local OCR.
- Detect possible question numbers and use the extracted text in review notes.
- Record mistakes with the relevant PDF page and optional answer or explanation.
- Reveal answers during review, track reviewed/unreviewed notes, and export review notes as JSON.
- Switch between English and Korean in the local workspace.

Local PDFs and review notes are stored in IndexedDB on your current browser and device. They are not uploaded to the cloud or used for AI requests in guest mode. Deleting browser/site data removes them. The initial website and OCR assets still require internet access. Notes export does not include the original PDFs.

The existing cloud workspace remains available to existing account holders through the optional sign-in button. It supports account-based storage, AI-assisted study content and question banks, and currently has a Korean interface. Local and cloud records are separate; guest data is not silently migrated.

## Run locally

Node.js 22.12+ is required. No account or external API key is needed for the local workspace.

```sh
npm ci
npm run build
npm start
```

Open http://localhost:3000. The build prepares and verifies the local PDF.js worker, fonts and Korean/English OCR language assets. For development, run `npm run dev` after preparing the assets with `node scripts/pdf-assets.mjs`.

For optional cloud deployment, copy `.env.example` to `.env.local` and configure your own Supabase project using the [cloud setup guide](docs/cloud-setup.md). Never put privileged keys or private study materials into the source repository.

## How it works

RE:STUDY combines open-source building blocks into a student-focused workflow. The project does not claim to have invented PDF rendering or OCR.

| Technology | Role |
| --- | --- |
| [PDF.js](https://github.com/mozilla/pdf.js) | PDF parsing, page rendering and text extraction |
| [Tesseract.js](https://github.com/naptha/tesseract.js) and [tessdata_fast](https://github.com/tesseract-ocr/tessdata_fast) | Browser-based Korean and English OCR when PDF text is unavailable |
| [pdf-lib](https://github.com/Hopding/pdf-lib) | PDF processing and export support in the existing application |
| [React](https://github.com/facebook/react), [Vite](https://github.com/vitejs/vite), [TypeScript](https://github.com/microsoft/TypeScript) | User interface, tooling and typed application code |
| [Supabase](https://github.com/supabase/supabase) | Optional authenticated cloud storage and backend |
| [Zod](https://github.com/colinhacks/zod) | Structured content validation |

The project-specific integration includes the PDF-to-review workflow, layout and question-candidate detection, local review storage, user-controlled answer reveal, and cloud study-content workflows. OCR and candidate detection are imperfect; always verify against the source PDF.

Dependency and asset licenses remain those of their respective projects. The [Pretendard font license](public/fonts/OFL.txt) is included in the repository. Only use PDFs and other materials you have permission to study or share.

## Tests and contributions

```sh
npm test
npm run typecheck
npm run build
```

Bug reports are welcome via [GitHub Issues](https://github.com/322bono/ReStudy/issues). Include the browser, what you expected, and the steps to reproduce. Do not attach private school materials, credentials, personal information, or copyrighted PDFs without permission. Use a small synthetic PDF for reproducible examples.

More information: [original Korean cloud workflow](README.ko.md) · [cloud verification notes](docs/cloud-verification.md) · [content format](docs/content-format.md).
