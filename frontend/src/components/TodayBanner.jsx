import { formatLongDate } from "../utils/dateUtils.js";
import "./TodayBanner.css";

// The large banner with today's date and progress.
// progress: { total, completed, percentage }, or null while tasks are loading.
function TodayBanner({ now, progress }) {
  const hasTasksToday = progress !== null && progress.total > 0;

  return (
    <section className="banner" aria-label="Today">
      {/* Future artwork goes here: add a background-image to .banner__artwork. */}
      <div className="banner__artwork" aria-hidden="true" />

      <div className="banner__content">
        <p className="banner__date">{formatLongDate(now)}</p>
        <h1 className="banner__title">My tasks</h1>

        {hasTasksToday && (
          <div className="banner__meter" aria-hidden="true">
            <span className="banner__meter-fill" style={{ width: `${progress.percentage}%` }} />
          </div>
        )}

        <p className="banner__progress">
          {hasTasksToday && (
            <>
              <strong>
                {progress.completed} of {progress.total}
              </strong>{" "}
              done today
            </>
          )}
          {progress !== null && !hasTasksToday && "Nothing due today"}
          {/* A blank space keeps the height the same while loading. */}
          {progress === null && "\u00A0"}
        </p>
      </div>
    </section>
  );
}

export default TodayBanner;
