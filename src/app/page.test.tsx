import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import Home from "@/app/page";

describe("Home", () => {
  it("시작 안내 제목을 표시한다", () => {
    render(<Home />);

    expect(
      screen.getByRole("heading", {
        level: 1,
        name: "To get started, edit the page.tsx file.",
      }),
    ).toBeInTheDocument();
  });

  it("Next.js 문서 링크를 표시한다", () => {
    render(<Home />);

    expect(
      screen.getByRole("link", { name: "Documentation" }),
    ).toHaveAttribute(
      "href",
      "https://nextjs.org/docs?utm_source=create-next-app&utm_medium=appdir-template-tw&utm_campaign=create-next-app",
    );
  });
});
