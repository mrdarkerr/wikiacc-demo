import { afterEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

async function renderDelivery(sharebox = true) {
  const { DeliveryContentList } = await import("../components/order-delivery-content");
  return renderToStaticMarkup(createElement(DeliveryContentList, {
    deliveries: [{
      id: "download-test",
      contentSnapshot: "test-license",
      ...(sharebox ? { sharebox: {
        licenseKey: "test-license", expiresAt: "2030-01-01T00:00:00Z", validityDays: 30,
      } } : {}),
    }],
  }));
}

afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); });

describe("ShareBox order download links", () => {
  it("renders the currently hosted Android and Windows versions", async () => {
    vi.stubEnv("NEXT_PUBLIC_SHAREBOX_ANDROID_DOWNLOAD_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SHAREBOX_WINDOWS_DOWNLOAD_URL", "");
    const html = await renderDelivery();
    expect(html).toContain('href="https://wikiacc.ir/dl/sharebox-android-v0.8.0-release.apk"');
    expect(html).toContain('href="https://wikiacc.ir/dl/ShareBox-0.2.5-x64-Setup.exe"');
    expect(html).not.toContain("v0.7.7");
    expect(html).not.toContain("ShareBox-0.2.4");
  });

  it("preserves explicit build-time download overrides", async () => {
    vi.stubEnv("NEXT_PUBLIC_SHAREBOX_ANDROID_DOWNLOAD_URL", " https://example.com/android.apk ");
    vi.stubEnv("NEXT_PUBLIC_SHAREBOX_WINDOWS_DOWNLOAD_URL", " https://example.com/windows.exe ");
    const html = await renderDelivery();
    expect(html).toContain('href="https://example.com/android.apk"');
    expect(html).toContain('href="https://example.com/windows.exe"');
  });

  it("does not add app downloads to other product deliveries", async () => {
    expect(await renderDelivery(false)).not.toContain("href=");
  });
});
