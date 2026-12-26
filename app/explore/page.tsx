"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { sizedImage } from "@/lib/client";
import Link from "next/link";
import {
  ApiError,
  fetchPosts,
  toggleSavedApi,
  type ApiPost,
} from "@/lib/gigs";
import { fetchOwnProfile } from "@/lib/profile";
import ApplyButton from "@/components/ApplyButton";
import styles from "@/components/gigs/gigs.module.css";

export default function ExplorePage() {
  const [items, setItems] = useState<ApiPost[]>([]);
  const [signedOut, setSignedOut] = useState(false);
  const [viewer, setViewer] = useState<{ id: string; role: string } | null>(null);
  const [mineOnly, setMineOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [savingId, setSavingId] = useState<string | null>(null);
  const mineRef = useRef(false);
  const firstLoad = useRef(true);

  const requestSeq = useRef(0);
  const load = useCallback(async (term: string) => {
    const seq = ++requestSeq.current;
    setLoading(true);
    try {
      const posts = await fetchPosts({
        type: "gig",
        q: term.trim() || undefined,
        mine: mineRef.current || undefined,
      });
      if (seq !== requestSeq.current) return;
      setItems(posts);
      setError("");
    } catch (err) {
      if (seq !== requestSeq.current) return;
      if (err instanceof ApiError && err.status === 401 && mineRef.current) {
        setSignedOut(true);
        setItems([]);
        setError("");
      } else {
        setError(
          `Gigs could not be loaded. ${err instanceof Error ? err.message : "Please try again."}`
        );
      }
    } finally {
      if (seq === requestSeq.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const mine = params.get("mine") === "1";
    const initialQ = params.get("q") || "";
    mineRef.current = mine;
    setMineOnly(mine);
    setSearch(initialQ);
    void fetchOwnProfile().then((result) => { setSignedOut(result.signedOut); if (result.profile) setViewer({ id: result.profile.id, role: result.profile.role }); });
    void load(initialQ);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Debounced server search (GET /api/posts?type=gig&q=).
  useEffect(() => {
    if (firstLoad.current) {
      firstLoad.current = false;
      return;
    }
    const timer = window.setTimeout(() => void load(search), 400);
    return () => window.clearTimeout(timer);
  }, [search, load]);

  const savedCount = items.filter((gig) => gig.saved).length;

  async function toggleSaved(gig: ApiPost) {
    if (signedOut) {
      setError("Sign in to save gigs.");
      return;
    }
    if (savingId) return;
    setSavingId(gig.id);
    try {
      await toggleSavedApi(gig.id, gig.saved);
      setItems((current) =>
        current.map((item) => (item.id === gig.id ? { ...item, saved: !item.saved } : item))
      );
      setNotice(gig.saved ? "Removed from saved gigs." : "Gig saved.");
      setError("");
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setSignedOut(true);
        setError("Sign in to save gigs.");
      } else {
        setError(`Save failed. ${err instanceof Error ? err.message : "Please try again."}`);
      }
    } finally {
      setSavingId(null);
    }
  }

  return (
    <div className={styles.wrap}>
      <header className={styles.nav}>
        <Link className={styles.brand} href="/feed">
          Tala<span>ash</span>
        </Link>
        <nav className={styles.links}>
          <Link className={styles.link} href="/feed">
            Feed
          </Link>
          <Link className={`${styles.link} ${styles.linkActive}`} href="/explore">
            Explore Gigs
          </Link>
          <Link className={styles.link} href="/saved">
            Saved{savedCount > 0 ? ` (${savedCount})` : ""}
          </Link>
        </nav>
      </header>
      <div className={styles.head}>
        <div>
          <h1>{mineOnly ? "My Gigs" : "Explore Gigs"}</h1>
          <p className={styles.sub}>
            {mineOnly
              ? "Gigs you have posted on Talaash."
              : "Real gigs posted on Talaash. Gigs matching your skills come first, with the match shown."}
          </p>
          {mineOnly && (
            <p className={styles.sub}>
              <Link href="/explore">Back to all gigs</Link>
            </p>
          )}
        </div>
      </div>
      <div className={styles.controls}>
        <div className={styles.searchRow}>
          <input
            type="text"
            maxLength={100}
            className={styles.search}
            placeholder="Search gigs by title or seller..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>
      {signedOut && mineOnly && (
        <p className={styles.empty}>
          Sign in to see your gigs. <Link href="/auth">Sign in</Link>
        </p>
      )}
      {error && (
        <p className={styles.empty} style={{ color: "#b91c1c" }}>
          {error} {signedOut && <Link href="/auth">Sign in</Link>}
        </p>
      )}
      {notice && !error && <p className={styles.count}>{notice}</p>}
      {loading ? (
        <p className={styles.loading}>Loading gigs...</p>
      ) : items.length === 0 ? (
        <p className={styles.empty}>
          {search.trim()
            ? "No gigs match your search."
            : mineOnly
              ? "You have not posted a gig yet. Create one from your feed."
              : "No gigs have been posted yet. Create the first one from your feed."}{" "}
          <Link href="/feed">Go to feed</Link>
        </p>
      ) : (
        <>
          <p className={styles.count}>
            Showing {items.length} gig{items.length === 1 ? "" : "s"}
            {search.trim() ? ` for "${search.trim()}"` : ""}
          </p>
          <div className={styles.grid}>
            {items.map((gig) => {
              const author = gig.author;
              const image = gig.media.find((media) => media.type === "image")?.url;
              return (
                <article key={gig.id} className={`${styles.card}${gig.saved ? ` ${styles.cardSaved}` : ""}`}>
                  {image && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img onError={(event) => { event.currentTarget.style.display = "none"; }} className={styles.cardImg} src={sizedImage(image, 800)} alt={gig.title || "Gig"} loading="lazy" />
                  )}
                  <div className={styles.cardBody}>
                    <div className={styles.cardTop}>
                      <span className={styles.chip}>Gig</span>
                    </div>
                    <h3 className={styles.cardTitle}>{gig.title || "Untitled gig"}</h3>
                    <p className={styles.creator}>
                      <span className={styles.avatar}>
                        {author.avatar_url ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img onError={(event) => { event.currentTarget.style.display = "none"; }} src={sizedImage(author.avatar_url, 80)} width={40} height={40} loading="lazy" alt="" style={{ width: "100%", height: "100%", objectFit: "cover", borderRadius: "inherit" }} />
                        ) : (
                          author.name.slice(0, 1) || "?"
                        )}
                      </span>{" "}
                      <Link href={`/u/${author.id}`} className="hover:underline">
                        {(author.role === "Client" && author.company_name) || author.name || "Talaash member"}
                      </Link>
                      {author.verified ? " ✓" : ""}
                      <span style={{ display: "block", fontSize: 12, color: "#9ca3af" }}>
                        {author.role === "Client" ? "Company" : author.role || "Member"} · {gig.application_count} application{gig.application_count === 1 ? "" : "s"}
                      </span>
                    </p>
                    {gig.match_reason && (
                      <p style={{ display: "inline-block", marginTop: 8, borderRadius: 999, background: "#d1fae5", color: "#065f46", padding: "4px 10px", fontSize: 12, fontWeight: 700 }}>
                        ★ {gig.match_reason}
                      </p>
                    )}
                    {gig.skills.length > 0 && (
                      <p style={{ marginTop: 8, fontSize: 12, color: "#6b7280" }}>{gig.skills.join(" · ")}</p>
                    )}
                    <div className={styles.priceRow}>
                      <span className={styles.price}>
                        {gig.price !== null ? (
                          <>
                            Starting at <strong>${gig.price}</strong>
                          </>
                        ) : (
                          "Price on request"
                        )}
                      </span>
                    </div>
                    <div className={styles.actions}>
                      <Link className={`${styles.btn} ${styles.btnGhost}`} href={`/explore/${gig.id}`}>
                        View Details
                      </Link>
                      <ApplyButton
                        postId={gig.id}
                        applied={gig.applied}
                        applicationCount={gig.application_count}
                        isOwner={Boolean(viewer && viewer.id === author.id)}
                        viewerRole={viewer?.role || null}
                        signedOut={signedOut}
                        onApplied={() => setItems((current) => current.map((item) => item.id === gig.id ? { ...item, applied: true, application_count: item.application_count + 1 } : item))}
                        onError={setError}
                        onNotice={setNotice}
                        className={styles.btn}
                      />
                      <button
                        type="button"
                        disabled={savingId === gig.id}
                        className={`${styles.btn}${gig.saved ? ` ${styles.btnSaved}` : ""}`}
                        onClick={() => void toggleSaved(gig)}
                      >
                        {savingId === gig.id ? "Saving..." : gig.saved ? "★ Saved" : "☆ Save Gig"}
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
