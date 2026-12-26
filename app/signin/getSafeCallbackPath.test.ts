import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { getSafeCallbackPath } from "./getSafeCallbackPath";

const HOST = "app.example";

describe("getSafeCallbackPath", () => {
  describe("keeps destinations on this site", () => {
    for (const path of [
      "/",
      "/2026/top14/team-builder",
      "/2027/top14/admin/backtest",
      "/2027/top14?round=3#picks",
    ]) {
      it(`keeps ${path}`, () => {
        assert.equal(getSafeCallbackPath(path, HOST), path);
      });
    }

    it("reduces an absolute URL on the site to its path", () => {
      const url = "https://app.example/2027/top14?round=3#picks";
      assert.equal(
        getSafeCallbackPath(url, HOST),
        "/2027/top14?round=3#picks",
      );
    });

    it("accepts the local dev server with its port", () => {
      const url = "http://localhost:3000/2027/top14";
      assert.equal(
        getSafeCallbackPath(url, "localhost:3000"),
        "/2027/top14",
      );
    });
  });

  describe("sends anything else to /", () => {
    const refused: [string, unknown][] = [
      ["a missing value", undefined],
      ["an empty value", ""],
      ["a repeated parameter", ["/2027/top14", "https://evil.example"]],
      ["another site", "https://evil.example/2027/top14"],
      ["a lookalike host", "https://app.example.evil.example/"],
      ["the site's name as user info", "https://app.example@evil.example/"],
      ["another port", "https://app.example:8443/"],
      ["a protocol-relative URL", "//evil.example"],
      ["three slashes", "///evil.example"],
      ["a slash and a backslash", "/\\evil.example"],
      ["two backslashes", "\\\\evil.example"],
      ["a backslash after the scheme", "https:\\\\evil.example"],
      ["a tab between slashes", "/\t/evil.example"],
      ["a newline between slashes", "/\n/evil.example"],
      ["a carriage return between slashes", "/\r/evil.example"],
      ["a leading space", " //evil.example"],
      ["a leading control character", "\u0001//evil.example"],
      ["a dot segment before two slashes", "/.//evil.example"],
      ["an encoded dot segment", "/%2e//evil.example"],
      ["a site URL with a path starting //", "https://app.example//evil.example"],
      ["a javascript: URL", "javascript:alert(1)"],
      ["a data: URL", "data:text/html,hi"],
      ["a blob: URL of the site", "blob:https://app.example/id"],
      ["a scheme without slashes", "https:evil.example"],
      ["a path without a leading slash", "evil.example"],
      ["an unparsable URL", "https://["],
    ];
    for (const [name, value] of refused) {
      it(`refuses ${name}`, () => {
        assert.equal(getSafeCallbackPath(value, HOST), "/");
      });
    }

    it("refuses an absolute URL when the site's host is unknown", () => {
      const url = "https://app.example/2027/top14";
      assert.equal(getSafeCallbackPath(url, null), "/");
    });
  });
});
