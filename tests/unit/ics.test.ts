import { describe, expect, it } from "vitest";
import { buildIcs, googleCalendarUrl } from "@/lib/ics";

const trip = {
  id: "t1",
  name: "Rajasthan Trip",
  startDate: "2026-12-02",
  endDate: "2026-12-07",
  origin: "Delhi",
  destination: "Udaipur",
};
const T = (iso: string) => Date.parse(iso);

describe("calendar export", () => {
  it("has the whole trip, each stay and each journey with its mode", () => {
    const ics = buildIcs(
      trip,
      [
        { id: "a", name: "Delhi", departAt: T("2026-12-02T06:00:00Z") },
        {
          id: "b",
          name: "Jaipur",
          place: "Jaipur, Rajasthan",
          arriveAt: T("2026-12-02T11:00:00Z"),
          departAt: T("2026-12-04T05:00:00Z"),
          notes: "Hotel; pool, rooftop",
        },
        { id: "c", name: "Udaipur", arriveAt: T("2026-12-04T12:00:00Z") },
      ],
      [
        { fromId: "a", toId: "b", mode: "train" },
        { fromId: "b", toId: "c", mode: "bus" },
      ],
      T("2026-12-01T00:00:00Z"),
    );
    expect(ics.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(ics.trim().endsWith("END:VCALENDAR")).toBe(true);
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(5); // trip + 2 stays + 2 journeys
    expect(ics).toContain("DTSTART;VALUE=DATE:20261202");
    expect(ics).toContain("DTEND;VALUE=DATE:20261208"); // all-day end is exclusive
    expect(ics).toContain("SUMMARY:Delhi → Jaipur (train)");
    expect(ics).toContain("SUMMARY:Jaipur → Udaipur (bus)");
    expect(ics).toContain("DTSTART:20261202T110000Z");
    expect(ics).toContain("DESCRIPTION:Hotel\\; pool\\, rooftop"); // escaped
    for (const line of ics.split("\r\n")) expect(line.length).toBeLessThanOrEqual(75);
  });
});

describe("Google Calendar link", () => {
  it("covers the trip dates (end exclusive) and lists the route", () => {
    const url = new URL(
      googleCalendarUrl(trip, [
        { id: "a", name: "Delhi" },
        { id: "b", name: "Jaipur" },
        { id: "c", name: "Udaipur" },
      ]),
    );
    expect(url.hostname).toBe("calendar.google.com");
    expect(url.searchParams.get("action")).toBe("TEMPLATE");
    expect(url.searchParams.get("dates")).toBe("20261202/20261208");
    expect(url.searchParams.get("details")).toContain("Delhi → Jaipur → Udaipur");
  });
});
