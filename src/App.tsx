import React, { useState, useEffect, useMemo } from 'react';
import {
  ShieldCheck,
  Upload,
  Download,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  HelpCircle,
  Trash2,
  Link2,
  FileJson,
  Copy,
  Check,
} from 'lucide-react';
import {
  inspectMediaFile,
  inspectRemoteUrl,
  C2paInspectionResult,
  SAMPLE_RESULTS,
  SAMPLE_OFFICIAL_C2PA_URL,
} from './lib/c2paScanner';
import { C2PA_SEO_PAGES, getCurrentC2paSeoPage } from './lib/seoPages';
import { trackEvent } from './lib/analytics';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function App() {
  const seoPage = useMemo(() => getCurrentC2paSeoPage(), []);
  const [results, setResults] = useState<C2paInspectionResult[]>([]);
  const [selected, setSelected] = useState<C2paInspectionResult | null>(null);
  const [scanning, setScanning] = useState(false);
  const [urlInput, setUrlInput] = useState('');
  const [urlError, setUrlError] = useState<string | null>(null);
  const [copiedMd, setCopiedMd] = useState(false);

  // Auto-inspect ?url=<encoded_image_url> when launched from Chrome/Edge right-click extension or shared link
  useEffect(() => {
    trackEvent('pageview');
    const params = new URLSearchParams(window.location.search);
    const paramUrl = params.get('url')?.trim();
    if (paramUrl && /^https?:\/\//i.test(paramUrl)) {
      setUrlInput(paramUrl);
      setScanning(true);
      inspectRemoteUrl(paramUrl)
        .then((res) => {
          setResults([res]);
          setSelected(res);
        })
        .catch((e) => {
          setUrlError(e instanceof Error ? e.message : 'Failed to inspect URL from query parameter.');
        })
        .finally(() => setScanning(false));
    }
  }, []);

  const handleFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;
    setScanning(true);
    setUrlError(null);
    try {
      const inspected = await Promise.all(files.map(inspectMediaFile));
      trackEvent('scan_local_files');
      setResults((prev) => [...inspected, ...prev]);
      setSelected(inspected[0]);
    } finally {
      setScanning(false);
    }
  };

  const handleUrlBatch = async () => {
    const urls = urlInput
      .split(/\r?\n/)
      .map((u) => u.trim())
      .filter((u) => /^https?:\/\//i.test(u));
    if (urls.length === 0) {
      setUrlError('Please enter at least one valid http:// or https:// media URL.');
      return;
    }
    setScanning(true);
    setUrlError(null);
    try {
      const inspected = await Promise.all(urls.map(inspectRemoteUrl));
      trackEvent('scan_remote_urls');
      setResults((prev) => [...inspected, ...prev]);
      setSelected(inspected[0]);
      setUrlInput('');
    } catch (e) {
      setUrlError(e instanceof Error ? e.message : 'Failed to inspect remote URL.');
    } finally {
      setScanning(false);
    }
  };

  const exportCsv = () => {
    const metaComment = `# Audited with C2PA Batch Checker (https://c2pacheck.pages.dev/) at ${new Date().toISOString()}`;
    const headers = [
      'File Name',
      'Size (Bytes)',
      'Status',
      'C2PA Present',
      'AI Detected',
      'Claim Generator',
      'Signer Issuer',
      'AI Tool',
      'C2PA Actions',
      'Assertions',
    ];
    const rows = results.map((r) => [
      `"${r.fileName.replace(/"/g, '""')}"`,
      r.fileSize,
      r.status,
      r.hasC2pa,
      r.aiDetected,
      `"${r.claimGenerator || ''}"`,
      `"${r.signerIssuer || ''}"`,
      `"${r.aiTool || ''}"`,
      `"${r.actions.join('; ')}"`,
      `"${r.assertions.join('; ')}"`,
    ]);
    const csv = [metaComment, headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `c2pa-batch-report-${Date.now()}.csv`;
    a.click();
    trackEvent('export_csv');
    URL.revokeObjectURL(url);
  };

  const exportJson = () => {
    const payload = {
      reportGenerator: 'C2PA Batch Checker',
      reportGeneratorUrl: 'https://c2pacheck.pages.dev/',
      generatedAt: new Date().toISOString(),
      totalScanned: results.length,
      c2paPresentCount: results.filter((r) => r.hasC2pa).length,
      aiDetectedCount: results.filter((r) => r.aiDetected).length,
      results,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `c2pa-batch-report-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const copyMarkdownReport = async () => {
    const lines = [
      `### C2PA & AI Provenance Audit Report (${results.length} files)`,
      '',
      '| File | C2PA Manifest | AI Disclosure | Generator / X.509 Signer |',
      '| :--- | :--- | :--- | :--- |',
      ...results.slice(0, 25).map(
        (r) =>
          `| \`${r.fileName}\` | ${r.hasC2pa ? 'Present' : 'None'} | ${
            r.aiDetected ? r.aiTool : 'Not detected'
          } | ${r.claimGenerator || r.signerIssuer || '—'} |`
      ),
      '',
      '_Audited locally via [C2PA Batch Checker](https://c2pacheck.pages.dev/)_',
    ];
    await navigator.clipboard.writeText(lines.join('\n'));
    setCopiedMd(true);
    setTimeout(() => setCopiedMd(false), 2200);
  };

  const c2paCount = results.filter((r) => r.hasC2pa).length;
  const aiCount = results.filter((r) => r.aiDetected).length;
  const missingCount = results.filter((r) => r.status === 'NO_CREDENTIALS').length;

  return (
    <div className="min-h-screen flex flex-col">
      <header className="bg-white border-b border-slate-200 sticky top-0 z-20">
        <div className="max-w-7xl mx-auto px-4 h-14 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <a href="/" className="flex items-center gap-2.5 hover:opacity-90">
              <ShieldCheck className="w-5 h-5 text-indigo-600" />
              <span className="font-semibold text-slate-900">C2PA Batch Checker</span>
            </a>
            <span className="hidden sm:inline-flex items-center text-xs px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
              100% Local • Zero Upload
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                setResults(SAMPLE_RESULTS);
                setSelected(SAMPLE_RESULTS[1]);
              }}
              className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-md bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-medium transition"
            >
              <Sparkles className="w-3.5 h-3.5" /> Load Sample Batch
            </button>
            {results.length > 0 && (
              <>
                <button
                  onClick={copyMarkdownReport}
                  className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-md bg-indigo-600 hover:bg-indigo-500 text-white font-medium"
                  title="Copy Markdown summary table for Slack, GitHub, or compliance notes"
                >
                  {copiedMd ? (
                    <>
                      <Check className="w-3.5 h-3.5" /> Copied!
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" /> Copy Report
                    </>
                  )}
                </button>
                <button
                  onClick={exportCsv}
                  className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-md bg-slate-900 hover:bg-slate-800 text-white font-medium"
                >
                  <Download className="w-3.5 h-3.5" /> CSV
                </button>
                <button
                  onClick={exportJson}
                  className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-md border border-slate-300 hover:bg-slate-100 text-slate-700 font-medium"
                >
                  <FileJson className="w-3.5 h-3.5" /> JSON
                </button>
                <button
                  onClick={() => {
                    setResults([]);
                    setSelected(null);
                  }}
                  className="p-1.5 rounded-md border border-slate-200 hover:bg-slate-100 text-slate-500"
                  title="Clear batch"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 py-8">
        <div className="max-w-3xl mx-auto text-center mb-6">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            {seoPage.h1}
          </h1>
          <p className="mt-2 text-sm text-slate-600">{seoPage.subtitle}</p>
        </div>

        <div className="max-w-4xl mx-auto grid grid-cols-1 md:grid-cols-2 gap-4">
          <label
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              handleFiles(e.dataTransfer.files);
            }}
            className="flex flex-col justify-center border-2 border-dashed border-slate-300 hover:border-indigo-500 rounded-xl p-6 text-center cursor-pointer bg-white shadow-sm transition"
          >
            <Upload className="w-7 h-7 text-indigo-600 mx-auto mb-2" />
            <div className="text-sm font-medium text-slate-800">
              {scanning ? 'Scanning locally...' : 'Drag & drop multiple local files'}
            </div>
            <div className="text-xs text-slate-500 mt-1">
              JPEG, PNG, WebP, AVIF, MP4. Zero server upload.
            </div>
            <input
              type="file"
              multiple
              accept="image/*,video/mp4"
              className="hidden"
              onChange={(e) => {
                if (e.target.files) handleFiles(e.target.files);
              }}
            />
          </label>

          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between gap-1.5 text-xs font-medium text-slate-700">
              <span className="inline-flex items-center gap-1.5">
                <Link2 className="w-4 h-4 text-indigo-600" /> Batch Inspect Remote Image URLs
              </span>
              <button
                type="button"
                onClick={() => setUrlInput(SAMPLE_OFFICIAL_C2PA_URL)}
                className="text-[11px] text-indigo-600 hover:underline"
              >
                Fill Official C2PA URL
              </button>
            </div>
            <textarea
              rows={3}
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="Paste one or more https:// image URLs (one per line)..."
              className="w-full rounded-lg border border-slate-200 p-2 text-xs font-mono text-slate-700 focus:outline-none focus:border-indigo-500"
            />
            {urlError && <div className="text-xs text-red-600">{urlError}</div>}
            <button
              onClick={handleUrlBatch}
              disabled={scanning}
              className="w-full py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-medium transition"
            >
              {scanning ? 'Fetching & Scanning...' : 'Inspect URLs'}
            </button>
          </div>
        </div>

        {results.length > 0 && (
          <div className="mt-8 space-y-5">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-4 rounded-xl bg-white border border-slate-200">
                <div className="text-xs text-slate-500">Total Scanned</div>
                <div className="text-2xl font-bold text-slate-900 mt-1">{results.length}</div>
              </div>
              <div className="p-4 rounded-xl bg-white border border-slate-200">
                <div className="text-xs text-slate-500">C2PA Manifest Found</div>
                <div className="text-2xl font-bold text-emerald-600 mt-1">{c2paCount}</div>
              </div>
              <div className="p-4 rounded-xl bg-white border border-slate-200">
                <div className="text-xs text-slate-500">AI Markers Detected</div>
                <div className="text-2xl font-bold text-amber-600 mt-1">{aiCount}</div>
              </div>
              <div className="p-4 rounded-xl bg-white border border-slate-200">
                <div className="text-xs text-slate-500">No Credentials</div>
                <div className="text-2xl font-bold text-slate-500 mt-1">{missingCount}</div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                      <tr>
                        <th className="px-4 py-3 font-medium">File</th>
                        <th className="px-4 py-3 font-medium">C2PA</th>
                        <th className="px-4 py-3 font-medium">AI Disclosure</th>
                        <th className="px-4 py-3 font-medium">Generator / Signer</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {results.map((item) => (
                        <tr
                          key={item.id}
                          onClick={() => setSelected(item)}
                          className={`cursor-pointer transition ${
                            selected?.id === item.id ? 'bg-indigo-50/70' : 'hover:bg-slate-50'
                          }`}
                        >
                          <td className="px-4 py-3">
                            <div className="font-medium text-slate-900 truncate max-w-[200px]">
                              {item.fileName}
                            </div>
                            <div className="text-[11px] text-slate-400">
                              {formatBytes(item.fileSize)}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            {item.hasC2pa ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-medium">
                                <CheckCircle2 className="w-3.5 h-3.5" /> Present
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 text-slate-500">
                                <HelpCircle className="w-3.5 h-3.5" /> None
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            {item.aiDetected ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 font-medium">
                                <AlertTriangle className="w-3.5 h-3.5" /> {item.aiTool}
                              </span>
                            ) : (
                              <span className="text-slate-400">Not detected</span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-slate-600">
                            {item.claimGenerator || item.signerIssuer || '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="bg-white rounded-xl border border-slate-200 p-4 h-fit">
                {selected ? (
                  <div className="space-y-4">
                    <div>
                      <div className="text-xs text-indigo-600 font-medium">Inspection Details</div>
                      <div className="text-sm font-semibold text-slate-900 break-all mt-0.5">
                        {selected.fileName}
                      </div>
                    </div>

                    <div className="space-y-1.5 text-xs">
                      <div className="font-medium text-slate-700">Findings</div>
                      {selected.rawSnippets.map((s, i) => (
                        <div
                          key={i}
                          className="p-2 rounded bg-slate-50 border border-slate-100 text-slate-700"
                        >
                          {s}
                        </div>
                      ))}
                    </div>

                    {selected.assertions.length > 0 && (
                      <div>
                        <div className="text-xs font-medium text-slate-700 mb-1.5">
                          C2PA Assertions Found
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {selected.assertions.map((a) => (
                            <span
                              key={a}
                              className="text-[11px] font-mono px-2 py-0.5 rounded bg-indigo-50 text-indigo-700"
                            >
                              {a}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="text-xs text-slate-400 py-8 text-center">
                    Select a file row to inspect its C2PA assertions and provenance findings.
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Dynamic SEO Guide & FAQ Section */}
        <section className="mt-16 pt-8 border-t border-slate-200 max-w-4xl mx-auto text-sm text-slate-600 space-y-6">
          <h2 className="text-lg font-semibold text-slate-900">{seoPage.guideHeading}</h2>
          <div className="grid sm:grid-cols-2 gap-6 text-xs leading-relaxed">
            {seoPage.sections.map((sec, idx) => (
              <div key={idx}>
                <h3 className="font-medium text-slate-900 mb-1">{sec.heading}</h3>
                <p>{sec.body}</p>
              </div>
            ))}
          </div>

          {seoPage.faqs.length > 0 && (
            <div className="pt-3 space-y-2.5">
              <h3 className="text-sm font-semibold text-slate-900">Frequently Asked Questions</h3>
              {seoPage.faqs.map((faq, idx) => (
                <div
                  key={idx}
                  className="p-3.5 rounded-lg bg-white border border-slate-200 text-xs"
                >
                  <div className="font-semibold text-slate-900">{faq.q}</div>
                  <p className="text-slate-600 mt-1 leading-relaxed">{faq.a}</p>
                </div>
              ))}
            </div>
          )}

          {/* Internal SEO Link Matrix */}
          <nav
            aria-label="C2PA Verification Guides & Checkers"
            className="pt-6 border-t border-slate-200"
          >
            <div className="text-xs font-semibold text-slate-800 mb-2.5">
              C2PA Content Credentials Checkers &amp; Guides
            </div>
            <div className="flex flex-wrap gap-2">
              {C2PA_SEO_PAGES.map((p) => {
                const href = p.slug ? `/${p.slug}/` : '/';
                const active = p.slug === seoPage.slug;
                return (
                  <a
                    key={p.slug || 'home'}
                    href={href}
                    className={`text-xs px-2.5 py-1 rounded-md border transition ${
                      active
                        ? 'bg-indigo-50 border-indigo-300 text-indigo-700 font-medium'
                        : 'bg-white border-slate-200 text-slate-600 hover:text-slate-900 hover:border-slate-300'
                    }`}
                  >
                    {p.navLabel}
                  </a>
                );
              })}
            </div>
          </nav>
        </section>
      </main>
    </div>
  );
}
