import { Notification } from "./models";

/**
 * Create an in-app notification. Never throws: a failed notification must not
 * fail the like/comment/message that triggered it. Assumes connectDb() has
 * already run in the calling route.
 */
export async function notify(
  userId: string | null | undefined,
  type: string,
  text: string,
  link: string,
  actorId?: string | null,
) {
  if (!userId) return;
  try {
    await Notification.create({
      userId,
      type,
      text,
      link,
      ...(actorId ? { actorId } : {}),
    });
  } catch (error) {
    console.error("[notify] failed to create notification", error);
  }
}
