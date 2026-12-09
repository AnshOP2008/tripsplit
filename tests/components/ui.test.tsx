// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { Plane } from "lucide-react";
import { Avatar, BalanceChip, EmptyState, Field, Money, Spinner } from "@/components/bits";
import { Markdown } from "@/components/markdown";
import { StatusPage } from "@/components/status-page";

/** Component tests (React Testing Library): what users and assistive tech actually get from shared UI pieces. */
afterEach(cleanup);

describe("AI replies rendered as Markdown (XSS-safe)", () => {
  it("renders bold text, lists and links that open safely in a new tab", () => {
    render(
      <Markdown
        text={
          "**Pushkar** food:\n\n- Malpua\n- [Map](https://www.google.com/maps/search/?api=1&query=Pushkar)"
        }
      />,
    );
    expect(screen.getByText("Pushkar").tagName).toBe("STRONG");
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    const link = screen.getByRole("link", { name: "Map" });
    expect(link).toHaveProperty("target", "_blank");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
  });

  it("drops raw HTML from the model: no script, no event handlers, no iframes", () => {
    const { container } = render(
      <Markdown
        text={
          'Hi <script>alert(1)</script><img src=x onerror="alert(2)"><iframe src="https://evil.example"></iframe> there'
        }
      />,
    );
    expect(container.querySelector("script, img, iframe")).toBeNull();
    expect(container.innerHTML).not.toContain("onerror");
  });

  it("neutralises javascript: links", () => {
    render(<Markdown text={"[click](javascript:alert(1))"} />);
    const link = screen.queryByRole("link", { name: "click" });
    expect(link?.getAttribute("href") ?? "").not.toMatch(/^javascript:/i);
  });
});

describe("money display", () => {
  it("balance chips say owed, owes or settled in words and signs, not colour alone", () => {
    const { rerender } = render(<BalanceChip minor={490000} currency="INR" />);
    expect(screen.getByText(/\+₹4,900/)).toBeTruthy();
    rerender(<BalanceChip minor={-30000} currency="INR" />);
    expect(screen.getByText(/[−-]₹300/)).toBeTruthy();
    rerender(<BalanceChip minor={0} currency="INR" />);
    expect(screen.getByText("settled")).toBeTruthy();
  });

  it("formats amounts with tabular figures and optional colour", () => {
    render(<Money minor={240000} currency="INR" colored />);
    const el = screen.getByText("₹2,400");
    expect(el.className).toContain("tabular");
    expect(el.className).toContain("text-positive");
  });
});

describe("forms and states", () => {
  it("Field links its label to the input and shows the error instead of the hint", () => {
    const { rerender } = render(
      <Field label="Amount" htmlFor="amt" hint="In rupees">
        <input id="amt" />
      </Field>,
    );
    expect(screen.getByLabelText("Amount").id).toBe("amt");
    expect(screen.getByText("In rupees")).toBeTruthy();
    rerender(
      <Field label="Amount" htmlFor="amt" hint="In rupees" error="Enter an amount">
        <input id="amt" />
      </Field>,
    );
    expect(screen.getByText("Enter an amount")).toBeTruthy();
    expect(screen.queryByText("In rupees")).toBeNull();
  });

  it("empty states explain what to do and offer the action", () => {
    render(
      <EmptyState icon={Plane} title="No expenses yet" action={<button>Add expense</button>}>
        Add the first cost of the trip.
      </EmptyState>,
    );
    expect(screen.getByText("No expenses yet")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Add expense" })).toBeTruthy();
  });

  it("the loading spinner is announced and decorative avatars are hidden from screen readers", () => {
    render(
      <>
        <Spinner />
        <Avatar name="Riya Sharma" color="#000" />
      </>,
    );
    expect(screen.getByLabelText("Loading")).toBeTruthy();
    const avatar = screen.getByText("RS").closest("[aria-hidden]");
    expect(avatar?.getAttribute("aria-hidden")).toBe("true");
  });

  it("404 / error pages have a heading, the reason and a way home", () => {
    render(
      <StatusPage code="404" title="This page isn't on the route">
        Ask for a fresh invite link.
      </StatusPage>,
    );
    expect(
      screen.getByRole("heading", { level: 1, name: "This page isn't on the route" }),
    ).toBeTruthy();
    expect(screen.getByRole("link", { name: "Go to home" }).getAttribute("href")).toBe("/");
    expect(screen.getByRole("main").id).toBe("main");
  });
});
