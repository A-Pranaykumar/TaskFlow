import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  addDaysToKey,
  formatDateKey,
  getDateKey,
  getWeekDateKeys,
} from "../utils/dateUtils.js";
import "./WeekStrip.css";

// A seven-day calendar (Monday to Sunday).
// Clicking a day shows only tasks due that day; clicking it again clears the filter.
// The small dots show how many unfinished tasks are due on each day.
function WeekStrip({ now, selectedDateKey, onSelectDate, openTaskCountsByDate }) {
  // 0 = this week, -1 = last week, 1 = next week, ...
  const [weekOffset, setWeekOffset] = useState(0);

  const todayKey = getDateKey(now);
  const weekKeys = getWeekDateKeys(addDaysToKey(todayKey, weekOffset * 7));

  // "December 2026", or "Dec – Jan 2027" when the week spans two months.
  const firstDayMonth = formatDateKey(weekKeys[0], "MMMM yyyy");
  const lastDayMonth = formatDateKey(weekKeys[6], "MMMM yyyy");
  let monthLabel = firstDayMonth;
  if (firstDayMonth !== lastDayMonth) {
    monthLabel = `${formatDateKey(weekKeys[0], "MMM")} – ${formatDateKey(weekKeys[6], "MMM yyyy")}`;
  }

  return (
    <section className="week-strip" aria-label="Week calendar">
      <div className="week-strip__header">
        <h2 className="week-strip__month">{monthLabel}</h2>

        <div className="week-strip__controls">
          {weekOffset !== 0 && (
            <button
              type="button"
              className="button button--ghost button--small"
              onClick={() => setWeekOffset(0)}
            >
              This week
            </button>
          )}
          <button
            type="button"
            className="icon-button icon-button--small"
            onClick={() => setWeekOffset(weekOffset - 1)}
            aria-label="Previous week"
          >
            <ChevronLeft size={16} />
          </button>
          <button
            type="button"
            className="icon-button icon-button--small"
            onClick={() => setWeekOffset(weekOffset + 1)}
            aria-label="Next week"
          >
            <ChevronRight size={16} />
          </button>
        </div>
      </div>

      <ol className="week-strip__days">
        {weekKeys.map((dateKey) => {
          const isToday = dateKey === todayKey;
          const isSelected = dateKey === selectedDateKey;
          const isPast = dateKey < todayKey;
          const openCount = openTaskCountsByDate[dateKey] || 0;
          // Show up to 3 dots; more tasks still show 3.
          const dotCount = Math.min(openCount, 3);

          const dayLabel = formatDateKey(dateKey, "EEEE, d MMMM");
          let accessibleLabel = `${dayLabel}, no open tasks`;
          if (openCount === 1) {
            accessibleLabel = `${dayLabel}, 1 open task`;
          } else if (openCount > 1) {
            accessibleLabel = `${dayLabel}, ${openCount} open tasks`;
          }

          return (
            <li key={dateKey}>
              <button
                type="button"
                className="week-day"
                data-today={isToday}
                data-selected={isSelected}
                data-past={isPast}
                aria-pressed={isSelected}
                aria-label={accessibleLabel}
                onClick={() => onSelectDate(isSelected ? null : dateKey)}
              >
                <span className="week-day__name">{formatDateKey(dateKey, "EEE")}</span>
                <span className="week-day__number">{formatDateKey(dateKey, "d")}</span>
                <span className="week-day__dots" aria-hidden="true">
                  {Array.from({ length: dotCount }, (_, index) => (
                    <span key={index} className="week-day__dot" />
                  ))}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

export default WeekStrip;
