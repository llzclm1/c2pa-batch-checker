# Chrome Web Store & Microsoft Edge Add-ons 上架文案包

可直接上传的打包文件：`/Users/caocao/Documents/gemini/c2pacheck-browser-extension.zip`

- **Chrome 开发者后台**：https://chrome.google.com/webstore/devconsole （一次性注册费 $5）
- **Microsoft Edge 合作伙伴后台**：https://partner.microsoft.com/dashboard/microsoftedge/overview （**完全免费 $0**，支持直接导入 Chrome Manifest V3 包）

---

## 1. 基础信息（直接复制粘贴）

- **Extension Name**: `C2PA & AI Image Provenance Checker`
- **Short Description (124 / 132 chars)**:
  `Right-click any image on the web to inspect C2PA Content Credentials, X.509 signers, and AI generation disclosures.`
- **Category**: `Productivity` / `Developer Tools`
- **Official URL / Homepage**: `https://c2pacheck.pages.dev/`

## 2. Detailed Description

Verify whether web images carry cryptographic C2PA Content Credentials or AI generation disclosures in one click.

**How it works:**
1. Right-click any image on any webpage and select **"Check C2PA & AI Provenance"**.
2. C2PA Batch Checker opens and inspects the image's JUMBF manifest container, RFC 8949 CBOR claims, COSE_Sign1 X.509 certificate signer (e.g., Adobe Inc., OpenAI, Leica Camera AG, DigiCert), C2PA edit actions, and IPTC `trainedAlgorithmicMedia` disclosures.
3. Click the toolbar icon anytime to batch-inspect dozens of local JPEG, PNG, WebP, AVIF, or MP4 files with 100% client-side privacy and export CSV/JSON compliance reports.

**Privacy-First & Minimal Permissions:**
- Requests **only** `contextMenus` permission (zero `<all_urls>` host access, zero background tracking, zero browsing history access).
- Only runs when you explicitly right-click an image and choose "Check C2PA & AI Provenance".

## 3. Privacy Practices（商店审核必填项，极速过审配置）

- **Single Purpose Description**:
  `Allows users to right-click an image URL to inspect its C2PA Content Credentials and AI provenance metadata on c2pacheck.pages.dev.`
- **`contextMenus` Permission Justification**:
  `Required solely to add a "Check C2PA & AI Provenance" item to the browser's image right-click context menu so users can send the clicked image's srcUrl for C2PA inspection.`
- **Are you using remote code?**: `No, I am not using Remote code`
- **Data Usage Checkboxes**: 全部勾选 **不收集任何个人数据（Does not collect or use user data）**。
