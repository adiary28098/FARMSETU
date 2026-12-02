"use client";

import { FormEvent, useState } from "react";

export function FarmLocationForm({ locationName, locationState, hasLocation }: { locationName: string | null; locationState: string | null; hasLocation: boolean }) {
  const [coordinates, setCoordinates] = useState<{ latitude: number; longitude: number } | null>(null);
  const [hasCoordinates, setHasCoordinates] = useState(hasLocation);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  function chooseLocation() {
    setError("");
    if (!navigator.geolocation) {
      setError("Location is not available in this browser.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setCoordinates({
          latitude: Math.round(coords.latitude * 1000) / 1000,
          longitude: Math.round(coords.longitude * 1000) / 1000,
        });
        setNotice("Approximate farm coordinates selected.");
      },
      () => setError("Location permission was not granted."),
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 60_000 },
    );
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setError("");
    setNotice("");
    setBusy(true);
    try {
      const response = await fetch("/api/vendor/location", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          locationName: form.get("locationName"),
          locationState: form.get("locationState"),
          ...(coordinates ? { latitude: coordinates.latitude, longitude: coordinates.longitude } : {}),
          clearCoordinates: form.get("clearCoordinates") === "on",
        }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Could not save farm location.");
      setHasCoordinates(body.location.hasCoordinates);
      setCoordinates(null);
      setNotice("Farm location saved.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save farm location.");
    } finally {
      setBusy(false);
    }
  }

  return <section className="section">
    <h2>Farm location</h2>
    <p>Approximate location helps nearby buyers find your produce. Coordinates are rounded before storage and are not shown publicly.</p>
    <form onSubmit={event => void save(event)} style={{ display: "grid", gap: 12, maxWidth: 560 }}>
      <label>Village or district<input className="forminput" name="locationName" defaultValue={locationName ?? ""} maxLength={120} /></label>
      <label>State<input className="forminput" name="locationState" defaultValue={locationState ?? ""} maxLength={80} /></label>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
        <button className="outline" type="button" onClick={chooseLocation}>Share approximate farm location</button>
        {hasCoordinates && !coordinates && <label><input type="checkbox" name="clearCoordinates" /> Remove map location</label>}
        {coordinates && <small>New coordinates selected (approx. {coordinates.latitude.toFixed(3)}, {coordinates.longitude.toFixed(3)}).</small>}
      </div>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      <button className="primary" disabled={busy}>{busy ? "Saving…" : "Save farm location"}</button>
    </form>
  </section>;
}
