// Shared by the dashboard and the public report reference.
export const reports = {
  "Consent choices":
    "Counts Allow and Decline decisions recorded by the built-in banner. Allow rate divides approvals by all recorded decisions. Changes count again. No visitor IDs or page paths are stored with these events. Collection starts when this feature is installed.",
  "Traffic history":
    "Page views grouped by UTC day for up to 24 months. Expand a month to inspect daily counts. Missing days have no recorded traffic or predate collection. Year earlier shows the corresponding calendar month, which can have more recorded days than a partial month.",
  "Live viewers":
    "Tabs that signaled activity within the last 90 seconds. Visible tabs send periodic updates. One person can open multiple tabs. This count refreshes every 10 seconds and ignores the date filter.",
  "Page views":
    "Every recorded page load, refresh or tracked route change counts once. One visitor can generate many views.",
  "Bounce rate":
    "The share of eligible visits with no engagement. A visit becomes engaged after 10 seconds in a visible tab, a different page path, a tracked link or button click, or scrolling halfway down the scrollable distance. Refreshing the same path alone does not qualify. A dash means no eligible visits. Recent visits can change the rate.",
  "Bounce rate by landing page":
    "The 20 most visited entry paths. Bounces divided by visits gives each path’s bounce rate. Each visit counts once on the UTC day it started. Visits need tab storage and appear after 10 seconds.",
  "Peak daily views":
    "The most page views recorded in a single UTC day during this period. Repeat views count. No cookies are required.",
  "Distinct pages":
    "Estimated number of different recorded URL paths. Two visits to /plans with different query strings or fragments count as one page.",
  Countries:
    "The headline estimates how many different countries appeared, excluding Unknown. The ranked list counts page views per country. Both use browser time zones, which may be ambiguous or inaccurate.",
  "Traffic over time":
    "Blue shows daily page views. Purple shows bounce rate on the right axis. Gaps mean no eligible visits. Peak daily views is the busiest UTC day’s view count. When visitor recognition is enabled, orange shows distinct visitor cookies each day. A returning visitor can appear on multiple days, so adding daily visitors can exceed the period total. Today is incomplete.",
  "Top pages":
    "Up to 20 paths ranked by page views, including repeat visits. The longest bar represents the highest count.",
  Referrers:
    "Page views grouped by referring hostname. Direct includes same-host navigation and visits without a usable referrer, including referrals hidden by browser privacy settings.",
  "Visitor locations":
    "Darker shading means more views relative to the leading country. The map uses the top 20 country groups. Unmapped or unranked locations can remain gray even with traffic. Location comes from time zones, without GPS.",
  "Activity by hour":
    "Each square adds up page views for a weekday and hour in UTC across the period. Darker squares show busier hours. For example, Monday 09 covers all Mondays from 09:00 to 09:59 UTC.",
  Devices:
    "Page views grouped by browser width at load. Mobile is under 640 CSS pixels, tablet is 640–1023 and desktop is 1024 or more. A narrow desktop window can count as mobile.",
  "Link & button clicks":
    "The 50 most clicked combinations per type, grouped by control label, source page and destination. A dash means no eligible URL was captured. A click does not confirm arrival or purchase.",
  "Accessibility interactions":
    "Counts actions in the accessibility panel, including opens, closes and resets. A single person can contribute many actions.",
  "Feedback interactions":
    "Counts widget actions such as opens, rating presses, send attempts and successful submissions. A rating press alone does not submit feedback.",
  "Accessibility preferences":
    "Enabled and Disabled count setting toggles. On at close counts times a setting was active when the panel closed. Reopening and closing can count it again.",
  "Most viewed sections":
    "Counts recorded section appearances or interactions, once per section label per page view. Visibility does not measure reading time. Requires journeys.",
  "Clicks in journeys":
    "Clicks grouped by page, control and section context. Average depth is the mean deepest percentage reached by the time of those clicks, including the first screen.",
  "Scroll milestones":
    "Counts crossings of 25%, 50%, 75% and 100% of the page after the initial screen. Thresholds already visible on load are skipped. A visit can reach multiple milestones.",
  "Page flow":
    "Shows observed page-to-page transitions from the latest 5,000 recorded page steps in the period. Scroll to see longer paths and more branches. Consecutive visits to the same path are combined. Band width reflects the number of recorded transitions in the sample.",
  "Recent journeys":
    "Up to 10 tab histories reconstructed from the latest 500 steps. Percentages show maximum page depth reached. Earlier steps may be missing. Separate tabs can create separate journeys.",
  "Latest feedback":
    "The latest 50 submissions in the period, with UTC time, page, message and rating on the scale used at submission. Unrated means no score was selected.",
};
export const anchor = (title) => title.toLowerCase().replace(/[^a-z]+/g, "-");
