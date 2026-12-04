// @vitest-environment jsdom
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Progress } from "./progress";

describe("Progress", () => {
  it("passes clamped determinate value to the Radix root for aria-valuenow", () => {
    const html = renderToStaticMarkup(<Progress value={145} />);
    expect(html).toContain('aria-valuenow="100"');
    expect(html).toContain("translateX(-0%)");

    const negativeHtml = renderToStaticMarkup(<Progress value={-10} />);
    expect(negativeHtml).toContain('aria-valuenow="0"');
    expect(negativeHtml).toContain("translateX(-100%)");
  });
});
