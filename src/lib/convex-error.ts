// Turn an error from a Convex call into a short message for staff screens.
export function messageOf(error: unknown, fallback = "Something went wrong. Please try again."): string {
  const data = (error as { data?: unknown } | null)?.data;
  if (data && typeof data === "object" && "message" in data) return String((data as { message: unknown }).message);
  if (error instanceof Error && error.message) {
    // Convex wraps server errors as "[CONVEX ...] Server Error Uncaught Error: <message> at handler ..."
    const m = error.message.match(/Uncaught (?:Error|ConvexError): (.*?)(?:\n|\s+at |$)/);
    return m ? m[1] : fallback;
  }
  return fallback;
}

