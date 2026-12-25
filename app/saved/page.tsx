"use client";

import { useEffect, useState } from "react";
import { sizedImage } from "@/lib/client";
import Link from "next/link";
import { ApiError, apiFetch, normalizePost, type ApiPost } from "@/lib/gigs";
import ApplyButton from "@/components/ApplyButton";
import { fetchOwnProfile } from "@/lib/profile";
import styles from "@/components/gigs/gigs.module.css";

type SavedEntry = { id: string; post: ApiPost };

function normalizeSaved(raw: unknown): SavedEntry | null {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  // Contract: {id, post}. Tolerate raw {postId: {...populated post}} too.
  const postRaw = r.post ?? r.postId;
  if (!postRaw || typeof postRaw !== "object") return null;
  const post = normalizePost({ ...(postRaw as Record<string, unknown>), saved: true });
  if (!post.id) return null;
  return { id: String(r.id ?? r._id ?? post.id), post };
}

export default function SavedPage() {
  const [items, setItems] = useState<SavedEntry[]>([]);
  const [signedOut, setSignedOut] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [viewer, setViewer] = useState<{ id: string; role: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const payload = await apiFetch<{ saved?: unknown[] }>("/api/saved");
        if (cancelled) return;
        setItems(
          (payload.saved || [])
            .map(normalizeSaved)
            .filter((entry): entry is SavedEntry => Boolean(entry))
        );
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 401) {
          setSignedOut(true);
        } else {
          setError(
            `Saved posts could not be loaded. ${err instanceof Error ? err.message : "Please try again."}`
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    void fetchOwnProfile().then((result) => { if (result.profile) setViewer({ id: result.profile.id, role: result.profile.role }); });
    return () => {
      cancelled = true;
    };
  }, []);

  async function unsave(entry: SavedEntry) {
    if (removingId) return;
    setRemovingId(entry.post.id);
    try {
      await apiFetch(`/api/saved?post_id=${encodeURIComponent(entry.post.id)}`, {
        method: "DELETE",
      });
      setItems((current) => current.filter((item) => item.post.id !== entry.post.id));
      setNotice("Removed from saved items.");
      setError("");
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) setSignedOut(true);
      setError(`Remove failed. ${err instanceof Error ? err.message : "Please try again."}`);
    } finally {
      setRemovingId(null);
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
          <Link className={styles.link} href="/explore">
            Explore Gigs
          </Link>
          <Link className={`${styles.link} ${styles.linkActive}`} href="/saved">
            Saved
          </Link>
        </nav>
      </header>
      <h1 style={{ color: "#111827" }}>Saved posts &amp; gigs</h1>
      {error && (
        <p className={styles.empty} style={{ color: "#b91c1c" }}>
          {error}
        </p>
      )}
      {notice && !error && <p className={styles.count}>{notice}</p>}
      {loading ? (
        <p className={styles.loading}>Loading saved items...</p>
      ) : signedOut ? (
        <p className={styles.empty}>
          Sign in to see your saved posts. <Link href="/auth">Sign in</Link>
        </p>
      ) : items.length === 0 ? (
        <div className={styles.empty}>
          <p>You have not saved anything yet. Use Save on any post or gig.</p>
          <Link className={styles.btn} href="/explore">
            Explore Gigs
          </Link>
        </div>
      ) : (
        <>
          <p className={styles.count}>
            {items.length} saved item{items.length > 1 ? "s" : ""}
          </p>
          <div className={styles.grid}>
            {items.map(({ id, post: item }) => {
              const author = item.author;
              const image = item.media.find((media) => media.type === "image")?.url;
              return (
                <article key={id} className={styles.card}>
                  {image && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img onError={(event) => { event.currentTarget.style.display = "none"; }} className={styles.cardImg} src={sizedImage(image, 800)} alt={item.title || "Saved item"} loading="lazy" />
                  )}
                  <div className={styles.cardBody}>
                    <div className={styles.cardTop}>
                      <span className={styles.chip}>{item.post_type}</span>
                    </div>
                    <h3 className={styles.cardTitle}>{item.title || item.body.slice(0, 80)}</h3>
                    <p className={styles.creator}>
                      <span className={styles.avatar}>
                        {author.avatar_url ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img onError={(event) => { event.currentTarget.style.display = "none"; }} src={sizedImage(author.avatar_url, 80)} width={40} height={40} loading="lazy" alt="" style={{ width: "100%", height: "100%", objectFit: "cover", borderRadius: "inherit" }} />
                        ) : (
                          author.name.slice(0, 1) || "?"
                        )}
                      </span>{" "}
                      {(author.role === "Client" && author.company_name) || author.name || "Talaash member"}{author.role === "Client" ? " · Company" : ""}
                    </p>
                    {item.match_reason && <p style={{ display: "inline-block", borderRadius: 999, background: "#d1fae5", color: "#065f46", padding: "4px 10px", fontSize: 12, fontWeight: 700 }}>★ {item.match_reason}</p>}
                    {item.skills.length > 0 && <p style={{ marginTop: 8, fontSize: 12, color: "#6b7280" }}>{item.skills.join(" · ")}</p>}
                    {item.price !== null && (
                      <div className={styles.priceRow}>
                        <span className={styles.price}>
                          Starting at <strong>${item.price}</strong>
                        </span>
                      </div>
                    )}
                    <div className={styles.actions}>
                      <Link
                        className={`${styles.btn} ${styles.btnGhost}`}
                        href={item.post_type === "gig" ? `/explore/${item.id}` : `/feed#post-${item.id}`}
                      >
                        View
                      </Link>
                      {item.post_type !== "post" && (
                        <ApplyButton
                          postId={item.id}
                          applied={item.applied}
                          isOwner={Boolean(viewer && viewer.id === author.id)}
                          viewerRole={viewer?.role || null}
                          onApplied={() => setItems((current) => current.map((entry) => entry.post.id === item.id ? { ...entry, post: { ...entry.post, applied: true } } : entry))}
                          onError={setError}
                          onNotice={setNotice}
                          className={styles.btn}
                        />
                      )}
                      <button
                        type="button"
                        disabled={removingId === item.id}
                        className={styles.btn}
                        onClick={() => void unsave({ id, post: item })}
                      >
                        {removingId === item.id ? "Removing..." : "Remove"}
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
