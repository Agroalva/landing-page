import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

crons.interval(
    "refresh USD/ARS exchange rate",
    { hours: 1 },
    internal.exchangeRates.refreshUsdArs,
    {},
);

// 11:00 UTC = 8:00 in Argentina. Skips itself when REPORTS_DIGEST_EMAIL is unset
// or there are no new reports.
crons.daily(
    "daily reports digest",
    { hourUTC: 11, minuteUTC: 0 },
    internal.reportsDigest.sendDailyDigest,
    {},
);

export default crons;
