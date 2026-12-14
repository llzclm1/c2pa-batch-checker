# C2PA Batch Checker

**Live Web App (100% Client-Side Local Batch Scanner):** [https://c2pacheck.pages.dev](https://c2pacheck.pages.dev/)

A zero-upload browser batch inspector for **C2PA Content Credentials (JUMBF / RFC 8949 CBOR manifests)**, **COSE_Sign1 X.509 signers**, and **AI provenance disclosures** across JPEG, PNG, WebP, AVIF, and MP4 files.

## Features

- **Batch Local Inspection (Zero Upload)** — Drag and drop dozens of unpublished photos or creative deliverables at once; every byte is scanned inside browser memory.
- **True Binary JUMBF & CBOR Parsing** — Reassembles fragmented JPEG XT `APP11` (`0xFFEB`) JUMBF packets, extracts PNG `caBX` chunks, decodes RFC 8949 CBOR `c2pa.claim` / `c2pa.actions` assertions, and extracts X.509 ASN.1 certificate entities (`Adobe Inc.`, `OpenAI`, `Leica Camera AG`, `DigiCert`, etc.).
- **Dual-Layer AI Provenance Detection** — Detects both cryptographic IPTC `trainedAlgorithmicMedia` C2PA claims ([ChatGPT / DALL-E](https://c2pacheck.pages.dev/chatgpt-dalle-c2pa-checker/), [Adobe Firefly](https://c2pacheck.pages.dev/adobe-firefly-c2pa-viewer/)) and unsigned generator metadata (`ComfyUI`, `Automatic1111`, `Stable Diffusion`, `Midjourney`).
- **Remote URL Batch Scanning & `?url=` Deep Linking** — Inspect hosted CDN or social media URLs (`https://c2pacheck.pages.dev/?url=<image_url>`).
- **1-Click CSV, JSON & Markdown Audit Reports** — Export timestamped compliance logs for newsrooms, moderators, and legal review.

## GitHub Action (Marketplace)

Scan image assets in CI for C2PA / JUMBF provenance markers:

```yaml
- name: Check C2PA Content Credentials
  uses: llzclm1/c2pa-batch-checker@v1.1.0
  with:
    directory: public/images
```

Then inspect full X.509 signer chains and assertions locally at **[c2pacheck.pages.dev](https://c2pacheck.pages.dev/)**.

## Local Development

```bash
npm install
npm run dev
```

## Guides & Extensions

- [How to Batch Check Images for C2PA Content Credentials & ChatGPT/Firefly AI Metadata in the Browser](https://dev.to/_2e12bb8d2f49bd2dae31f/how-to-batch-check-images-for-c2pa-content-credentials-chatgptfirefly-ai-metadata-in-the-browser-934)
- [Chrome / Edge Right-Click Extension Guide](./browser-extension/STORE_LISTING.md)

## License

MIT
