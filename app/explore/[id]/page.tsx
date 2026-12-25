"use client";

import { FormEvent, useEffect, useState } from "react";
import { sizedImage } from "@/lib/client";
import Link from "next/link";
import {
  ApiError,
  apiFetch,
  fetchPosts,
  normalizeComment,
  timeAgo,
  toggleSavedApi,
  type ApiPost,
} from "@/lib/gigs";
import { fetchOwnProfile } from "@/lib/profile";
import {
  ESCROW_ACCOUNT_TITLE,
  ESCROW_NUMBER_DISPLAY,
  ESCROW_STATUS_LABELS,
  PAYMENT_METHODS,
  paymentMethodLabel,
} from "@/lib/payment";
import styles from "@/components/gigs/gigs.module.css";

// NOTE: there is no GET /api/posts/[id] in the contract, so the detail page
// fetches the gig list (then all posts as a fallback for shared non-gig
// links) and finds the id client-side. Limitation: a post outside the
// backend's list limit will show as "not found" here.
export default function GigDetailPage({ params }: { params: { id: string } }) {
  const [gig, setGig] = useState<ApiPost | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [signedOut, setSignedOut] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState("");
  const [notFound, setNotFound] = useState(false);
  const [escrowAmount, setEscrowAmount] = useState("");
  const [escrowMethod, setEscrowMethod] = useState("jazzcash");
  const [escrowNumber, setEscrowNumber] = useState("");
  const [escrowTid, setEscrowTid] = useState("");
  const [myEscrows, setMyEscrows] = useState<
    { id: string; amount_pkr: number; method: string; status: string }[]
  >([]);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      const [profileResult, gigs] = await Promise.all([
        fetchOwnProfile(),
        fetchPosts({ type: "gig" }).catch((err: unknown) => {
          if (!cancelled) {
            setError(
              `This gig could not be loaded. ${err instanceof Error ? err.message : "Please try again."}`
            );
          }
          return [] as ApiPost[];
        }),
      ]);
      if (cancelled) return;
      setUserId(profileResult.profile?.id || null);
      setSignedOut(profileResult.signedOut);
      let found = gigs.find((post) => post.id === params.id) || null;
      if (!found) {
        try {
          const all = await fetchPosts();
          found = all.find((post) => post.id === params.id) || null;
        } catch {
          // Keep the original gig-list error / not-found state visible below.
        }
      }
      if (cancelled) return;
      setGig(found);
      setNotFound(!found);
      setLoading(false);
      if (found && profileResult.profile?.id) {
        try {
          const payload = await apiFetch<{ escrows?: any[] }>("/api/escrow");
          if (!cancelled && Array.isArray(payload.escrows)) {
            setMyEscrows(
              payload.escrows.filter((row) => row.post_id === found.id),
            );
          }
        } catch {
          // Payment history is extra context; the form still works.
        }
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [params.id]);

  function requireSignIn(action: string): boolean {
    if (signedOut || !userId) {
      setError(`Sign in to ${action}.`);
      return false;
    }
    return true;
  }

  async function toggleSaved() {
    if (!gig || busy || !requireSignIn("save this gig")) return;
    setBusy("save");
    try {
      await toggleSavedApi(gig.id, gig.saved);
      setGig({ ...gig, saved: !gig.saved });
      setNotice(gig.saved ? "Removed from saved gigs." : "Gig saved.");
      setError("");
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) setSignedOut(true);
      setError(`Save failed. ${err instanceof Error ? err.message : "Please try again."}`);
    } finally {
      setBusy("");
    }
  }

  async function toggleLike() {
    if (!gig || busy || !requireSignIn("like this gig")) return;
    setBusy("like");
    try {
      const payload = await apiFetch<{ likes?: unknown[]; liked?: boolean }>(
        `/api/posts/${gig.id}/like`,
        { method: "POST" }
      );
      const likes = Array.isArray(payload.likes)
        ? payload.likes.map((like) => String(like))
        : payload.liked
          ? [...gig.likes, userId as string]
          : gig.likes.filter((id) => id !== userId);
      setGig({ ...gig, likes });
      setError("");
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) setSignedOut(true);
      setError(`Like failed. ${err instanceof Error ? err.message : "Please try again."}`);
    } finally {
      setBusy("");
    }
  }

  async function addComment(event: FormEvent) {
    event.preventDefault();
    if (!gig || busy || !comment.trim() || !requireSignIn("comment")) return;
    setBusy("comment");
    try {
      const payload = await apiFetch<{ comment?: unknown }>(`/api/posts/${gig.id}/comments`, {
        method: "POST",
        body: JSON.stringify({ body: comment.trim() }),
      });
      const created = payload.comment ? normalizeComment(payload.comment) : null;
      if (created && created.id) {
        setGig({ ...gig, comments: [...gig.comments, created] });
      } else {
        setNotice("Comment posted. Reload to see it.");
      }
      setComment("");
      setError("");
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) setSignedOut(true);
      setError(`Comment failed. ${err instanceof Error ? err.message : "Please try again."}`);
    } finally {
      setBusy("");
    }
  }

  async function submitEscrow(event: FormEvent) {
    event.preventDefault();
    if (!gig || busy || !requireSignIn("fund escrow")) return;
    setBusy("escrow");
    setError("");
    setNotice("");
    try {
      const payload = await apiFetch<{ escrow?: any }>("/api/escrow", {
        method: "POST",
        body: JSON.stringify({
          post_id: gig.id,
          amount_pkr: Number(escrowAmount),
          method: escrowMethod,
          payer_number: escrowNumber,
          tid: escrowTid.trim(),
        }),
      });
      if (payload.escrow) {
        setMyEscrows((rows) => [payload.escrow, ...rows]);
      }
      setEscrowTid("");
      setNotice(
        "Payment submitted. A Talaash admin will verify your TID before the escrow is marked funded.",
      );
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) setSignedOut(true);
      setError(
        `Payment could not be submitted. ${err instanceof Error ? err.message : "Please try again."}`,
      );
    } finally {
      setBusy("");
    }
  }

  const author = gig?.author || null;
  const image = gig?.media.find((media) => media.type === "image")?.url;
  const video = gig?.media.find((media) => media.type === "video")?.url;
  const liked = Boolean(gig && userId && gig.likes.includes(userId));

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
            Saved
          </Link>
        </nav>
      </header>
      {loading ? (
        <p className={styles.loading}>Loading gig...</p>
      ) : !gig ? (
        <p className={styles.empty}>
          {error ||
            (notFound
              ? "This gig could not be found. It may have been removed."
              : "This gig could not be loaded.")}{" "}
          <Link href="/explore">Back to gigs</Link>
        </p>
      ) : (
        <div className={styles.detailBox}>
          {image && (
            // eslint-disable-next-line @next/next/no-img-element
            <a href={image} target="_blank" rel="noreferrer" title="View full photo">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img onError={(event) => { event.currentTarget.style.display = "none"; }} className={styles.heroImg} src={sizedImage(image, 1200)} alt={gig.title || "Gig"} loading="lazy" />
            </a>
          )}
          {video && <video className={styles.heroImg} src={video} controls />}
          <h1>{gig.title || "Untitled gig"}</h1>
          <p className={styles.creator}>
            <span className={styles.avatar}>
              {author?.avatar_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img onError={(event) => { event.currentTarget.style.display = "none"; }} src={sizedImage(author.avatar_url, 80)} width={40} height={40} loading="lazy" alt="" style={{ width: "100%", height: "100%", objectFit: "cover", borderRadius: "inherit" }} />
              ) : (
                author?.name?.slice(0, 1) || "?"
              )}
            </span>{" "}
            {author?.id ? (
              <Link href={`/u/${author.id}`} className="hover:underline">
                {author.name || "Talaash member"}
              </Link>
            ) : (
              author?.name || "Talaash member"
            )}
            {author?.verified ? " ✓" : ""}
            {author?.role ? ` · ${author.role}` : ""}
          </p>
          <p className={styles.desc}>{gig.body}</p>
          <div className={styles.detailsGrid}>
            <div>
              <strong>{gig.price !== null ? `$${gig.price}` : "On request"}</strong>
              <span>Starting price</span>
            </div>
            <div>
              <strong>
                {gig.created_at ? new Date(gig.created_at).toLocaleDateString() : "—"}
              </strong>
              <span>Posted</span>
            </div>
            <div>
              <strong>{gig.likes.length}</strong>
              <span>Likes</span>
            </div>
            <div>
              <strong>{gig.comments.length}</strong>
              <span>Comments</span>
            </div>
          </div>
          {error && (
            <p style={{ color: "#b91c1c", fontWeight: 600 }}>
              {error} {signedOut && <Link href="/auth">Sign in</Link>}
            </p>
          )}
          {notice && !error && <p style={{ color: "#047857", fontWeight: 600 }}>{notice}</p>}
          <div className={styles.actions}>
            {author && author.id !== userId && (
              <Link className={styles.btn} href={`/messages?to=${author.id}`}>
                Message seller
              </Link>
            )}
            {author && (
              <Link className={`${styles.btn} ${styles.btnGhost}`} href={`/u/${author.id}`}>
                View profile
              </Link>
            )}
            <button
              type="button"
              disabled={busy === "like"}
              className={`${styles.btn} ${styles.btnGhost}`}
              onClick={() => void toggleLike()}
            >
              {busy === "like" ? "Please wait..." : liked ? "♥ Liked" : "♡ Like"} ({gig.likes.length})
            </button>
            <button
              type="button"
              disabled={busy === "save"}
              className={`${styles.btn} ${styles.btnGhost}`}
              onClick={() => void toggleSaved()}
            >
              {busy === "save" ? "Saving..." : gig.saved ? "★ Saved" : "☆ Save Gig"}
            </button>
          </div>

          {author && author.id !== userId && gig.post_type !== "post" && (
            <section
              aria-label="Pay with escrow"
              style={{
                marginTop: 32,
                border: "1px solid #e5e7eb",
                borderRadius: 16,
                padding: 20,
                background: "#fbfaf7",
              }}
            >
              <h2 style={{ marginTop: 0 }}>Pay safely with escrow</h2>
              <p className={styles.desc}>
                Agree the price with the seller first. Then send it by
                JazzCash or Easypaisa to <strong>{ESCROW_NUMBER_DISPLAY}</strong>{" "}
                ({ESCROW_ACCOUNT_TITLE}) and submit your Transaction ID
                below. A Talaash admin verifies the payment and holds it in
                escrow until the work is delivered. Card checkout is not
                available yet.
              </p>
              {myEscrows.length > 0 && (
                <ul className={styles.desc}>
                  {myEscrows.map((row) => (
                    <li key={row.id}>
                      PKR {row.amount_pkr.toLocaleString("en-US")} via{" "}
                      {paymentMethodLabel(row.method)} —{" "}
                      <strong>
                        {ESCROW_STATUS_LABELS[row.status] || row.status}
                      </strong>
                    </li>
                  ))}
                </ul>
              )}
              {signedOut ? (
                <p className={styles.empty}>
                  Sign in to fund escrow. <Link href="/auth">Sign in</Link>
                </p>
              ) : (
                <form onSubmit={submitEscrow}>
                  <div
                    style={{
                      display: "grid",
                      gap: 10,
                      gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
                    }}
                  >
                    <label>
                      Amount (PKR)
                      <input
                        className={styles.search}
                        inputMode="numeric"
                        required
                        min={1}
                        max={10000000}
                        value={escrowAmount}
                        onChange={(event) => setEscrowAmount(event.target.value)}
                        placeholder="e.g. 5000"
                      />
                    </label>
                    <label>
                      Method
                      <select
                        className={styles.search}
                        value={escrowMethod}
                        onChange={(event) => setEscrowMethod(event.target.value)}
                      >
                        {PAYMENT_METHODS.map((method) => (
                          <option key={method.value} value={method.value}>
                            {method.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Number you paid from
                      <input
                        className={styles.search}
                        required
                        maxLength={15}
                        value={escrowNumber}
                        onChange={(event) => setEscrowNumber(event.target.value)}
                        placeholder="03XX-XXXXXXX"
                      />
                    </label>
                    <label>
                      Transaction ID (TID)
                      <input
                        className={styles.search}
                        required
                        maxLength={30}
                        value={escrowTid}
                        onChange={(event) => setEscrowTid(event.target.value)}
                        placeholder="From your receipt"
                      />
                    </label>
                  </div>
                  <button
                    type="submit"
                    disabled={busy === "escrow"}
                    className={styles.btn}
                    style={{ marginTop: 14 }}
                  >
                    {busy === "escrow"
                      ? "Submitting..."
                      : "Submit payment for verification"}
                  </button>
                </form>
              )}
            </section>
          )}

          <h2 style={{ marginTop: 32 }}>Comments</h2>
          {gig.comments.length === 0 ? (
            <p className={styles.desc}>No comments yet. Ask the seller a question.</p>
          ) : (
            gig.comments.map((item) => (
              <div key={item.id} style={{ borderTop: "1px solid #e5e7eb", padding: "12px 0", display: "flex", gap: 12, alignItems: "flex-start" }}>
                {item.author.id ? (
                  <Link href={`/u/${item.author.id}`} aria-label={`View ${item.author.name}'s profile`}>
                    <span className={styles.avatar}>
                      {item.author.avatar_url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img onError={(event) => { event.currentTarget.style.display = "none"; }} src={sizedImage(item.author.avatar_url, 80)} width={40} height={40} loading="lazy" alt="" style={{ width: "100%", height: "100%", objectFit: "cover", borderRadius: "inherit" }} />
                      ) : (
                        item.author.name.slice(0, 1) || "?"
                      )}
                    </span>
                  </Link>
                ) : (
                  <span className={styles.avatar}>{item.author.name.slice(0, 1) || "?"}</span>
                )}
                <div>
                  {item.author.id ? <Link href={`/u/${item.author.id}`} className="font-bold hover:underline">{item.author.name}</Link> : <strong>{item.author.name}</strong>}
                  {item.created_at && (
                    <small style={{ color: "#9ca3af", marginLeft: 8 }}>{timeAgo(item.created_at)}</small>
                  )}
                  <p className={styles.desc} style={{ margin: "4px 0 0" }}>
                    {item.body}
                  </p>
                </div>
              </div>
            ))
          )}
          {signedOut ? (
            <p className={styles.empty}>
              Sign in to comment. <Link href="/auth">Sign in</Link>
            </p>
          ) : (
            <form onSubmit={addComment} className={styles.searchRow} style={{ marginTop: 16 }}>
              <input
                className={styles.search}
                maxLength={1000}
                value={comment}
                onChange={(event) => setComment(event.target.value)}
                placeholder="Write a comment..."
              />
              <button type="submit" disabled={busy === "comment" || !comment.trim()} className={styles.btn}>
                {busy === "comment" ? "Posting..." : "Comment"}
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
