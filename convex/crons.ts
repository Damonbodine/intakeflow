import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

// Deletes expired application drafts, files that were never attached, and
// old rate-limit counters.
crons.daily("purge expired application drafts", { hourUTC: 9, minuteUTC: 15 }, internal.publicIntake.purgeExpired, {});

export default crons;
