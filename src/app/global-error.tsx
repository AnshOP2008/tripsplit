"use client";

/** Last-resort error screen if the root layout itself fails. It can't use the app's CSS, so styles are inline. */
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          fontFamily: "system-ui, sans-serif",
          background: "#FFFDF5",
          color: "#111110",
        }}
      >
        <title>Something went wrong · TripSplit</title>
        <main style={{ maxWidth: 420, margin: "15vh auto", padding: 24, textAlign: "center" }}>
          <h1 style={{ fontSize: 24 }}>TripSplit couldn&apos;t load</h1>
          <p>Your trips are safe in the cloud. Please try again.</p>
          <button
            type="button"
            onClick={() => retry()}
            style={{
              marginTop: 12,
              padding: "10px 18px",
              border: "2px solid #111110",
              borderRadius: 10,
              background: "#C6F432",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
